import { chromium } from "playwright-core";
import { readFileSync, mkdtempSync, symlinkSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
const cwd = mkdtempSync(tmpdir() + "/ff-test-");
for (const f of ["dist", "server", "public"])
  symlinkSync(resolve(f), cwd + "/" + f);
const port = String(52000 + Math.floor(Math.random() * 8000));
const start = () =>
  spawn(
    process.execPath,
    ["scripts/local.js"].map((f) => resolve(f)),
    {
      cwd,
      env: {
        ...process.env,
        PORT: port,
        NODE_OPTIONS:
          '--import="' +
          new URL("./doubao-fixture.mjs", import.meta.url).href +
          '"',
      },
      stdio: "inherit",
    },
  );
let server = start(),
  exited = once(server, "exit");
const url = "http://127.0.0.1:" + port;
let b;
async function ready() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw Error("server closed");
    if (await fetch(url).catch(() => null)) break;
    await wait(250);
  }
}
try {
  await ready();
  b = await chromium.launch({ channel: "chrome", headless: true });
  const p = await b.newPage({ viewport: { width: 1410, height: 898 } });
  p.on("pageerror", (e) => console.log(e.message));
  p.setDefaultTimeout(20000);
  const btn = (name) => p.getByRole("button", { name, exact: true }),
    click = (name) => btn(name).click();
  await p.goto(url + "/?doubao=1&view=canvas");
  await click("打开两个登录窗口");
  await p.getByText("2 / 2 就绪", { exact: true }).waitFor();
  assert.equal(await p.getByText("小组件").count(), 0);
  await p.getByLabel("选择一封来信").check();
  await p.getByLabel("选择沿海列车").check();
  await p.getByLabel("沿海列车提示词").fill("模拟失败");
  const preview = (name) =>
    p.getByLabel(name + "账号").getAttribute("data-assigned");
  const id1 = await preview("海岸初晨"),
    id2 = await preview("海风的信");
  assert.notEqual(id1, id2);
  assert.equal(await preview("一封来信"), id1);
  assert.equal(await p.getByText("预计 +2", { exact: true }).count(), 2);
  await p.getByLabel("选择海岸初晨").uncheck();
  assert.equal(await preview("海风的信"), id2);
  await p.getByLabel("选择海岸初晨").check();
  await p.getByLabel("海岸初晨账号").selectOption(id2);
  assert.equal(await p.getByLabel("海岸初晨账号").inputValue(), id2);
  await click("均分账号");
  assert.equal(await p.getByLabel("海岸初晨账号").inputValue(), "");
  assert.equal(await preview("海岸初晨"), id1);
  if (process.env.FF_TEST_SCREEN)
    await p.screenshot({ path: process.env.FF_TEST_SCREEN });
  await click("生成 4 镜");
  await p.locator(".db-sent").nth(1).waitFor();
  const api = async (path, body) =>
    p.evaluate(
      async ({ path, body }) => {
        const res = await fetch(
          path,
          body
            ? {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-FrameFlow": "1",
                },
                body: JSON.stringify(body),
              }
            : {},
        );
        return { status: res.status, data: await res.json() };
      },
      { path, body },
    );
  const base = "/api/projects/" + (await api("/api/projects")).data[0].id;
  const scene = (await api(base)).data.board[0];
  const task = { shot: scene.shots[0].id, account: id1, prompt: "重复镜头" };
  const post = (tasks) =>
    api(base + "/doubao/jobs", { scene: scene.id, tasks });
  assert.equal((await post([task])).status, 409);
  const textConflict = await api(base + "/doubao/gateway", {
    action: "chat",
    model: "doubao-fast",
    prompt: "互斥测试",
  });
  assert.equal(textConflict.status, 409);
  assert.match(textConflict.data.error, /网页出图/);
  assert.equal(
    (await post([{ ...task, account: crypto.randomUUID() }])).status,
    403,
  );
  await click("关闭");
  await click("编辑海风的信");
  await p.getByLabel("播放序号").fill("1");
  await click("保存");
  await btn("已保存").waitFor();
  const changed = (await api(base)).data.board[0];
  assert.equal(changed.shots[0].id, scene.shots[1].id);
  await click("豆包");
  await p.getByText("2 / 2 就绪", { exact: true }).waitFor();
  await p.getByRole("button", { name: /任务记录/ }).click();
  await p.locator(".db-done").nth(2).waitFor({ timeout: 40000 });
  await p.locator(".db-failed").first().waitFor();
  const events = readFileSync(cwd + "/events.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x));
  const t = (name, phase, id) =>
    events.find(
      (e) => e.text.includes(name) && e.phase === phase && e.id === id,
    ).at;
  assert(t("海风的信", "start", id2) < t("海岸初晨", "end", id1));
  assert(t("海岸初晨", "start", id1) < t("海风的信", "end", id2));
  assert(t("海风的信", "end", id2) < t("海岸初晨", "end", id1));
  assert(t("一封来信", "start", id1) > t("海岸初晨", "end", id1));
  console.log(
    "PASS 两个独立 Chrome 会话并行、同号串行、乱序收图、单镜失败隔离、拒绝重复和未知账号",
  );
  await click("应用 3 张新图");
  await click("关闭");
  await btn("已保存").waitFor();
  await p.reload();
  await btn("编辑海岸初晨").waitFor();
  const pixels = await p.locator("article img").evaluateAll(async (list) =>
    Promise.all(
      list.slice(0, 3).map(async (n) => {
        await n.decode();
        const c = document.createElement("canvas").getContext("2d");
        c.drawImage(n, 0, 0);
        return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
      }),
    ),
  );
  assert.deepEqual(pixels, [
    [0, 0, 255],
    [255, 0, 0],
    [0, 128, 0],
  ]);
  assert.equal((await api(base)).data.board[0].shots[3].asset, "demo4");
  console.log(
    "PASS 真实 MySQL 和素材文件存储，批量应用刷新后逐镜像素匹配，失败镜头不变",
  );
  await click("豆包");
  await p.getByText("2 / 2 就绪", { exact: true }).waitFor();
  assert.equal(
    await p.getByLabel("海岸初晨账号").getAttribute("data-last-account"),
    id1,
  );
  assert.equal(
    await p.getByLabel("海风的信账号").getAttribute("data-last-account"),
    id2,
  );
  console.log("PASS 取消勾选不改其他镜头的账号，改序后仍对应原账号和结果");
  const r = await post([task]);
  assert.equal(r.status, 200);
  assert.equal(
    (await api(base + "/doubao/jobs/" + r.data.ids[0] + "/stop", {})).status,
    200,
  );
  await wait(1300);
  assert.equal(
    (await api(base + "/doubao?scene=" + scene.id)).data.jobs[0].status,
    "cancelled",
  );
  const auto = (i) => ({ shot: scene.shots[i].id, prompt: "暂停测试" + i });
  const stop = (job) => api(base + "/doubao/jobs/" + job + "/stop", {});
  const snapshot = async () =>
    (await api(base + "/doubao?scene=" + scene.id)).data;
  async function until(predicate) {
    for (let i = 0; i < 35; i++) {
      const data = await snapshot();
      if (predicate(data)) return data;
      await wait(180);
    }
    throw Error("等待队列状态超时 " + predicate);
  }
  const races = await Promise.all([post([auto(0)]), post([auto(0)])]);
  assert.deepEqual(races.map((r) => r.status).sort(), [200, 409]);
  const first = races.find((r) => r.status === 200).data;
  const batch = await post([auto(1), auto(2), auto(3)]);
  assert.equal(batch.status, 200);
  assert.notEqual(batch.data.assigned[0], first.assigned[0]);
  assert.deepEqual(
    (await snapshot()).accounts.map((a) => a.pending),
    [2, 2],
  );
  assert.equal((await stop(batch.data.ids[2])).status, 200);
  const retry = await post([auto(3)]);
  assert.equal(retry.status, 200);
  assert.equal(retry.data.assigned[0], batch.data.assigned[2]);
  console.log(
    "PASS 并发提交同一镜仅一次入队，跨批次负载 2:2，撤下排队任务立即可重排",
  );
  const heldId = first.assigned[0],
    other = heldId === id1 ? id2 : id1;
  await until((d) =>
    d.jobs.some((j) => j.id === first.ids[0] && j.status === "sent"),
  );
  await wait(200);
  assert.equal((await stop(first.ids[0])).status, 200);
  const after = await until(
    (d) =>
      d.accounts.some((a) => a.review === first.ids[0]) &&
      d.accounts.find((a) => a.id === other).pending === 3,
  );
  assert.equal(
    after.jobs.filter(
      (j) =>
        j.account === other && ["sent", "running", "queued"].includes(j.status),
    ).length,
    3,
  );
  assert.equal((await post([auto(0)])).status, 409);
  assert.equal((await post([{ ...auto(4), account: heldId }])).status, 409);
  assert.equal(
    (
      await api(base + "/doubao/accounts/" + heldId + "/resolve", {
        job: crypto.randomUUID(),
      })
    ).status,
    409,
  );
  await click("刷新账号和任务");
  p.once("dialog", (d) => d.accept());
  await click("确认上次任务已结束");
  await until((d) => d.accounts.every((a) => !a.review));
  const resumed = await post([auto(0)]);
  assert.equal(resumed.status, 200);
  assert.equal(resumed.data.assigned[0], heldId);
  await stop(resumed.data.ids[0]);
  console.log(
    "PASS 发送后中止保留账号和镜头占用，未发送任务自动改派，人工核对后释放",
  );
  await Promise.all([batch.data.ids[1], retry.data.ids[0]].map(stop));
  await until((d) => d.accounts.every((a) => !a.pending));
  assert.equal(
    (await api(base + "/doubao/accounts/" + heldId + "/close", {})).status,
    200,
  );
  const last = await post([auto(4), auto(5)]);
  assert.deepEqual(last.data.assigned, [other, other]);
  for (const id of [...last.data.ids].reverse()) await stop(id);
  await until((d) => d.accounts.every((a) => !a.pending));
  console.log("PASS 自动派单跳过离线账号");
  const interrupted = await post([auto(4), auto(5)]);
  assert.equal(interrupted.status, 200);
  await until((d) =>
    d.jobs.some((j) => j.id === interrupted.data.ids[0] && j.status === "sent"),
  );
  await wait(200);
  server.kill("SIGTERM");
  await exited;
  server = start();
  exited = once(server, "exit");
  await ready();
  const restored = await snapshot();
  assert.equal(
    restored.accounts.find((a) => a.id === other).review,
    interrupted.data.ids[0],
  );
  assert.equal(
    restored.jobs.find((j) => j.id === interrupted.data.ids[1]).status,
    "failed",
  );
  assert.equal((await post([auto(4)])).status, 409);
  assert.equal(
    (
      await api(base + "/doubao/accounts/" + other + "/resolve", {
        job: interrupted.data.ids[0],
      })
    ).status,
    200,
  );
  assert.equal((await post([auto(4)])).status, 409);
  assert.deepEqual((await snapshot()).locked, []);
  console.log(
    "PASS 重启保留未确认任务的镜头与账号占用，排队任务未重发，无就绪账号拒绝提交",
  );
  for (const id of [id1, id2])
    assert.equal(
      (await api(base + "/doubao/accounts/" + id + "/close", {})).status,
      200,
    );
  console.log("PASS 停止任务、断开账号。以上以本地页面模拟豆包，无真实生成。");
} finally {
  await b?.close();
  server.kill("SIGTERM");
  await exited;
  rmSync(cwd, { recursive: true, force: true });
}
