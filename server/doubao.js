import { randomUUID as uuid } from "node:crypto";
import { z } from "zod";
import { query, transaction, fail } from "./db.js";
import * as browser from "./doubao-browser.js";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import {
  matchesReference,
  referenceFile,
  videoExtension,
} from "./doubao-video.js";
import { parseScript } from "./ai.js";
import { instructions } from "./doubao-gateway.js";
import { plan } from "./balance.js";
import { callGateway, gatewayInfo, gatewayInput } from "./doubao-gateway.js";
import { validateSpeech } from "./doubao-speech.js";
import {
  checkPack,
  checkCurrent,
  consume,
  portraitFiles,
  align,
} from "./portrait.js";
const speech = z
  .object({
    shot: z.uuid(),
    kind: z.literal("voice"),
    cue: z.uuid().optional(),
    speaker: z.object({
      name: z.string().min(1).max(80),
      key: z.string().regex(/^[a-f0-9]{64}$/),
    }),
    roleId: z.union([z.uuid(), z.literal("")]),
    previous: z.union([z.uuid(), z.literal("")]),
    prompt: z.string().trim().min(1).max(1000),
  })
  .strict();
const scanning = new Set();
let gatewayBusy = false;
let sequence = 0;
let closing = false;
const turns = new Map(),
  holds = new Map(),
  lanes = new Map(),
  active = new Map();
const lock = (j) => [j.project, j.scene, j.shot].join("/");
const creation = z
  .object({
    scene: z.uuid(),
    creation: z.enum(["storyboard", "chat", "polish", "image", "video"]),
    prompt: z.string().trim().min(1).max(8000),
    account: z.uuid().optional(),
    target: z.uuid().optional(),
  })
  .strict();
const batch = z.object({
  scene: z.uuid(),
  tasks: z
    .array(
      z.union([
        speech,
        z.object({
          shot: z.uuid(),
          kind: z.enum(["image", "video"]).default("image"),
          portrait: z.uuid().optional(),
          pack: z.uuid().optional(),
          reference: z
            .union([z.uuid(), z.string().regex(/^demo[1-6]$/)])
            .optional(),
          account: z.uuid().nullish(),
          prompt: z.string().trim().min(1).max(4500),
        }),
      ]),
    )
    .min(1)
    .max(60),
});
const acct = (uid) =>
  query(
    "SELECT id,label FROM doubao_accounts WHERE uid=? ORDER BY created,id",
    [uid],
  );
async function edit(j, status, detail = "", asset = null) {
  await query("UPDATE doubao_jobs SET status=?,detail=?,asset=? WHERE id=?", [
    status,
    detail,
    asset,
    j.id,
  ]);
}
async function canEdit(j) {
  const [p] = await query(
    "SELECT board FROM projects p JOIN members m ON p.id=m.project WHERE p.id=? AND m.uid=? AND m.permission<>'viewer'",
    [j.project, j.uid],
  );
  const scene = p?.board.find((s) => s.id === j.scene);
  if (scene && j.performance && !j.collected)
    checkCurrent(p.board, j.performance);
  if (scene && j.speaker) {
    const s = scene.shots.find((x) => x.id === j.shot);
    if (s) validateSpeech(p.board, s, j);
  }
  return scene && (j.unbound || scene.shots.some((x) => x.id === j.shot));
}

