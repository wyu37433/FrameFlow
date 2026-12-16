import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { writeFileSync, mkdtempSync, symlinkSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
const cwd = mkdtempSync(tmpdir() + "/ff-test-");
for (const f of ["dist", "server", "public"])
  symlinkSync(resolve(f), cwd + "/" + f);
mkdirSync(cwd + "/.runtime");
symlinkSync(resolve(".runtime/lips"), cwd + "/.runtime/lips");
symlinkSync(resolve("scripts"), cwd + "/scripts");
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
        FF_TEST_DIALOGUE: resolve("tests/portrait.mp4"),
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
  p.setDefaultTimeout(9000);
  const btn = (name) => p.getByRole("button", { name, exact: true }),
    click = (name) => btn(name).click();

  const shot = async (name) => {
    if (process.env.FF_CAPTURE)
      await p.screenshot({
        path: process.env.FF_CAPTURE + "/" + name + ".png",
      });
  };
  await p.goto(url + "/?view=flow");
  await p.locator(".wf-toolbar").waitFor();
  await wait(300);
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
  const account = await api(base + "/doubao/accounts", { label: "模拟账号" });
  assert.equal(
    (await api(base + "/doubao/accounts/" + account.data.id + "/open", {}))
      .status,
    200,
  );
  const toolbar = p.locator(".wf-toolbar");
  const read = async () => (await api(base)).data.board[0];
  p.on("response", async (r) => {
    if (r.status() >= 400 && r.url().includes("/api/"))
      console.log(
        r.url().split("/").pop(),
        r.status(),
        (await r.text().catch(() => "")).slice(0, 130),
      );
  });
  assert.equal((await api(base + "/stage/status")).status, 200);
  for (const person of ["林溪", "顾阳"]) {
    await toolbar.getByText("预设库").click();
    await click("选择" + person);
    await click("本机");
    await click("只加入角色");
    await btn("已保存").waitFor();
  }
  const open = () => toolbar.getByText("角色表演").click();
  await open();
  const dialog = p.locator("dialog.pf");
  const field = (name) => dialog.getByLabel(name, { exact: true });
  const push = (name) =>
    dialog.getByRole("button", { name, exact: true }).click();
  const edit = async (role, text, move, face) => {
    await field("表演角色").selectOption({ label: role });
    await field("表演台词").fill(text);
    await push(move);
    await push(face);
  };
  await edit("林溪", "你看，最后一班船回来了。", "挥手", "微笑");
  await field("动作细节").fill("踮起脚，朝海面挥手");
  await push("添加一句");
  await edit("顾阳", "太好了，我们一起回家吧！", "向前一步", "惊讶");
  await field("神态细节").fill("眉梢扬起，望向码头");
  await push("人物动作连接");
  assert.equal(await dialog.locator(".react-flow__edge").count(), 4);
  const drag = async (a, b) => {
    const from = await a.boundingBox(),
      to = await b.boundingBox();
    await p.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await p.mouse.down();
    await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
      steps: 16,
    });
    await p.mouse.up();
  };
  await drag(
    dialog.locator(".pf-move .source"),
    dialog.locator(".pf-output [data-handleid=move]"),
  );
  assert.equal(await dialog.locator(".react-flow__edge").count(), 5);
  await push("上移");
  await push("下移");
  await wait(400);
  await shot("nodes");
  const prep = p.waitForResponse(
    (r) =>
      r.url().endsWith("/stage/portrait") && r.request().method() === "POST",
  );
  await push("准备对白与角色图");
  const res = await prep;
  const data = await res.json();
  assert.equal(res.status(), 200, JSON.stringify(data).slice(0, 90));
  assert.deepEqual(
    data.plan.people.map((r) => r.name),
    ["林溪", "顾阳"],
  );
  assert.match(data.prompt, /挥手.*微笑/);
  assert.match(data.prompt, /向前一步.*惊讶/);
  const confirmButton = dialog.getByRole("button", { name: /确认生成/ });
  await confirmButton.waitFor();
  await wait(250);
  await shot("ready");
  const request = {
    scene: scene.id,
    tasks: [
      {
        shot: scene.shots[1].id,
        kind: "video",
        prompt: "已更换",
        pack: data.id,
      },
    ],
  };
  assert.equal((await api(base + "/doubao/jobs", request)).status, 409);
  p.on("dialog", (d) => d.accept());
  const submitted = p.waitForResponse((r) => r.url().endsWith("/doubao/jobs"));
  await confirmButton.click({ timeout: 16000 });
  const sent = await submitted;
  assert.equal(sent.status(), 200, await sent.text());
  await dialog.getByText(/手动完成图片验证/).waitFor({ timeout: 30000 });
  await push("查看豆包窗口");
  await dialog.getByText(/校正口型，请预览核对/).waitFor({ timeout: 260000 });
  await wait(1300);
  await shot("finished");
  const status = await api(
    base + "/stage/portrait?scene=" + scene.id + "&shot=" + scene.shots[1].id,
  );
  assert.equal(status.data.job.status, "done");
  const raw = status.data.job.raw_video;
  assert.ok(raw && raw !== status.data.job.asset);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator(".pf-stack").waitFor();
  const panel = dialog.locator(".pf-real");
  await panel.scrollIntoViewIfNeeded();
  await shot("mobile");
  assert(await panel.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await field("表演台词").fill("新台词");
  assert(await btn("应用角色成片").isDisabled());
  await field("表演台词").fill("太好了，我们一起回家吧！");
  await push("应用角色成片");
  await push("关闭角色表演");
  await btn("已保存").waitFor();
  const take = (await read()).shots.find((s) => s.stage?.live);
  assert.equal(take.stage.live.video, take.asset);
  assert.equal(take.audio, data.audio.id);
  await p.setViewportSize({ width: 1540, height: 960 });
  await p.reload();
  await toolbar.waitFor();
  await open();
  await dialog.locator(".pf-real video").waitFor();
  await push("准备对白与角色图");
  await dialog.getByText("已有视频，仅校正口型").click();
  await field("原始视频").selectOption(raw);
  const second = p.waitForResponse(
    (r) => r.url().endsWith("/stage/portrait/align"),
    { timeout: 240000 },
  );
  await push("本机校正口型");
  const aligned = await second;
  assert.equal(aligned.status(), 200, await aligned.text());
  assert.notEqual((await aligned.json()).id, take.asset);
  const log = readFileSync(cwd + "/events.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .filter((e) => e.phase === "start");
  assert.equal(log.length, 1);
  assert.equal(log[0].attached, 2);
  assert.equal(log[0].text, data.prompt);
  assert.deepEqual(errors, []);
  console.log(
    "PASS 真实口型模型、模拟豆包两张照片、提示词、素材回填及任务隔离",
  );
} catch (e) {
  const page = b?.contexts()[0]?.pages()[0];
  if (page && process.env.FF_CAPTURE)
    await page
      .screenshot({ path: process.env.FF_CAPTURE + "/error.png" })
      .catch(() => {});
  throw e;
} finally {
  await b?.close();
  server.kill("SIGTERM");
  await exited;
  rmSync(cwd, { recursive: true, force: true });
}
