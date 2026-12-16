import { chromium } from "playwright-core";
import {
  writeFileSync,
  readFileSync,
  mkdtempSync,
  symlinkSync,
  rmSync,
} from "node:fs";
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
  p.setDefaultTimeout(7500);
  const btn = (name) => p.getByRole("button", { name, exact: true }),
    click = (name) => btn(name).click();

  const shot = async (name) => {
    if (process.env.FF_CAPTURE)
      await p.screenshot({
        path: process.env.FF_CAPTURE + "/" + name + ".png",
      });
  };
  const cards = p.locator(".wf-shot");
  await p.goto(url + "/?view=flow&presets=1");
  await wait(600);
  await shot("initial");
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

  const save = async () => {
    await p.locator(".presets").waitFor({ state: "hidden" });
    await wait(480);
    await btn("已保存").waitFor();
  };
  const inspect = p.locator(".wf-inspect");
  const field = (name) => inspect.getByLabel(name, { exact: true });
  const pickShot = (i) => cards.nth(i).locator(".wf-nhead strong").click();
  const snap = async (name) => {
    await wait(260);
    await shot(name);
  };
  const read = async () => (await api(base)).data.board[0];
  const library = p.getByRole("dialog", { name: "预设库" });
  const tab = (name) =>
    library.getByRole("button", { name, exact: true }).click();
  await library.waitFor();
  await p.evaluate(
    async () =>
      await Promise.all(
        Array.from(document.querySelectorAll(".presets img"), (img) =>
          img.decode(),
        ),
      ),
  );
  await snap("presets");
  assert.equal(await library.locator(".pl-tile").count(), 12);
  for (const age of ["幼儿", "儿童", "少年", "青年", "中年", "老年"]) {
    await tab(age);
    assert.equal(await library.locator(".pl-tile").count(), 2);
  }
  await tab("全部");
  await tab("试听桃桃");
  await p.waitForFunction(
    () => document.querySelector(".presets audio")?.currentTime > 0,
  );
  await tab("试听林溪");
  await p.waitForFunction(
    () =>
      document
        .querySelector(".presets audio")
        ?.currentSrc.endsWith("/linxi.wav") &&
      document.querySelector(".presets audio").currentTime > 0,
  );
  await tab("豆包");
  await tab("试听林溪");
  await p.waitForFunction(
    () =>
      document
        .querySelector(".presets audio")
        ?.currentSrc.endsWith("/linxi-doubao.wav") &&
      document.querySelector(".presets audio").currentTime > 0,
  );
  await tab("本机");
  await tab("加入角色并新建示例分镜");
  await library.waitFor({ state: "hidden" });
  await save();
  const created = await read(),
    s = created.shots.at(-1),
    actor = created.cast[0];
  assert.equal(s.roleId, actor.id);
  assert.equal(created.lead, actor.id);
  assert.equal(actor.voice, "preset-linxi");
  assert.equal(s.dialogue, "窗边的位置，我一直给你留着。");
  const assetIds = (await api(base)).data.assets.map((a) => a.id);
  for (const id of [s.audio, s.asset, actor.portrait])
    assert(assetIds.includes(id));
  await snap("preset-shot");
  await click("选择背景预设");
  await tab("选择江南旧巷");
  await snap("backgrounds");
  await tab("替换镜头画面");
  await save();
  assert.notEqual((await read()).shots.at(-1).asset, s.asset);
  await click("撤销");
  await save();
  assert.equal((await read()).shots.at(-1).asset, s.asset);
  await click("预设库");
  await tab("声音");
  await tab("选择玉兰");
  await snap("voices");
  await tab("设为角色音色");
  await save();
  assert.equal((await read()).cast[0].voice, "preset-yulan");
  await click("关闭配置");
  await pickShot(6);
  await inspect.getByRole("button", { name: /预设试听/ }).click();
  assert.equal(await field("语速").inputValue(), "150");
  const wave = p.waitForResponse((r) => r.url().endsWith("/voice"));
  await click("生成配音");
  assert.equal((await wave).status(), 200);
  await wait(600);
  await save();
  assert.notEqual((await read()).shots.at(-1).audio, s.audio);
  await p.reload();
  await cards.nth(6).waitFor();
  await click("预设库");
  await tab("声音");
  await tab("豆包");
  await tab("选择周野");
  await tab("设为角色音色");
  await save();
  assert.equal((await read()).cast[0].speaker.name, "少年梓辛");
  await p.setViewportSize({ width: 390, height: 844 });
  await click("预设库");
  await snap("presets-mobile");
  assert(await library.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await tab("背景");
  assert.equal(await library.locator(".pl-tile").count(), 8);
  await tab("选择雨夜街口");
  await tab("用背景新建分镜");
  await save();
  assert.equal((await read()).shots.at(-1).title, "雨夜街口");
  await click("预设库");
  await tab("选择顾阳");
  await tab("豆包");
  await tab("加入角色并新建示例分镜");
  await save();
  const final = await read(),
    demo = final.shots.at(-1);
  assert.equal(final.cast[1].name, "顾阳");
  assert.equal(demo.dub.record.key, final.cast[1].speaker.key);
  assert.equal(demo.dub.record.asset, demo.audio);
  assert.equal(demo.dub.record.text, demo.dialogue);
  assert.equal(demo.roleId, final.cast[1].id);
  await click("预设库");
  await tab("选择七七");
  await tab("只加入角色");
  await save();
  assert.equal((await read()).cast.at(-1).name, "七七");
  assert.equal((await read()).shots.length, final.shots.length);
  assert.deepEqual(errors, []);
  console.log(
    "PASS 数字人、试听、预设配音、示例分镜、背景替换及撤销、豆包绑定、手机",
  );
} finally {
  await b?.close();
  server.kill("SIGTERM");
  await exited;
  rmSync(cwd, { recursive: true, force: true });
}