async function snapshot(uid) {
  const accounts = await acct(uid);
  const states = await Promise.all(accounts.map((a) => browser.inspect(a.id)));
  const seen = new Map();
  // An occupied profile keeps its reservation even if its login window disappears.
  for (const j of active.values())
    if (j.identity && (j.started || j.held)) seen.set(j.identity, j.account);
  return accounts.map((a, i) => {
    const lane = lanes.get(a.id),
      held = holds.get(a.id);
    const identity = browser.identity(a.id);
    let state = states[i];
    if (held) state = "review";
    else if (state === "ready" && identity) {
      if (seen.has(identity) && seen.get(identity) !== a.id)
        state = "duplicate";
      else seen.set(identity, a.id);
    }
    return {
      ...a,
      state: scanning.has(a.id) ? "loading" : state,
      voices: browser.voices(a.id),
      pending: lane?.length || 0,
      running: lane?.[0]?.started ? 1 : 0,
      turn: turns.get(a.id) || 0,
      review: held?.id,
    };
  });
}
function enqueue(j) {
  turns.set(j.account, ++sequence);
  if (!lanes.has(j.account)) lanes.set(j.account, []);
  lanes.get(j.account).push(j);
  active.set(lock(j), j);
}
function release(j) {
  if (active.get(lock(j)) === j) active.delete(lock(j));
}
// Only move a job while we know that no message was sent.
async function redirect(j, saveFile) {
  return serialize(async () => {
    const pool = (await snapshot(j.uid)).filter((a) => !j.attempted.has(a.id));
    j.controller.signal.throwIfAborted();
    const [id] = plan(pool, [{ speaker: j.speaker }]);
    if (!id) fail(409, "没有其他就绪账号，任务未发送");
    const { label } = pool.find((a) => a.id === id);
    await query(
      "UPDATE doubao_jobs SET account=?,label=?,status='queued',detail=? WHERE id=?",
      [id, label, "原账号不可用，已自动改派", j.id],
    );
    const next = {
      ...j,
      account: id,
      label,
      started: false,
      identity: browser.identity(id),
    };
    enqueue(next);
    void drain(id, saveFile);
  });
}
async function drain(id, saveFile) {
  const lane = lanes.get(id);
  if (!lane || lane.busy) return;
  lane.busy = true;
  while (!closing && lane.length) {
    const j = lane[0],
      signal = j.controller.signal;
    j.started = true;
    j.attempted.add(id);
    try {
      signal.throwIfAborted();
      if (!(await canEdit(j))) fail(403, "权限变化或分镜已删除");
      const state = await browser.inspect(id);
      signal.throwIfAborted();
      const identity = browser.identity(id);
      const conflict =
        identity &&
        [...active.values()].some(
          (other) =>
            other !== j &&
            (other.started || other.held) &&
            other.identity === identity &&
            other.account !== id,
        );
      if (
        holds.has(id) ||
        state !== "ready" ||
        conflict ||
        (j.identity && j.identity !== identity)
      ) {
        if (!j.auto) fail(409, "指定账号已变化或不可用，任务未发送");
        await redirect(j, saveFile);
        continue;
      }
      j.identity = identity;
      await edit(
        j,
        "running",
        j.speaker ? "正在核对音色 · " + j.speaker.name : "正在打开新对话",
      );
      signal.throwIfAborted();
      const video = j.kind === "video",
        text = j.kind === "text";
      const prompt = j.creation
        ? (text
            ? instructions[j.creation]
            : video
              ? "请直接生成一段短剧视频，不加字幕。"
              : "请直接生成一张短剧画面，不要拼图、字幕或边框。") +
          "\n\n" +
          j.prompt
        : j.prompt;
      const reference = await referenceFile(j);
      const portraits = j.performance
        ? await portraitFiles(j.performance)
        : null;
      const out = await browser.draw(
        id,
        j.id,
        prompt,
        signal,
        async () => {
          signal.throwIfAborted();
          if (
            holds.has(id) ||
            (j.identity && browser.identity(id) !== j.identity)
          )
            fail(409, "账号已变化，任务未发送");
          if ((j.speaker || j.performance) && !(await canEdit(j)))
            fail(403, "权限变化或分镜已删除");
          await edit(
            j,
            "sent",
            j.speaker
              ? "等待朗读 · " + j.speaker.name
              : text
                ? "正在等待豆包回复"
                : video
                  ? "豆包视频生成中"
                  : "正在提交或等待豆包出图",
          );
          signal.throwIfAborted();
          j.sent = true;
        },
        {
          text,
          video,
          reference,
          speaker: j.speaker,
          portraits,
          duration: j.performance?.plan.duration,
          notify: (detail) => edit(j, "sent", detail),
          beforeUpload: async () => {
            if (!(await canEdit(j))) fail(403, "权限变化或镜头已删除");
          },
        },
      );

      j.collected = true;
      if (!(await canEdit(j))) fail(403, "权限变化或分镜已删除");
      if (j.speaker) {
        signal.throwIfAborted();
        if (
          out.buffer?.toString("ascii", 0, 4) !== "RIFF" ||
          out.buffer?.toString("ascii", 8, 12) !== "WAVE"
        )
          fail(422, "朗读未返回有效 WAV");
        j.saving = true;
        const a = await saveFile(
          j.project,
          out.buffer,
          "豆包 · " + j.speaker.name + " · " + j.prompt.slice(0, 16) + ".wav",
        );
        await edit(j, "done", "配音已保存 · " + j.speaker.name, a.id);
        continue;
      }
      if (text) {
        signal.throwIfAborted();
        j.saving = true;
        if (!out.text?.trim() || out.text.length > 30000)
          fail(422, "回复为空或过长，请到豆包窗口核对");
        await transaction(async (db) => {
          await query(
            "UPDATE doubao_creations SET reply=? WHERE job=?",
            [out.text, j.id],
            db,
          );
          await query(
            "UPDATE doubao_jobs SET status='done',detail='豆包已回复' WHERE id=?",
            [j.id],
            db,
          );
        });
        continue;
      }
      const ext = video ? await videoExtension(out.buffer) : "png";
      if (!video && out.buffer.length > 32 * 1024 * 1024)
        fail(413, "图片太大，请手动导入");
      signal.throwIfAborted();
      j.saving = true;
      const a = await saveFile(
        j.project,
        out.buffer,
        "豆包 · " + j.label + " · " + j.shot.slice(0, 6) + "." + ext,
        !video,
      );
      if (j.performance) {
        await query("UPDATE doubao_performances SET raw_video=? WHERE job=?", [
          a.id,
          j.id,
        ]);
        await edit(j, "running", "已收取豆包原片，正在本机校正口型");
        j.saving = false;
        const aligned = await align(j.performance, a.id, saveFile, signal);
        await edit(j, "done", "已按原配音校正口型，请预览核对", aligned.id);
        continue;
      }
      await edit(
        j,
        "done",
        video
          ? "视频已保存至素材库"
          : out.original
            ? "已收图"
            : "网页预览图，可手动换原图",
        a.id,
      );
    } catch (e) {
      if (
        (j.sent || (j.speaker && e.safe && e.message.startsWith("无法恢复"))) &&
        !j.collected &&
        !e.definite
      ) {
        j.held = true;
        holds.set(id, j);
        await edit(
          j,
          "review",
          (e.safe && e.message.startsWith("无法恢复")
            ? e.message
            : signal.aborted
              ? "已停止本地收取"
              : e.safe
                ? e.message
                : "未确认结果") + "，请核对豆包任务是否结束",
        ).catch(() => {});
      } else {
        await edit(
          j,
          signal.aborted ? "cancelled" : "failed",
          signal.aborted
            ? "已停止本地任务"
            : e.safe || e.publicStatus
              ? e.message
              : "生成异常，请核对豆包页面",
        ).catch(() => {});
      }
    } finally {
      if (!j.held) release(j);
      lane.shift();
    }
  }
  lanes.delete(id);
}
let gate = Promise.resolve();
function serialize(fn) {
  const promise = gate.then(fn);
  gate = promise.catch(() => {});
  return promise;
}
export async function shutdownDoubao() {
  closing = true;
  // Leave unstarted rows for reconciliation at startup, including any in-flight admission.
  for (const j of active.values())
    if (j.started && !j.held && !j.saving) j.controller.abort();
  await gate;
  const accounts = await query("SELECT id FROM doubao_accounts");
  await Promise.allSettled(accounts.map((a) => browser.disconnect(a.id)));
  while ([...active.values()].some((j) => j.started && !j.held))
    await new Promise((resolve) => setTimeout(resolve, 40));
}
export async function installDoubao(router, saveFile, limit) {
  await query(
    "UPDATE doubao_jobs SET status='failed', detail='服务曾中断，请先核对豆包对话再重试' WHERE status IN ('queued','running')",
  );
  await query(
    "UPDATE doubao_jobs SET status='review',detail='服务中断，请核对豆包任务是否结束' WHERE status='sent'",
  );
  for (const j of await query(
    "SELECT id,account,project,uid,scene,shot FROM doubao_jobs WHERE status='review'",
  )) {
    j.held = true;
    holds.set(j.account, j);
    active.set(lock(j), j);
  }
  router.use("/doubao", (req, res, next) =>
    req.role === "viewer" ? fail(403, "需要编辑权限") : next(),
  );
  router.get("/doubao/gateway", (req, res) =>
    res.set("Cache-Control", "no-store").json(gatewayInfo()),
  );
  router.post("/doubao/gateway", limit(24), async (req, res) => {
    res.set("Cache-Control", "no-store");
    const input = gatewayInput.parse(req.body);
    if (input.action === "models") return res.json(await callGateway(input));
    // The gateway does not expose a stable account identifier. Never assume its
    // pool is disjoint from the browser pool. Reserve only while generating.
    await serialize(() => {
      if (closing || gatewayBusy) fail(409, "豆包网关忙，请等待当前请求结束");
      if (active.size)
        fail(409, "还有网页出图或创作任务，请先等待结果或核对未完成的任务");
      gatewayBusy = true;
    });
    try {
      res.json(await callGateway(input));
    } finally {
      gatewayBusy = false;
    }
  });
  router.get("/doubao/creations/:job", async (req, res) => {
    const [row] = await query(
      "SELECT c.reply,c.mode FROM doubao_creations c JOIN doubao_jobs j ON c.job=j.id WHERE j.id=? AND j.project=? AND j.uid=? AND j.status='done'",
      [z.uuid().parse(req.params.job), req.params.id, req.user.id],
    );
    if (!row?.reply) fail(404, "未找到创作回复");
    let shots;
    if (row.mode === "storyboard") {
      try {
        shots = parseScript(row.reply).shots;
      } catch {
        /* Keep the original for manual editing. */
      }
    }
    res.set("Cache-Control", "no-store").json({ text: row.reply, shots });
  });
  router.post("/doubao/voices/sync", limit(12), async (req, res) => {
    const users = await serialize(async () => {
      if (closing || gatewayBusy) fail(409, "账号池忙，请稍后重试");
      const available = (await snapshot(req.user.id)).filter(
        (a) => a.state === "ready" && !a.pending && !scanning.has(a.id),
      );
      if (!available.length)
        fail(409, "没有空闲且已登录的账号，请先打开账号池登录");
      for (const a of available) scanning.add(a.id);
      return available;
    });
    const results = await Promise.all(
      users.map(async (a) => {
        try {
          return {
            label: a.label,
            count: (await browser.syncVoices(a.id)).length,
          };
        } catch (e) {
          return {
            label: a.label,
            count: 0,
            error: e.safe ? e.message : "暂时无法读取音色",
          };
        } finally {
          scanning.delete(a.id);
        }
      }),
    );
    res.json({ results });
  });
  router.get("/doubao/voices", async (req, res) => {
    const scene = z.uuid().parse(req.query.scene);
    const jobs = await query(
      "SELECT k.cue,j.id,j.shot,j.status,j.detail,j.label,j.prompt,v.speaker_key AS speakerKey,v.speaker_name AS speakerName,v.role_id AS roleId,v.previous_audio AS previous,a.id AS asset,a.name,a.mime,a.size FROM doubao_jobs j JOIN doubao_voice_jobs v ON j.id=v.job LEFT JOIN doubao_cues k ON k.job=j.id LEFT JOIN assets a ON j.asset=a.id AND a.project=j.project WHERE j.uid=? AND j.project=? AND j.scene=? ORDER BY j.created DESC LIMIT 500",
      [req.user.id, req.params.id, scene],
    );
    const accounts = (await snapshot(req.user.id)).map(
      ({ label, state, voices }) => ({ label, state, voices }),
    );
    res.set("Cache-Control", "no-store").json({ jobs, accounts });
  });
  // One project-wide index for the current user's slots. Do not include
  // prompts, other users' jobs or video files that were removed from assets.
  router.get("/doubao/account-videos", async (req, res) => {
    const videos = await query(
      `SELECT j.account, j.scene, j.shot, a.id AS asset
       FROM doubao_jobs j
       JOIN doubao_accounts d ON d.id=j.account AND d.uid=j.uid
       JOIN doubao_video_jobs v ON v.job=j.id
       JOIN assets a ON a.id=j.asset AND a.project=j.project
       WHERE j.uid=? AND j.project=? AND j.status='done' AND a.mime LIKE 'video/%'
       ORDER BY a.created_at DESC, a.id DESC`,
      [req.user.id, req.params.id],
    );
    res.set("Cache-Control", "no-store").json(videos);
  });
  router.get("/doubao/videos", async (req, res) => {
    const scene = z.uuid().parse(req.query.scene);
    const rows = await query(
      "SELECT j.id,j.shot,j.status,j.detail,j.label,a.id AS asset,a.name,a.mime,a.size FROM doubao_jobs j JOIN doubao_video_jobs v ON v.job=j.id LEFT JOIN assets a ON a.id=j.asset AND a.project=j.project WHERE j.uid=? AND j.project=? AND j.scene=? ORDER BY j.created DESC LIMIT 250",
      [req.user.id, req.params.id, scene],
    );
    res.json(rows);
  });
  router.get("/doubao", async (req, res) => {
    const uid = req.user.id,
      scene = z.uuid().parse(req.query.scene);
    const accounts = await snapshot(uid);
    const locked = [...active.values()]
      .filter((j) => j.project === req.params.id && j.scene === scene)
      .map((j) => j.shot);
    const jobs = await query(
      "SELECT j.id,shot,account,label,prompt,status,detail,IF(w.job IS NOT NULL,'voice',IF(c.mode IN ('chat','storyboard','polish'),'text',IF(v.job IS NULL,'image','video'))) AS kind,w.speaker_name AS speakerName,c.mode AS creation,c.unbound,v.reference_id AS reference,j.asset AS aid,a.id AS file,a.name,a.mime,a.size FROM doubao_jobs j LEFT JOIN doubao_voice_jobs w ON w.job=j.id LEFT JOIN doubao_video_jobs v ON v.job=j.id LEFT JOIN doubao_creations c ON c.job=j.id LEFT JOIN assets a ON j.asset=a.id AND a.project=j.project WHERE j.uid=? AND j.project=? AND scene=? ORDER BY created DESC LIMIT 250",
      [uid, req.params.id, scene],
    );
    res.json({
      accounts,
      creationEnabled: true,
      videoEnabled: true,
      gatewayBusy,
      locked,
      jobs: jobs.map(({ file, name, mime, size, ...j }) => ({
        ...j,
        asset: file ? { id: file, name, mime, size } : null,
      })),
    });
  });
  router.post("/doubao/accounts", limit(12), async (req, res) => {
    const uid = req.user.id,
      label = z.string().trim().min(1).max(30).parse(req.body.label);
    const id = uuid();
    await serialize(async () => {
      if ((await acct(uid)).length >= 8) fail(422, "本机每人最多添加 8 个账号");
      await query("INSERT INTO doubao_accounts(id,uid,label) VALUES(?,?,?)", [
        id,
        uid,
        label,
      ]);
    });
    res.json({ id });
  });
  router.post(
    "/doubao/accounts/:accountId/:action",
    limit(25),
    async (req, res) => {
      const { accountId: id, action } = req.params;
      const accounts = await acct(req.user.id),
        slot = accounts.findIndex((a) => a.id === id);
      if (slot < 0) fail(404, "找不到账号");
      try {
        if (action === "open") {
          if (lanes.has(id) && browser.state(id) === "closed")
            fail(409, "任务正在处理，请稍后再打开账号");
          await browser.connect(id, slot);
        } else if (action === "task")
          await browser.focusTask(id, z.uuid().parse(req.body.job));
        else if (action === "resolve")
          await serialize(async () => {
            const j = holds.get(id);
            if (!j || j.uid !== req.user.id || j.id !== req.body.job)
              fail(409, "待核对任务已变化，请刷新");
            await edit(
              j,
              "cancelled",
              "已人工确认豆包任务结束，未自动收取结果",
            );
            holds.delete(id);
            release(j);
          });
        else if (action === "close" || action === "remove")
          await serialize(async () => {
            if (scanning.has(id)) fail(409, "正在读取音色，请稍后再试");
            if (holds.has(id)) fail(409, "请先核对该账号上次任务");
            if (lanes.has(id)) fail(409, "请先等待或停止该账号的任务");
            await browser.disconnect(id);
            if (action === "remove") {
              await rm(resolve(".runtime/doubao", z.uuid().parse(id)), {
                recursive: true,
                force: true,
              });
              await query("DELETE FROM doubao_accounts WHERE id=? AND uid=?", [
                id,
                req.user.id,
              ]);
            }
          });
        else fail(400, "操作无效");
      } catch (e) {
        if (e.safe) fail(409, e.message);
        throw e;
      }
      res.json({ ok: true });
    },
  );
  router.post("/doubao/jobs", limit(15), async (req, res) => {
    const input =
      req.body?.creation !== undefined
        ? creation.parse(req.body)
        : batch.parse(req.body);
    const { scene } = input;
    const tasks = input.tasks || [
      {
        shot: input.target || uuid(),
        unbound: !input.target,
        creation: input.creation,
        account: input.account,
        prompt: input.prompt,
        kind: ["video", "image"].includes(input.creation)
          ? input.creation
          : "text",
      },
    ];
    const uid = req.user.id,
      project = req.params.id;
    await serialize(async () => {
      if (gatewayBusy || closing) fail(409, "豆包网关忙，请稍后再提交网页任务");
      const users = await snapshot(uid);
      for (const t of tasks)
        if (t.account && !users.some((a) => a.id === t.account))
          fail(403, "只能使用自己的豆包账号");
      const [p] = await query(
        "SELECT board FROM projects p JOIN members m ON p.id=m.project WHERE p.id=? AND m.uid=? AND m.permission<>'viewer'",
        [project, uid],
      );
      if (!p) fail(403, "需要编辑权限");
      const shots = p.board.find((x) => x.id === scene)?.shots;
      if (!shots) fail(404, "场次已删除，请重新加载");
      if (
        input.creation &&
        [...active.values()].some(
          (j) =>
            j.uid === uid &&
            j.project === project &&
            j.scene === scene &&
            j.creation === input.creation &&
            j.prompt === input.prompt &&
            (j.unbound ? !input.target : j.shot === input.target),
        )
      )
        fail(409, "相同的创作任务正在运行，请查看任务记录");
      if (new Set(tasks.map((t) => t.shot)).size !== tasks.length)
        fail(409, "每镜只能分配一次");
      for (const t of tasks) {
        if (t.unbound) {
          t.index = 0;
          continue;
        }
        if (t.kind === "text") fail(422, "文字创作不绑定分镜");
        t.index = shots.findIndex((x) => x.id === t.shot);
        if (t.index < 0) fail(404, "分镜已变化，请重新加载");
        if (
          t.reference &&
          (t.kind !== "video" || !matchesReference(p.board, shots[t.index], t))
        )
          fail(422, "参考图与分镜不匹配，请重新确认");
        if (t.pack) {
          if (t.kind !== "video" || t.reference || t.portrait)
            fail(422, "请选择单独的角色表演视频");
          t.performance = await checkPack(p.board, uid, project, scene, t);
        }
        if (t.speaker) validateSpeech(p.board, shots[t.index], t);
        if (active.has(lock({ project, scene, shot: t.shot })))
          fail(409, "该镜头正在排队、生成或待核对，请勿重复发送");
      }
      const assigned = plan(users, tasks);
      const jobs = tasks.map((t, i) => {
        const account = assigned[i];
        if (!account)
          fail(
            409,
            t.speaker
              ? "没有就绪账号能匹配指定音色，请同步音色后再试"
              : t.account
                ? "指定账号未就绪，请检查账号或改为自动均分"
                : "没有就绪的账号，请先登录或核对上次任务",
          );
        return {
          ...t,
          project,
          uid,
          scene,
          id: uuid(),
          account,
          auto: !t.account,
          label: users.find((a) => a.id === account).label,
          identity: browser.identity(account),
          controller: new AbortController(),
          attempted: new Set(),
        };
      });
      await transaction(async (db) => {
        for (const j of jobs) {
          await query(
            "INSERT INTO doubao_jobs(id,uid,project,scene,shot,account,label,prompt,status) VALUES(?,?,?,?,?,?,?,?,'queued')",
            [j.id, uid, project, scene, j.shot, j.account, j.label, j.prompt],
            db,
          );
          if (j.speaker)
            await query(
              "INSERT INTO doubao_voice_jobs(job,speaker_key,speaker_name,role_id,previous_audio) VALUES(?,?,?,?,?)",
              [j.id, j.speaker.key, j.speaker.name, j.roleId, j.previous],
              db,
            );
          if (j.cue)
            await query(
              "INSERT INTO doubao_cues(job,cue) VALUES(?,?)",
              [j.id, j.cue],
              db,
            );
          if (j.creation)
            await query(
              "INSERT INTO doubao_creations(job,mode,unbound) VALUES(?,?,?)",
              [j.id, j.creation, j.unbound],
              db,
            );
          if (j.performance)
            await query(
              "INSERT INTO doubao_performances(job,signature,dialogue,seconds) VALUES(?,?,?,?)",
              [
                j.id,
                j.performance.key,
                j.performance.audio.id,
                j.performance.plan.seconds,
              ],
              db,
            );
          if (j.kind === "video")
            await query(
              "INSERT INTO doubao_video_jobs(job,reference_id) VALUES(?,?)",
              [j.id, j.reference || null],
              db,
            );
        }
      });
      for (const j of jobs) if (j.pack) consume(j.pack);
      for (const j of jobs) enqueue(j);
      for (const id of new Set(assigned)) void drain(id, saveFile);
      res.json({ ids: jobs.map((j) => j.id), assigned });
    });
  });
  router.post("/doubao/jobs/:job/stop", async (req, res) => {
    await serialize(async () => {
      const j = [...active.values()].find(
        (j) =>
          j.id === req.params.job &&
          j.uid === req.user.id &&
          j.project === req.params.id,
      );
      if (!j || j.saving || j.held) fail(409, "任务已结束、正在保存或待核对");
      j.controller.abort();
      if (!j.started) {
        const lane = lanes.get(j.account);
        lane.splice(lane.indexOf(j), 1);
        release(j);
        await edit(j, "cancelled", "已从队列移除，未发送");
      }
    });
    res.json({ ok: true });
  });
}
