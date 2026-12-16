import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
const root = "http://127.0.0.1:" + (process.env.PORT || 4831) + "/api";
function agent() {
  let cookie = "";
  return async (path, body, status = 200, method = body ? "POST" : "GET") => {
    const form = body instanceof FormData;
    const r = await fetch(root + path, {
      method,
      body: form ? body : JSON.stringify(body),
      headers: {
        cookie,
        "X-FrameFlow": "1",
        ...(!form ? { "Content-Type": "application/json" } : {}),
      },
    });
    const data = r.headers.get("content-type")?.includes("application/json")
      ? await r.json()
      : Buffer.from(await r.arrayBuffer());
    assert.equal(
      r.status,
      status,
      path + " " + r.status + " " + (data.error || ""),
    );
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    return data;
  };
}
const admin = agent(),
  member = agent(),
  other = agent();
const cred = { login: "qa" + randomUUID(), password: randomUUID() };
await admin("/auth/guest", {});
const [p] = await admin("/projects");
await admin("/auth/register", cred);
await admin("/auth/logout", {});
await admin("/projects", undefined, 401);
await admin("/auth/login", cred);
assert.equal((await admin("/projects"))[0].id, p.id);
console.log("PASS 临时账号绑定、登录、退出、恢复项目");
const base = "/projects/" + p.id;
const doc = await admin(base);
const restored = await admin(base + "/validate", doc);
assert.deepEqual(restored.board, doc.board);
await admin(base + "/validate", { ...doc, board: [] }, 400);
const { id } = await member("/auth/guest", {});
await member(base, undefined, 403);
const invitation = await admin(base + "/invite", { permission: "viewer" });
await member("/join", invitation);
await other("/auth/guest", {});
await other("/join", invitation, 410);
await member(base);
await member(base, doc, 403, "PUT");
await member(base + "/assets", {}, 403);
await member(base + "/generate", {}, 403);
await member(base + "/doubao/accounts", { label: "只读" }, 403);
await member(base + "/doubao/account-videos", undefined, 403);
await member(base + "/doubao?scene=" + doc.board[0].id, undefined, 403);
await admin(base + "/members/" + id, { permission: "editor" }, 200, "PATCH");
await member(base + "/invite", { permission: "editor" }, 403);
console.log("PASS 未授权访问、一次性邀请、只读限制、角色更改、成员管理限制");
function file(b) {
  const data = new FormData();
  data.append("file", new Blob([b]), "夜景.webp");
  return data;
}
const raw = readFileSync("public/stills/1.webp");
await member(base + "/assets", file("unrecognized file"), 415);
const a = await member(base + "/assets", file(raw));
assert.equal(a.name, "夜景.webp");
const path = base + "/assets/" + a.id;
assert.deepEqual(await admin(path), raw);
await other(path, undefined, 403);
await member(path, { name: "新名称" }, 200, "PATCH");
doc.board[0].shots[0].asset = a.id;
doc.board[0].shots[0].x = -3000;
await member(base, doc, 200, "PUT");
await admin(base, doc, 409, "PUT");
await admin(path, {}, 409, "DELETE");
const fresh = await admin(base);
assert.equal(fresh.assets[0].name, "新名称");
assert.equal(fresh.board[0].shots[0].x, -3000);
fresh.board[0].shots[0].asset = "";
await admin(base, fresh, 200, "PUT");
await admin(path, {}, 200, "DELETE");
await admin(path, undefined, 404);
await admin(base + "/members/" + id, { permission: "remove" }, 200, "PATCH");
await member(base, undefined, 403);
console.log(
  "PASS 文件类型、中文名、授权读取、改名、保存、并发冲突、删除保护、成员移除",
);
const withWidgets = await admin(base);
const sample = {
  id: randomUUID(),
  type: "dashboard",
  x: -235,
  y: 887.5,
  scale: 0.75,
  paused: true,
  dark: true,
};
withWidgets.board[0].widgets = [sample];
await admin(base, withWidgets, 200, "PUT");
const checked = await admin(base);
assert.deepEqual(checked.board[0].widgets, [sample]);
assert.deepEqual(
  (await admin(base + "/validate", checked)).board,
  checked.board,
);
const newInvite = await admin(base + "/invite", { permission: "viewer" });
await member("/join", newInvite);
assert.deepEqual((await member(base)).board[0].widgets, [sample]);
checked.board[0].widgets = [];
await member(base, checked, 403, "PUT");
for (const invalid of [
  { scale: 0 },
  { type: "html" },
  { id: checked.board[0].shots[0].id },
  { paused: "false" },
]) {
  checked.board[0].widgets = [{ ...sample, ...invalid }];
  await admin(base, checked, 400, "PUT");
}
assert.deepEqual((await admin(base)).board[0].widgets, [sample]);
console.log("PASS 组件保存、恢复校验、只读保护、非法组件与重复 ID 拒绝");
