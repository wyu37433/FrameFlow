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
  const p = await b.newPage({
    reducedMotion: "reduce",
    viewport: { width: 1540, height: 960 },
  });
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  p.setDefaultTimeout(20000);
  const btn = (name) => p.getByRole("button", { name, exact: true }),
    click = (name) => btn(name).click();

  const shot = async (name) => {
    if (process.env.FF_CAPTURE)
      await p.screenshot({
        path: process.env.FF_CAPTURE + "/" + name + ".png",
      });
  };

  const send = () => click("发送给豆包");
  const requests = [];
  p.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/projects/"))
      requests.push(r.url().split("/").at(-1));
  });
  await p.goto(url + "/?workspace=start");
  await click("项目操作");
  await click("豆包创作");
  const dialog = p.locator("dialog.db-panel");
  await dialog.waitFor();
  assert.equal(await dialog.locator('input[type="password"]').count(), 0);
  const plot = "黄昏，女孩回到海边的家乡，在灯塔下捡到一张写着明天日期的船票。";
  await p.getByLabel("故事梗概或剧本").fill(plot);
  assert(await btn("发送给豆包").isDisabled());
  await click("打开两个登录窗口");
  await p.getByText("2 / 2 就绪", { exact: true }).waitFor();
  assert.equal(await p.getByLabel("创作账号").inputValue(), "");
  await shot("creator");
  const jobRequest = p.waitForRequest((r) => r.url().endsWith("/doubao/jobs"));
  await send();
  const req = await jobRequest;
  const data = req.postDataJSON();
  assert.equal(data.creation, "storyboard");
  assert.equal(data.prompt, plot);
  assert.equal(data.account, undefined);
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

  const path = new URL(req.url()).pathname;
  const base = path.split("/doubao")[0];
  const project = async () => (await api(base)).data;
  assert.equal((await project()).board[0].shots.length, 0);
  assert.equal((await api(path, data)).status, 409);
  assert.equal(
    (await api(path, { ...data, account: crypto.randomUUID() })).status,
    403,
  );
  assert.equal(
    (await api(path, { ...data, creation: "chat", scene: crypto.randomUUID() }))
      .status,
    404,
  );
  await btn("追加 2 镜").waitFor();
  await shot("result");
  await click("追加 2 镜");
  await btn("已保存").waitFor();
  const shots = (await project()).board[0].shots;
  assert.equal(shots.length, 2);
  assert.equal(shots[1].title, "船票");
  console.log(
    "PASS 空项目豆包拆镜、避免重复、校验账号和场次、确认追加、持久化",
  );
  const chat = p.getByLabel("对话输入");
  await chat.fill("如何让观众感到列车即将进站？");
  await click("发送");
  assert.equal(
    await p.getByLabel("创作问题").inputValue(),
    "如何让观众感到列车即将进站？",
  );
  await send();
  await click("加入对话");
  await p
    .locator(".ff-chat")
    .getByText("让汽笛声先于列车入画。", { exact: true })
    .waitFor();
  const starts = () =>
    readFileSync(cwd + "/events.jsonl", "utf8")
      .trim()
      .split("\n")
      .map((x) => JSON.parse(x))
      .filter((e) => e.phase === "start");
  const [one, two] = starts();
  assert.notEqual(one.id, two.id);
  assert(one.text.includes("短剧导演") && two.text.includes("创作助手"));
  console.log("PASS 默认使用豆包网页登录账号、问答回填、两次创作轮换账号");
  await click("项目操作");
  await click("豆包创作");
  await click("提示词润色");
  await p.getByLabel("原始描述").fill("海边的火车站");
  await p.getByLabel("创作账号").selectOption(one.id);
  await send();
  await click("用于生成图片");
  assert((await p.getByLabel("画面描述").inputValue()).includes("海雾"));
  await p.getByLabel("生成结果去向").selectOption(shots[0].id);
  await send();
  await click("应用到「灯塔」");
  await btn("已保存").waitFor();
  assert((await project()).board[0].shots[0].asset);
  assert(
    starts()
      .slice(2)
      .every((e) => e.id === one.id),
  );
  console.log("PASS 指定账号、润色生成图片并应用到对应分镜");
  await click("项目操作");
  await click("豆包创作");
  await click("生成视频");
  await p.getByLabel("视频描述").fill("海边黄昏，镜头推向灯塔");
  await send();
  await dialog.locator(".dc-result video").waitFor();
  await dialog.locator(".dc-result video").evaluate(async (v) => {
    await v.play();
    v.pause();
  });
  await click("关闭");
  await p.reload();
  await click("豆包");
  await click("任务记录");
  await dialog
    .locator(".db-job")
    .filter({ hasText: "剧本拆镜" })
    .getByRole("button", { name: "查看创作结果" })
    .click();
  await btn("追加 2 镜").waitFor();
  assert.equal((await project()).board[0].shots.length, 2);
  assert.equal((await project()).assets.length, 2);
  assert(!requests.includes("generate") && !requests.includes("gateway"));
  await p.setViewportSize({ width: 390, height: 844 });
  await wait(250);
  await btn("展开账号").waitFor();
  await click("展开账号");
  await btn("收起账号").waitFor();
  await click("收起账号");
  await shot("mobile");
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await p.goto(url + "/?doubao=1&create=1");
  await dialog.getByText("豆包创作", { exact: true }).waitFor();
  await btn("发送给豆包").waitFor();
  await click("关闭");
  await p.setViewportSize({ width: 1440, height: 900 });
  await click("画布");
  await click("编辑灯塔");
  await click("豆包画面");
  assert.equal(await p.getByLabel("生成结果去向").inputValue(), shots[0].id);
  assert.equal(await p.getByLabel("画面描述").inputValue(), "镜头掠过水面");
  assert.deepEqual(errors, []);
  console.log(
    "PASS 视频播放、素材归档、历史回复重开、移动端、未发起 API 模型请求",
  );
} finally {
  await b?.close();
  server.kill("SIGTERM");
  await exited;
  rmSync(cwd, { recursive: true, force: true });
}
