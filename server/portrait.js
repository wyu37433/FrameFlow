import { randomUUID } from "node:crypto";
import { resolve, join } from "node:path";
import { existsSync } from "node:fs";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { query, fail } from "./db.js";
import { cueSound } from "./stage.js";
import { effective, portraitKey } from "./performance.js";
import { loadPortrait, videoExtension } from "./doubao-video.js";
const run = promisify(execFile);
const pending = new Map();
const base = resolve(".runtime/lips");
const path = resolve(process.env.UPLOAD_DIR || "uploads");
const runtime = join(base, "venv/bin/python");
const ready = () =>
  [
    "venv/bin/python",
    "muse/unet.pth",
    "muse/config.json",
    "whisper/model.safetensors",
    "vae/diffusion_pytorch_model.safetensors",
    "yunet.onnx",
  ].every((f) => existsSync(join(base, f)));
const input = z
  .object({ shot: z.uuid(), scene: z.uuid(), key: z.string().length(16) })
  .strict();
export function castFor(s, cast) {
  const actors = [
    ...new Set(s.stage.lines.map((c) => c.role).filter(Boolean)),
  ].map((id) => cast.find((r) => r.id === id));
  if (!actors.length || actors.some((r) => !r?.portrait))
    fail(422, "请为出镜角色选择人设图，旁白不会出镜");
  if (actors.length > 2)
    fail(422, "口型校正支持单人或双人同框，请拆成多个镜头");
  if (new Set(actors.map((r) => r.portrait)).size !== actors.length)
    fail(422, "两个角色不能共用一张人设图");
  return actors;
}
export function videoPrompt(s, plan) {
  const { people, duration, timeline } = plan;
  return [
    "请直接生成" +
      duration +
      "秒、16:9 写实短剧视频《" +
      s.title +
      "》。" +
      s.description,
    "参考图仅用于对应角色的长相、发型和服装，保持一致。" +
      people
        .map(
          (r, i) =>
            "图" +
            (i + 1) +
            "是" +
            r.name +
            "，" +
            r.bio +
            "，始终在画面" +
            (people.length === 1 ? "中央" : i ? "右边" : "左边"),
        )
        .join("。"),
    "固定机位一镜到底，正面腰部以上中近景，所有角色全程同框，脸部清晰可见。手不遮嘴，不转身、不换位、没有其他人。仅指定人物逐句开口，其他人闭口倾听。普通话，不加字幕、配乐、文字或额外对白。",
    ...timeline.map((t, i) => {
      const c = effective(s.stage.lines[i]);
      const who = people[t.slot]?.name || "画外旁白";
      return [
        t.start.toFixed(2) + "–" + t.end.toFixed(2) + "秒",
        who,
        t.voice ? "说「" + c.text + "」" : "不开口",
        c.motion,
        c.action,
        c.mood,
        c.expression,
        "表演强度" + c.intensity + "%",
        c.pause ? "停顿" + c.pause + "毫秒" : "",
      ]
        .filter(Boolean)
        .join("，");
    }),
    "结束后保持自然表情至片尾。",
  ].join("\n");
}
function wrapWav(pcm) {
  const h = Buffer.alloc(44);
  h.write("RIFF");
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24);
  h.writeUInt32LE(48000, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
async function audioPlan(s, cast, project, opts) {
  const people = castFor(s, cast);
  for (const actor of people) await loadPortrait(project, actor.portrait);
  const timeline = [],
    pieces = [];
  let samples = 0;
  const dir = await mkdtemp(join(tmpdir(), "ff-voice-"));
  try {
    for (const [i, line] of s.stage.lines.entries()) {
      const c = effective(line),
        slot = people.findIndex((r) => r.id === c.role),
        role = people[slot];
      const label = "第 " + (i + 1) + " 句 · " + (role?.name || "旁白") + " · ";
      const { data } =
        c.source === "mute"
          ? {}
          : await cueSound(project, c, role, label, opts);
      let part;
      if (data) {
        const file = join(dir, "input");
        await writeFile(file, data);
        try {
          const { stdout } = await run(
            "ffmpeg",
            [
              "-v",
              "error",
              "-nostdin",
              "-protocol_whitelist",
              "file,pipe",
              "-i",
              file,
              "-t",
              "16",
              "-ac",
              "1",
              "-ar",
              "24000",
              "-af",
              "volume=" + c.gain / 100,
              "-f",
              "s16le",
              "pipe:1",
            ],
            { encoding: "buffer", timeout: 20000, maxBuffer: 1000000 },
          );
          if (!stdout.length) throw Error();
          part = stdout;
        } catch {
          fail(422, label + "音频无法解码，请换一条录音");
        }
      } else
        part = Buffer.alloc(
          Math.floor(24000 * Math.max(1.2, Math.min(8, c.text.length * 0.24))) *
            2,
        );
      timeline.push({
        slot,
        start: samples / 24000,
        end: (samples + part.length / 2) / 24000,
        voice: !!data && c.gain > 0,
      });
      const rest = Math.round(24 * c.pause);
      samples += part.length / 2 + rest;
      if (samples > 360000) fail(422, "对白和停顿超过 15 秒，请拆镜后再生成");
      pieces.push(part, Buffer.alloc(rest * 2));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  const seconds = samples / 24000;
  const plan = {
    people,
    timeline,
    seconds,
    duration: Math.max(4, Math.ceil(seconds)),
  };
  const prompt = videoPrompt(s, plan);
  if (prompt.length > 4500)
    fail(422, "请缩短镜头描述或表演细节，提示词上限 4500 字");
  const audio = await opts.saveFile(
    project,
    wrapWav(Buffer.concat(pieces)),
    s.title + " · 角色对白.wav",
  );
  return { plan, prompt, audio };
}
function current(board, scene, shot, key) {
  const s = board.find((a) => a.id === scene)?.shots.find((s) => s.id === shot);
  const cast = board[0].cast || [];
  if (!s?.stage || portraitKey(s, cast) !== key)
    fail(409, "角色、配音或节点已修改，请重新准备");
  return { s, cast };
}
export async function checkPack(board, uid, project, scene, t) {
  const pack = pending.get(t.pack);
  if (
    !pack ||
    pack.project !== project ||
    pack.uid !== uid ||
    pack.scene !== scene ||
    pack.shot !== t.shot ||
    t.prompt !== pack.prompt
  )
    fail(409, "准备内容已失效，请重新准备");
  current(board, scene, t.shot, pack.key);
  await checkAudio(pack);
  return pack;
}
async function checkAudio(pack) {
  const [a] = await query(
    "SELECT id FROM assets WHERE id=? AND project=? AND mime='audio/wav'",
    [pack.audio.id, pack.project],
  );
  if (!a) fail(409, "对白已删除，请重新准备");
}
export function consume(id) {
  pending.delete(id);
}
export async function portraitFiles(pack) {
  await checkAudio(pack);
  return Promise.all(
    pack.plan.people.map(async (r, i) => {
      const f = await loadPortrait(pack.project, r.portrait);
      return { ...f, name: "cast" + (i + 1) + "." + f.name.split(".").pop() };
    }),
  );
}
export function checkCurrent(board, pack) {
  current(board, pack.scene, pack.shot, pack.key);
}
let lane = Promise.resolve();
export function align(pack, raw, saveFile, signal) {
  const execute = async () => {
    signal?.throwIfAborted();
    const dir = await mkdtemp(join(tmpdir(), "ff-lips-"));
    try {
      const manifest = join(dir, "plan.json"),
        out = join(dir, "output.mp4");
      await writeFile(manifest, JSON.stringify(pack.plan));
      try {
        await run(
          runtime,
          [
            "-B",
            "scripts/lips.py",
            join(path, raw),
            join(path, pack.audio.id),
            manifest,
            out,
          ],
          {
            signal,
            timeout: 1200000,
            maxBuffer: 2000000,
            env: {
              ...process.env,
              HF_HUB_OFFLINE: "1",
              PYTORCH_ENABLE_MPS_FALLBACK: "1",
            },
          },
        );
      } catch (e) {
        console.error("口型处理", e.stderr?.slice(-180) || e.code);
        fail(
          422,
          e.stderr?.includes("ValueError: faces")
            ? "未能持续定位对应人物，请检查同框人数、正脸和左右站位"
            : "口型校正未完成，请检查本机模型和原片",
        );
      }
      const file = await readFile(out);
      await videoExtension(file);
      return saveFile(
        pack.project,
        file,
        "角色表演 · " +
          pack.plan.people.map((r) => r.name).join("与") +
          " · 对口型.mp4",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
  const task = lane.then(execute, execute);
  lane = task.catch(() => {});
  return task;
}
export function installPortrait(router, opts) {
  router.use("/stage/portrait", (req, res, next) =>
    req.role === "viewer" ? fail(403, "需要编辑权限") : next(),
  );
  router.post("/stage/portrait", opts.limit(20), async (req, res) => {
    const { scene, shot, key } = input.parse(req.body);
    if (!ready()) fail(503, "请在本机安装口型模型 npm run lips:install");
    const uid = req.user.id,
      project = req.params.id;
    const [p] = await query("SELECT board FROM projects WHERE id=?", [project]);
    const { s, cast } = current(p.board, scene, shot, key);
    const prepared = await audioPlan(s, cast, project, opts);
    const id = randomUUID();
    pending.set(id, { ...prepared, id, uid, project, scene, shot, key });
    setTimeout(() => pending.delete(id), 30 * 60 * 1000).unref();
    res.json({ ...prepared, id, key });
  });
  router.get("/stage/portrait", async (req, res) => {
    const scene = z.uuid().parse(req.query.scene),
      shot = z.uuid().parse(req.query.shot);
    const [j] = await query(
      "SELECT j.id,j.account,j.status,j.detail,j.label,j.asset,p.signature,p.raw_video,p.seconds,p.dialogue FROM doubao_jobs j JOIN doubao_performances p ON p.job=j.id WHERE j.project=? AND j.uid=? AND j.scene=? AND j.shot=? ORDER BY j.created DESC LIMIT 1",
      [req.params.id, req.user.id, scene, shot],
    );
    if (!j) return res.json({ ready: ready() });
    const assets = await query(
      "SELECT id,name,size,mime FROM assets WHERE project=? AND id IN (?,?,?)",
      [req.params.id, j.asset, j.raw_video, j.dialogue],
    );
    res.json({ ready: ready(), job: j, assets });
  });
  router.post("/stage/portrait/align", opts.limit(8), async (req, res) => {
    const { pack: id, video } = z
      .object({ pack: z.uuid(), video: z.uuid() })
      .parse(req.body);
    const pack = pending.get(id);
    if (!pack || pack.uid !== req.user.id || pack.project !== req.params.id)
      fail(409, "请重新准备对白");
    const [p] = await query("SELECT board FROM projects WHERE id=?", [
      pack.project,
    ]);
    checkCurrent(p.board, pack);
    await checkAudio(pack);
    const [asset] = await query(
      "SELECT id FROM assets WHERE id=? AND project=? AND mime LIKE 'video/%'",
      [video, pack.project],
    );
    if (!asset) fail(404, "请选择本项目中的视频");
    if (pack.busy) fail(409, "正在处理此条配音");
    pack.busy = true;
    try {
      res.json(await align(pack, video, opts.saveFile));
    } finally {
      pack.busy = false;
    }
  });
}
