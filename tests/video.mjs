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
  const cards = p.locator("article");
  const drag = async (a, z) => {
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(z.x, z.y, { steps: 10 });
    await p.mouse.up();
  };
  await p.goto(url + "/?view=canvas");
  await cards.nth(5).waitFor();
  await wait(350);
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

  const last = cards.nth(5);
  await last.click({ button: "right" });
  await click("添加视频节点");
  const node = p.locator(".ff-generator");
  const head = node.locator(".ff-generator-head");
  const rect = await head.boundingBox();
  await drag(
    { x: rect.x + 60, y: rect.y + 18 },
    { x: rect.x + 70, y: rect.y + 48 },
  );
  assert(Math.abs((await head.boundingBox()).y - rect.y - 30) < 2);
  const prompt = p.getByLabel("视频动作提示词");
  const line = "黄昏，镜头缓慢推进，灯塔依次亮起，海浪掠过礁石。";
  await prompt.fill(line);
  await p.getByLabel("视频画幅").selectOption("9:16");
  await btn("已保存").waitFor();
  await shot("node");
  await p.reload();
  await node.waitFor();
  assert.equal(await prompt.inputValue(), line);
  assert.equal(await p.getByLabel("视频画幅").inputValue(), "9:16");
  await head.dblclick();
  await click("分配账号并预览提示词");
  await p.locator(".db-checked").first().waitFor();
  assert.equal(await p.locator(".db-checked").count(), 1);
  assert.equal(await p.getByLabel("灯塔的黄昏提示词").inputValue(), line);
  const confirm = p.getByLabel(/同时上传所选分镜图片/);
  assert.equal(await confirm.isChecked(), false);
  await click("打开两个登录窗口");
  await p.getByText("2 / 2 就绪", { exact: true }).waitFor();
  await confirm.check();
  await p.getByLabel("选择海风的信").check();
  assert.equal(await confirm.isChecked(), false);
  await confirm.check();
  await shot("jobs");
  await click("生成 2 段视频");
  await p.locator(".db-sent").first().waitFor();
  const post = (tasks) =>
    api(base + "/doubao/jobs", { scene: scene.id, tasks });
  assert.equal(
    (await post([{ shot: scene.shots[5].id, prompt: "重复" }])).status,
    409,
  );
  assert.equal(
    (
      await post([
        {
          shot: scene.shots[0].id,
          prompt: "错图",
          kind: "video",
          reference: "demo3",
        },
      ])
    ).status,
    422,
  );
  await p.locator(".db-done").nth(1).waitFor({ timeout: 30000 });
  const events = readFileSync(cwd + "/events.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((x) => JSON.parse(x))
    .filter((x) => x.phase === "start");
  assert.equal(events.length, 2);
  assert.notEqual(events[0].id, events[1].id);
  assert(
    events.every((e) => e.video && e.attached === 1 && e.text.includes("9:16")),
  );
  assert(events.some((e) => e.text.includes(line)));
  await click("关闭");
  const clip = node.locator("video[controls]");
  await clip.waitFor();
  await clip.evaluate(async (v) => {
    await v.play();
    v.pause();
  });
  assert.equal(await clip.evaluate((v) => v.videoWidth), 320);
  assert.equal(await prompt.inputValue(), line);
  assert((await prompt.boundingBox()).y < (await clip.boundingBox()).y);
  await click("应用视频");
  await last.locator("video").waitFor();
  await click("撤销");
  await last.locator("img").waitFor();
  console.log(
    "PASS 视频节点拖动、重载、提示词、画幅、授权重置、两模拟账号均分、冲突拒绝、视频播放与应用撤销",
  );
  await click("移除视频节点");
  await p.keyboard.press("0");
  await wait(200);
  const port = await last.locator(".out").boundingBox();
  const surface = await p.locator(".surface").boundingBox();
  await drag(
    { x: port.x + port.width / 2, y: port.y + port.height / 2 },
    { x: surface.x + surface.width - 8, y: port.y - 30 },
  );
  await node.waitFor();
  await p.keyboard.press("0");
  await wait(180);
  const source = await cards.nth(2).locator(".out").boundingBox();
  const inlet = await node.locator(".ff-inlet").boundingBox();
  await drag(
    { x: source.x + source.width / 2, y: source.y + source.height / 2 },
    { x: inlet.x + inlet.width / 2, y: inlet.y + inlet.height / 2 },
  );
  assert.equal(await node.getAttribute("data-generator"), scene.shots[2].id);
  await click("撤销");
  assert.equal(await node.getAttribute("data-generator"), scene.shots[5].id);
  await click("导航栏");
  const layers = p.locator(".ff-tree .ff-indent");
  await layers.nth(0).click();
  await layers.nth(2).click({ modifiers: ["Shift"] });
  assert.equal(await p.locator("article[data-marked]").count(), 3);
  await click("关闭导航栏");
  await click("批量生成视频");
  await p.locator(".db-checked").first().waitFor();
  assert.equal(await p.locator(".db-checked").count(), 3);
  await click("关闭");
  await p.keyboard.press("Escape");
  await click("导航栏");
  await layers.nth(0).dblclick();
  await p.getByLabel("重命名分镜").fill("静谧清晨");
  await p.keyboard.press("Enter");
  await layers.nth(0).dragTo(layers.nth(2));
  assert.equal(await layers.nth(2).innerText(), "静谧清晨");
  await click("关闭导航栏");
  await p.keyboard.press("0");
  await wait(180);
  await p.keyboard.press("Control+a");
  const first = await cards.first().boundingBox();
  await p.keyboard.down("Alt");
  await drag(
    { x: first.x - 10, y: first.y - 8 },
    { x: first.x + first.width / 2, y: first.y + first.height / 2 },
  );
  await p.keyboard.up("Alt");
  assert.equal(await p.locator("article[data-marked]").count(), 5);
  await cards.nth(1).click({ button: "right" });
  await click("水平等距排列");
  assert.equal(
    await p
      .locator("article[data-marked]")
      .evaluateAll((nodes) => new Set(nodes.map((n) => n.style.top)).size),
    1,
  );
  await click("撤销");
  await p.keyboard.press("Escape");
  await p.keyboard.press("?");
  await p.getByText("画布操作", { exact: true }).waitFor();
  await click("关闭");
  await p.setViewportSize({ width: 390, height: 844 });
  await wait(320);
  await cards.first().click();
  await click("视频节点");
  await shot("mobile-node");
  await node
    .filter({ hasText: "海风的信" })
    .getByRole("button", { name: "再次生成" })
    .click();
  await p.locator(".db-checked").first().waitFor();
  await shot("mobile");
  assert(
    await p
      .locator("dialog.db-panel")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  assert.equal(errors.length, 0);
  console.log(
    "PASS 节点重新接线与撤销，Alt 减选、等距排列、帮助快捷键及手机布局",
  );
  console.log("PASS 拉线创建、图层连续选取、批量调度预览、双击改名与拖动换序");
} finally {
  await b?.close();
  server.kill("SIGTERM");
  await exited;
  rmSync(cwd, { recursive: true, force: true });
}
