import { randomUUID, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileTypeFromBuffer } from "file-type";
import { z } from "zod";
import { query, fail } from "./db.js";
import { synthesize } from "./voice.js";
import { effective, stageKey } from "./performance.js";
import { stageSchema } from "./stage-schema.js";

const port = Number(process.env.FF_COMFY_PORT || 8188);
const active = new Set();
const request = z
  .object({
    scene: z.uuid(),
    shot: z.uuid(),
    key: z.string().regex(/^[a-f0-9]{16}$/),
    exportOnly: z.boolean().optional(),
  })
  .strict();
async function engine(path, options = {}, timeout = 30000) {
  const response = await fetch("http://127.0.0.1:" + port + path, {
    ...options,
    signal: AbortSignal.timeout(timeout),
    redirect: "error",
  }).catch(() =>
    fail(503, "无法连接本机 ComfyUI，请检查服务或运行 npm run comfy"),
  );
  if (!response.ok)
    fail(
      502,
      "ComfyUI 未能处理 " + path.split("/")[1] + "，请检查节点版本和音频格式",
    );
  return response;
}
async function check() {
  for (const node of [
    "FFStage",
    "FFTake",
    "FFDialogue",
    "FFExpression",
    "FFMovement",
    "FFVoice",
    "LoadAudio",
  ]) {
    const info = await (await engine("/object_info/" + node, {}, 3500)).json();
    if (!info[node])
      fail(503, "ComfyUI 缺少 " + node + "，请加载帧序节点后重启");
  }
}
async function upload(data) {
  const f = await fileTypeFromBuffer(data);
  if (!f?.mime.startsWith("audio/")) fail(422, "请选择可识别的音频");
  const name =
    "frameflow_" +
    createHash("sha256").update(data).digest("hex") +
    "." +
    f.ext;
  const body = new FormData();
  body.append("image", new Blob([data], { type: f.mime }), name);
  const result = await (
    await engine("/upload/image", { method: "POST", body })
  ).json();
  if (result.name !== name || result.type !== "input" || result.subfolder)
    fail(502, "ComfyUI 输入文件校验失败");
  return name;
}
export async function cueSound(project, c, role, prefix, { voices, files }) {
  let data,
    name = "无声";
  if (c.source === "asset") {
    if (c.recordedWith && c.recordedWith !== role?.speaker?.key)
      fail(409, prefix + "角色音色已变，请重新生成台词");
    const [a] = await query(
      "SELECT id,mime,size FROM assets WHERE project=? AND id=?",
      [project, c.audio],
    );
    if (!a?.mime.startsWith("audio/") || a.size > 16 * 1024 * 1024)
      fail(422, prefix + "请选择 16 MB 内的录音");
    data = await readFile(resolve(files, a.id));
    name = "素材录音";
  } else if (c.text.trim()) {
    if (c.source === "role" && role?.speaker)
      fail(422, prefix + "请先生成并采用豆包录音，或切换本机音色");
    const id =
      (c.source === "local" && c.voice) || role?.voice || voices[0]?.id;
    const v = voices.find((x) => x.id === id);
    if (!v) fail(422, prefix + "请指定可用的本机音色或录音");
    data = (
      await synthesize(voices, {
        voice: id,
        text: c.text,
        rate: c.rate || v.rate || 180,
      })
    ).wav;
    name = v.label || v.id;
  }
  return { data, name };
}
async function graphFor(project, s, cast, { voices, files }) {
  const graph = {};
  let i = 0,
    previous;
  function add(class_type, inputs, title) {
    const id = String(++i);
    graph[id] = { class_type, inputs, _meta: { title } };
    return [id, 0];
  }
  for (const [index, line] of s.stage.lines.entries()) {
    const c = effective(line),
      role = cast.find((x) => x.id === c.role),
      actor = role?.name || "旁白",
      prefix = index + 1 + " · " + actor + " · ";
    const dialogue = add(
      "FFDialogue",
      { actor, text: c.text, identity: role?.id || "narrator" },
      prefix + "台词",
    );
    const take = { line: dialogue, pause_ms: c.pause, previous };
    if (c.source !== "mute") {
      const { data, name } = await cueSound(project, c, role, prefix, {
        voices,
        files,
      });
      const recording = data
        ? add("LoadAudio", { audio: await upload(data) }, prefix + "原声")
        : undefined;
      take.voice = add(
        "FFVoice",
        { line: dialogue, gain: c.gain, voice_name: name, recording },
        prefix + "配音",
      );
    }
    if (!c.off.includes("move"))
      take.action = add(
        "FFMovement",
        { preset: c.motion, detail: c.action, strength: c.intensity },
        prefix + "动作",
      );
    if (!c.off.includes("face"))
      take.expression = add(
        "FFExpression",
        { preset: c.mood, detail: c.expression, strength: c.intensity },
        prefix + "神态",
      );
    previous = add("FFTake", take, prefix + "合并");
  }
  const [output] = add(
    "FFStage",
    { title: s.title, run_id: randomUUID(), takes: previous },
    "排练输出",
  );
  return { graph, output };
}
async function download(ref, ext, mime) {
  if (
    ref?.type !== "output" ||
    ref.subfolder !== "FrameFlow" ||
    !new RegExp("^[a-f0-9]{32}\\." + ext + "$").test(ref.filename)
  )
    fail(502, "ComfyUI 输出路径无效");
  const res = await engine(
    "/view?" +
      new URLSearchParams({
        type: "output",
        subfolder: "FrameFlow",
        filename: ref.filename,
      }),
  );
  let size = 0;
  const parts = [];
  for await (const b of res.body) {
    size += b.length;
    if (size > 80 * 1024 * 1024) fail(413, "输出过大，请拆分镜头");
    parts.push(b);
  }
  const data = Buffer.concat(parts);
  if ((await fileTypeFromBuffer(data))?.mime !== mime)
    fail(502, "ComfyUI 输出格式无效");
  return data;
}
export function installStage(router, opts) {
  router.get("/stage/status", async (req, res) => {
    await check();
    res.json({ port });
  });
  router.post("/stage/render", opts.limit(20), async (req, res) => {
    const { scene, shot, key, exportOnly } = request.parse(req.body);
    const project = req.params.id,
      lock = project + ":" + shot;
    if (active.has(lock)) fail(409, "该镜头正在排练，请等待输出");
    active.add(lock);
    try {
      const [p] = await query("SELECT board FROM projects WHERE id=?", [
        project,
      ]);
      const s = p?.board
        .find((a) => a.id === scene)
        ?.shots.find((a) => a.id === shot);
      if (!s?.stage) fail(409, "请先保存角色表演");
      const cast = p.board[0].cast || [];
      s.stage = stageSchema.parse(s.stage);
      if (stageKey(s.stage, cast) !== key)
        fail(409, "表演内容已变动，请同步后再试");
      await check();
      const { graph, output } = await graphFor(project, s, cast, opts);
      if (exportOnly) return res.json({ graph });
      const job = await (
        await engine("/prompt", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ prompt: graph, client_id: randomUUID() }),
        })
      ).json();
      const promptId = z.uuid().parse(job.prompt_id);
      const end = Date.now() + 240000;
      while (Date.now() < end) {
        await delay(600);
        const item = (await (await engine("/history/" + promptId)).json())[
          promptId
        ];
        if (!item) continue;
        const out = item.outputs?.[output];
        if (!out?.frameflow || !Number.isFinite(out.duration?.[0])) {
          const err = item.status?.messages?.find(
            (m) => m[0] === "execution_error",
          )?.[1];
          console.error(
            "ComfyUI",
            promptId,
            err?.node_type,
            err?.exception_type,
          );
          fail(502, "排练执行失败，请检查录音、FFmpeg 和总时长（限 120 秒）");
        }
        const [mp4, wav] = await Promise.all([
          download(out.frameflow[0], "mp4", "video/mp4"),
          download(out.frameflow[1], "wav", "audio/wav"),
        ]);
        const title = s.title.slice(0, 100);
        const video = await opts.saveFile(
          project,
          mp4,
          title + " · 表演排练.mp4",
        );
        const audio = await opts.saveFile(project, wav, title + " · 对白.wav");
        return res.json({
          assets: [video, audio],
          result: {
            video: video.id,
            audio: audio.id,
            seconds: out.duration[0],
            key,
            promptId,
          },
        });
      }
      fail(504, "排练超时，请先在 ComfyUI 中检查队列");
    } finally {
      active.delete(lock);
    }
  });
}
