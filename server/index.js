import { stageSchema } from "./stage-schema.js";
import { installedVoices, synthesize } from "./voice.js";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { fileTypeFromBuffer } from "file-type";
import {
  randomUUID as uuid,
  randomBytes,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { query, initialize, transaction, fail, project } from "./db.js";
import { catalog, generate } from "./ai.js";

const env = process.env,
  app = express(),
  local = env.LOCAL_STUDIO === "1",
  files = resolve(env.UPLOAD_DIR || "uploads");
const voices = installedVoices(local);
await mkdir(files, { recursive: true, mode: 0o700 });
await initialize();
const digest = (s) => createHash("sha256").update(s).digest("hex");
const random = () => randomBytes(32).toString("hex");
const limit = (n) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    message: { error: "操作频繁，请稍后再试" },
  });
const str = (n) => z.string().trim().min(1).max(n);
const asyncHash = promisify(scrypt);
const credentials = z.object({
  login: str(80)
    .toLowerCase()
    .regex(/^[\p{L}\p{N}@._-]{3,80}$/u),
  password: z.string().min(8).max(128),
});
const cookie = {
  httpOnly: true,
  sameSite: "lax",
  secure: env.SECURE_COOKIE === "1",
  path: "/",
};
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": null,
        "img-src": ["'self'", "blob:", "data:"],
      },
    },
  }),
);
app.use(
  "/api",
  (req, res, next) => {
    if (local && !["127.0.0.1", "localhost"].includes(req.hostname))
      fail(403, "仅允许本机访问");
    if (req.method !== "GET" && req.headers["x-frameflow"] !== "1")
      fail(403, "请求来源无效");
    res.set("Cache-Control", "no-store");
    next();
  },
  express.json({ limit: "5mb" }),
  async (req, res, next) => {
    const raw = req.headers.cookie?.match(
      /(?:^|; *)ff_session=([a-f0-9]{64})/,
    )?.[1];
    if (raw) {
      req.token = digest(raw);
      [req.user] = await query(
        "SELECT u.id,u.name,u.login FROM sessions s JOIN users u ON s.uid=u.id WHERE token=? AND expires>NOW()",
        [req.token],
      );
    }
    next();
  },
);
async function session(req, res, id) {
  const token = random();
  await transaction(async (db) => {
    if (req.token)
      await query("DELETE FROM sessions WHERE token=?", [req.token], db);
    await query(
      "INSERT INTO sessions VALUES(?,?,DATE_ADD(NOW(),INTERVAL 30 DAY))",
      [digest(token), id],
      db,
    );
  });
  res
    .cookie("ff_session", token, { ...cookie, maxAge: 2592000000 })
    .json({ id });
}
app.get("/api/me", (req, res) =>
  res.json({
    user: req.user || null,
    local,
    voices,
    models: catalog(),
    code: !!env.REGISTRATION_CODE,
  }),
);
app.post("/api/auth/:mode", limit(20), async (req, res) => {
  const mode = req.params.mode;
  if (mode === "logout") {
    if (req.token)
      await query("DELETE FROM sessions WHERE token=?", [req.token]);
    return res.clearCookie("ff_session", cookie).json({});
  }
  if (mode === "guest" && (!local || req.user)) fail(403, "无法创建本机账户");
  let login = null,
    hash = null;
  if (mode !== "guest") {
    const c = credentials.parse(req.body);
    login = c.login;
    if (mode === "login") {
      const [u] = await query("SELECT * FROM users WHERE login=?", [login]);
      const [salt, expected] = u?.password_hash?.split(":") || [
        random(),
        "0".repeat(128),
      ];
      if (
        !timingSafeEqual(
          await asyncHash(c.password, salt, 64),
          Buffer.from(expected, "hex"),
        ) ||
        !u
      )
        fail(401, "账号或密码有误");
      return session(req, res, u.id);
    }
    if (mode !== "register" || req.user?.login) fail(400, "请先退出当前账号");
    if (env.REGISTRATION_CODE && req.body.code !== env.REGISTRATION_CODE)
      fail(403, "注册码不正确");
    const salt = randomBytes(16).toString("hex");
    hash = salt + ":" + (await asyncHash(c.password, salt, 64)).toString("hex");
  }
  const id = req.user?.id || uuid(),
    name = login ? login.slice(0, 40) : "本机创作者";
  await transaction(async (db) => {
    if (req.user) {
      const r = await query(
        "UPDATE users SET login=?,password_hash=?,name=? WHERE id=? AND login IS NULL",
        [login, hash, name, id],
        db,
      );
      if (!r.affectedRows) fail(409, "账号状态已变化");
    } else {
      await query(
        "INSERT INTO users(id,name,login,password_hash) VALUES(?,?,?,?)",
        [id, name, login, hash],
        db,
      );
      await project(db, id, "雾海来信", true);
    }
  });
  await session(req, res, id);
});
app.use("/api", (req, res, next) =>
  req.user ? next() : res.status(401).json({ error: "请重新登录" }),
);
app.get("/api/projects", async (req, res) =>
  res.json(
    await query(
      "SELECT p.id,title,permission,updated_at FROM projects p JOIN members m ON m.project=p.id WHERE uid=? ORDER BY updated_at DESC",
      [req.user.id],
    ),
  ),
);
app.post("/api/projects", async (req, res) =>
  res.json({
    id: await transaction((db) =>
      project(db, req.user.id, str(80).parse(req.body.title)),
    ),
  }),
);
app.post("/api/join", limit(30), async (req, res) => {
  const token = digest(str(128).parse(req.body.token));
  const id = await transaction(async (db) => {
    const [v] = await query(
      "SELECT * FROM invites WHERE token=? AND expires>NOW() FOR UPDATE",
      [token],
      db,
    );
    if (!v) fail(410, "邀请已失效或被使用");
    const [m] = await query(
      "SELECT permission FROM members WHERE project=? AND uid=?",
      [v.project, req.user.id],
      db,
    );
    if (m) fail(409, "你已经是项目成员");
    await query(
      "INSERT INTO members VALUES(?,?,?)",
      [v.project, req.user.id, v.permission],
      db,
    );
    await query("DELETE FROM invites WHERE token=?", [token], db);
    return v.project;
  });
  res.json({ id });
});
const router = express.Router({ mergeParams: true });
app.use("/api/projects/:id", router);
router.use(async (req, res, next) => {
  const [m] = await query(
    "SELECT permission FROM members WHERE project=? AND uid=?",
    [req.params.id, req.user.id],
  );
  if (!m) fail(403, "无法访问此项目");
  req.role = m.permission;
  if (req.method !== "GET" && req.role === "viewer")
    fail(403, "此项目仅可查看");
  next();
});
const owner = (req, res, next) => {
  if (req.role !== "owner") fail(403, "仅所有者可管理成员");
  next();
};
const permission = z.enum(["viewer", "editor"]);
router.get("/members", owner, async (req, res) =>
  res.json(
    await query(
      "SELECT id,name,permission FROM members JOIN users ON uid=id WHERE project=?",
      [req.params.id],
    ),
  ),
);
router.post("/invite", owner, async (req, res) => {
  const token = random();
  await query(
    "INSERT INTO invites VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 24 HOUR))",
    [digest(token), req.params.id, permission.parse(req.body.permission)],
  );
  res.json({ token });
});
router.delete("/invite", owner, async (req, res) => {
  await query("DELETE FROM invites WHERE project=?", [req.params.id]);
  res.json({});
});
router.patch("/members/:uid", owner, async (req, res) => {
  const role = req.body.permission;
  const where = " WHERE project=? AND uid=? AND permission<>'owner'";
  const args = [req.params.id, req.params.uid];
  if (role === "remove") await query("DELETE FROM members" + where, args);
  else
    await query("UPDATE members SET permission=?" + where, [
      permission.parse(role),
      ...args,
    ]);
  res.json({});
});
router.get("/", async (req, res) => {
  const [p] = await query("SELECT * FROM projects WHERE id=?", [req.params.id]);
  const assets = await query(
    "SELECT id,name,mime,size FROM assets WHERE project=? ORDER BY created_at DESC",
    [p.id],
  );
  res.json({ ...p, permission: req.role, assets });
});
const ref = z.union([z.uuid(), z.literal(""), z.string().regex(/^demo[1-6]$/)]);
const point = z.object({ x: z.number().finite(), y: z.number().finite() });
const speaker = z.object({
  key: z.string().regex(/^[a-f0-9]{64}$/),
  name: str(80),
});
const character = z.object({
  speaker: speaker.optional(),
  id: z.uuid(),
  name: str(50),
  bio: z.string().max(800),
  portrait: ref,
  voice: z.string().max(120),
  pos: point.optional(),
});
const shot = z.object({
  stage: stageSchema.optional(),
  roleId: z.union([z.uuid(), z.literal("")]).optional(),
  flow: point.optional(),
  dub: z
    .object({
      record: z
        .object({
          asset: z.uuid(),
          key: z.string().length(64),
          roleId: z.union([z.uuid(), z.literal("")]),
          text: z.string().max(1000),
        })
        .optional(),
      speaker: speaker.optional(),
      pos: point.optional(),
      voice: z.string().max(120).optional(),
      rate: z.number().int().min(90).max(300).optional(),
      gain: z.number().min(0).max(1).optional(),
      original: z.number().min(0).max(1).optional(),
    })
    .optional(),
  id: z.uuid(),
  title: str(80),
  description: z.string().max(4000),
  dialogue: z.string().max(2000),
  duration: z.number().min(1).max(600),
  videoNode: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
      prompt: z.string().max(2000),
      ratio: z.enum(["16:9", "9:16", "1:1"]),
    })
    .optional(),
  kind: str(20),
  asset: ref,
  audio: ref,
  x: z.number().finite(),
  y: z.number().finite(),
});
const widget = z.object({
  id: z.uuid(),
  type: z.enum([
    "dashboard",
    "time",
    "stats",
    "ribbon",
    "bars",
    "dots",
    "milestones",
    "globe",
    "play",
    "count",
    "kinds",
    "ranking",
    "materials",
  ]),
  x: z.number().finite(),
  y: z.number().finite(),
  scale: z.number().min(0.35).max(3),
  dark: z.boolean(),
  paused: z.boolean(),
});
const doc = z
  .object({
    revision: z.number().int().positive(),
    title: str(80),
    board: z
      .array(
        z.object({
          id: z.uuid(),
          title: str(80),
          shots: z.array(shot).max(1000),
          cast: z.array(character).max(60).optional(),
          lead: z.uuid().optional(),
          start: point.optional(),
          end: point.optional(),
          widgets: z.array(widget).max(64).optional(),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine((d) => {
    const ids = d.board.flatMap((s) => [
      s.id,
      ...s.shots.map((o) => o.id),
      ...(s.widgets || []).map((w) => w.id),
    ]);
    const roles = (d.board[0].cast || []).map((r) => r.id);
    if (
      new Set(roles).size !== roles.length ||
      d.board.slice(1).some((a) => a.cast || a.lead)
    )
      return false;
    if (d.board[0].lead && !roles.includes(d.board[0].lead)) return false;
    if (
      d.board.some((a) =>
        a.shots.some(
          (s) =>
            (s.roleId && !roles.includes(s.roleId)) ||
            s.stage?.lines.some((c) => c.role && !roles.includes(c.role)),
        ),
      )
    )
      return false;
    return new Set(ids).size === ids.length;
  });
router.post("/validate", async (req, res) => {
  const { board, title } = doc.parse(req.body);
  res.json({ board, title });
});
router.put("/", async (req, res) => {
  const { board, revision, title } = doc.parse(req.body),
    id = req.params.id;
  await transaction(async (db) => {
    const r = await query(
      "UPDATE projects SET board=?,title=?,revision=revision+1 WHERE id=? AND revision=?",
      [JSON.stringify(board), title, id, revision],
      db,
    );
    if (!r.affectedRows)
      fail(409, "项目已在其他窗口修改，请导出草稿或重新载入");
    const assets = new Map(
      (await query("SELECT id,mime FROM assets WHERE project=?", [id], db)).map(
        (a) => [a.id, a.mime],
      ),
    );
    for (const r of board[0].cast || []) {
      if (
        r.portrait &&
        !/^demo[1-6]$/.test(r.portrait) &&
        !assets.get(r.portrait)?.startsWith("image/")
      )
        fail(422, "人设图已失效或不是图片");
    }
    for (const s of board.flatMap((a) => a.shots)) {
      if (
        s.asset &&
        !/^demo[1-6]$/.test(s.asset) &&
        !/^(image|video)\//.test(assets.get(s.asset))
      )
        fail(422, "画面素材已失效");
      if (
        s.stage?.live &&
        (!assets.get(s.stage.live.video)?.startsWith("video/") ||
          !assets.get(s.stage.live.audio)?.startsWith("audio/"))
      )
        fail(422, "表演成片已失效");
      const result = s.stage?.result;
      if (
        result &&
        (!assets.get(result.video)?.startsWith("video/") ||
          !assets.get(result.audio)?.startsWith("audio/"))
      )
        fail(422, "表演预览已失效");
      if (
        s.stage?.lines.some(
          (c) => c.audio && !assets.get(c.audio)?.startsWith("audio/"),
        )
      )
        fail(422, "表演台词引用的音频不可用");
      if (s.audio && !assets.get(s.audio)?.startsWith("audio/"))
        fail(422, "音频素材已失效");
    }
  });
  res.json({ revision: revision + 1 });
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 80 * 1024 * 1024, files: 1, fields: 0 },
});
async function saveFile(id, buffer, name, onlyImage = false) {
  const mime = (await fileTypeFromBuffer(buffer))?.mime;
  if (
    ![
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/gif",
      "video/mp4",
      "video/webm",
      "video/quicktime",
      "audio/mpeg",
      "audio/wav",
      "audio/mp4",
      "audio/ogg",
      "audio/x-wav",
    ].includes(mime) ||
    (onlyImage && !mime.startsWith("image/"))
  )
    fail(
      415,
      "文件格式不支持，请使用 JPG、PNG、WebP、GIF、MP4、MOV、WebM、MP3、M4A、WAV 或 OGG",
    );
  const asset = {
    id: uuid(),
    name: name.slice(0, 180),
    mime,
    size: buffer.length,
  };
  await writeFile(resolve(files, asset.id), buffer, {
    flag: "wx",
    mode: 0o600,
  });
  try {
    await query(
      "INSERT INTO assets(id,project,name,mime,size) VALUES(?,?,?,?,?)",
      [asset.id, id, asset.name, mime, asset.size],
    );
  } catch (e) {
    await unlink(resolve(files, asset.id));
    throw e;
  }
  return asset;
}
router.post("/voice", limit(20), async (req, res) => {
  if (!voices.length) fail(503, "当前主机没有可用音色，请上传配音文件");
  const { wav, name } = await synthesize(voices, req.body);
  res.json(await saveFile(req.params.id, wav, name));
});
router.post("/assets", limit(60), upload.single("file"), async (req, res) => {
  if (!req.file) fail(400, "请选择文件");
  res.json(
    await saveFile(
      req.params.id,
      req.file.buffer,
      Buffer.from(req.file.originalname, "latin1").toString("utf8"),
    ),
  );
});
router.get("/assets/:aid", async (req, res) => {
  const [a] = await query(
    "SELECT id,mime FROM assets WHERE id=? AND project=?",
    [req.params.aid, req.params.id],
  );
  if (!a) fail(404, "找不到素材");
  res.type(a.mime).sendFile(resolve(files, a.id));
});
router.patch("/assets/:aid", async (req, res) => {
  await query("UPDATE assets SET name=? WHERE id=? AND project=?", [
    str(180).parse(req.body.name),
    req.params.aid,
    req.params.id,
  ]);
  res.json({});
});
router.delete("/assets/:aid", async (req, res) => {
  const { aid, id } = req.params;
  const path = await transaction(async (db) => {
    const [p] = await query(
      "SELECT board FROM projects WHERE id=? FOR UPDATE",
      [id],
      db,
    );
    const [asset] = await query(
      "SELECT id FROM assets WHERE id=? AND project=?",
      [aid, id],
      db,
    );
    if (!asset) fail(404, "素材不存在");
    if (
      p.board[0].cast?.some((r) => r.portrait === asset.id) ||
      p.board.some((a) =>
        a.shots.some(
          (s) =>
            [
              s.asset,
              s.audio,
              s.stage?.live?.video,
              s.stage?.live?.audio,
              s.stage?.result?.video,
              s.stage?.result?.audio,
            ].includes(asset.id) ||
            s.stage?.lines.some((c) => c.audio === asset.id),
        ),
      )
    )
      fail(409, "素材使用中，请先从角色或分镜移除");
    await query("DELETE FROM assets WHERE id=?", [asset.id], db);
    return resolve(files, asset.id);
  });
  await unlink(path);
  res.json({});
});
router.post("/generate", limit(10), async (req, res) => {
  if (
    !local &&
    env.ALLOW_SHARED_KEYS !== "1" &&
    !(typeof req.body.key === "string" && req.body.key.trim())
  )
    fail(403, "请使用个人模型密钥");
  const out = await generate(req.body);
  res.json(
    Buffer.isBuffer(out)
      ? {
          asset: await saveFile(
            req.params.id,
            out,
            "AI 画面 · " + req.body.prompt.trim().slice(0, 26),
            true,
          ),
        }
      : out,
  );
});
if (local) {
  const { installStage } = await import("./stage.js");
  installStage(router, { saveFile, voices, files, limit });
  const { installPortrait } = await import("./portrait.js");
  installPortrait(router, { saveFile, voices, files, limit });
}
const doubao = local ? await import("./doubao.js") : null;
if (doubao) await doubao.installDoubao(router, saveFile, limit);
app.use("/api", (req, res) => res.status(404).json({ error: "接口不存在" }));
app.use(express.static("dist"));
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  const known =
    e instanceof z.ZodError
      ? "请检查必填项、长度及数值范围"
      : e instanceof multer.MulterError
        ? "单个文件不能超过 80 MB"
        : e.code === "ER_DUP_ENTRY"
          ? "账号已存在"
          : e.type === "entity.too.large"
            ? "提交内容过大"
            : null;
  if (!known && !e.publicStatus) console.error(e.name, e.code);
  res.status(e.publicStatus || (known ? 400 : 500)).json({
    error: known || (e.publicStatus ? e.message : "服务暂时异常，请稍后重试"),
  });
});
const port = Number(env.PORT || 4831);
const listener = app.listen(
  port,
  local ? "127.0.0.1" : env.HOST || "127.0.0.1",
  () => console.log("帧序已启动 http://127.0.0.1:" + port),
);

if (doubao) {
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => process.exit(1), 45000);
    deadline.unref();
    const stopped = new Promise((resolve) => listener.close(resolve));
    try {
      await Promise.all([stopped, doubao.shutdownDoubao()]);
      process.exit(0);
    } catch {
      process.exit(1);
    }
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(signal, shutdown);
}
