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

  const toolbar = p.locator(".wf-toolbar");
  const entry = toolbar.getByRole("button", {
    name: "豆包账号池",
    exact: true,
  });
  await entry.waitFor();
  assert(
    await entry.evaluate(
      (el) => el.previousElementSibling.textContent.trim() === "角色设定",
    ),
  );
  assert.equal(await p.locator(".ff-head .ff-pool").count(), 0);
  await shot("entry");
  await entry.click();
  await click("打开两个登录窗口");
  await p.getByText("2 / 2 就绪", { exact: true }).waitFor();
  const film = p.locator(".db-film"),
    players = film.locator("video");
  assert.equal(await film.count(), 2);
  await film.first().getByText("暂无视频").waitFor();
  const pool = async () => (await api(base + "/doubao?scene=" + scene.id)).data;
  const accounts = (await pool()).accounts;
  const send = async (pairs) => {
    const { status } = await api(base + "/doubao/jobs", {
      scene: scene.id,
      tasks: pairs.map(([account, i]) => ({
        kind: "video",
        prompt: "预览测试 " + i,
        shot: scene.shots[i].id,
        account: accounts[account].id,
      })),
    });
    assert.equal(status, 200);
  };
  await send([
    [0, 0],
    [1, 2],
  ]);
  await film
    .first()
    .getByText(/生成中|准备生成|排队中/)
    .waitFor();
  await shot("pending");
  await players.nth(1).waitFor({ timeout: 32000 });
  const files = async () => (await api(base + "/doubao/account-videos")).data;
  const results = await files();
  assert.equal(results.length, 2);
  const rows = (await pool()).jobs;
  for (const [i, a] of accounts.entries()) {
    const file = rows.find((j) => j.account === a.id).asset.id;
    assert.equal(results.find((j) => j.account === a.id).asset, file);
    assert((await players.nth(i).getAttribute("src")).endsWith("/" + file));
    await players.nth(i).evaluate(async (v) => {
      v.muted = true;
      v.loop = true;
      await v.play();
    });
    await p.waitForFunction(
      (i) => document.querySelectorAll(".db-film video")[i]?.currentTime > 0.02,
      i,
    );
    assert.equal(
      await players.nth(i).evaluate((v) => v.videoWidth),
      i === 0 ? 320 : 360,
    );
  }
  assert(await players.first().evaluate((v) => v.paused));
  await players.nth(1).evaluate((v) => v.pause());
  await click("关闭");
  await entry.click();
  await players.nth(1).waitFor();
  const old = await players.first().getAttribute("src");
  await players.first().evaluate(async (v) => {
    v.loop = true;
    v.muted = true;
    await v.play();
  });
  await send([[0, 3]]);
  await film
    .first()
    .getByText(/生成中|准备生成|排队中/)
    .waitFor();
  assert.equal(await players.first().getAttribute("src"), old);
  await film.first().getByText("2 / 2").waitFor({ timeout: 32000 });
  assert.equal(await players.first().getAttribute("src"), old);
  assert(await players.first().evaluate((v) => !v.paused));
  await players.first().evaluate((v) => v.pause());
  await film.first().getByText("1 / 2").waitFor();
  const newest = await players.first().getAttribute("src");
  assert.notEqual(newest, old);
  assert(newest.endsWith("/" + (await files())[0].asset));
  await click(accounts[0].label + " 下一条视频");
  assert.equal(await players.first().getAttribute("src"), old);
  await wait(2200);
  assert.equal(await players.first().getAttribute("src"), old);
  await click(accounts[0].label + " 上一条视频");
  assert.equal(await players.first().getAttribute("src"), newest);
  await wait(1350);
  await shot("accounts");
  const other = (await api("/api/projects", { title: "隔离项目" })).data;
  assert.deepEqual(
    (await api("/api/projects/" + other.id + "/doubao/account-videos")).data,
    [],
  );
  console.log(
    "PASS 双账号成片与任务归属一致、可播放、互斥、刷新、历史切换、项目隔离",
  );
  await click("关闭");
  for (const width of [1280, 1024, 768, 390, 360]) {
    await p.setViewportSize({ width, height: 844 });
    await wait(300);
    assert(
      await toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "toolbar " + width,
    );
    await entry.click();
    await players.nth(1).waitFor();
    await wait(width === 390 || width === 1024 ? 1250 : 240);
    if (width === 390 || width === 1024) await shot("account-" + width);
    const overflow = await p
      .locator(".db-panel,.db-account,.db-film,.db-side,.db-profile,.db-body")
      .evaluateAll((items) =>
        items
          .filter((el) => el.scrollWidth > el.clientWidth + 2)
          .map((el) => [el.className, el.scrollWidth, el.clientWidth]),
      );
    assert.deepEqual(
      overflow,
      [],
      width + " overflow " + JSON.stringify(overflow),
    );
    await click("关闭");
  }
  const viewer = await b.newContext();
  const opts = { headers: { "X-FrameFlow": "1" } };
  const user = await (
    await viewer.request.post(url + "/api/auth/guest", { ...opts, data: {} })
  ).json();
  const invitation = (await api(base + "/invite", { permission: "viewer" }))
    .data;
  assert(
    (
      await viewer.request.post(url + "/api/join", {
        ...opts,
        data: invitation,
      })
    ).ok(),
  );
  const view = () =>
    viewer.request.get(url + base + "/doubao/account-videos", opts);
  assert.equal((await view()).status(), 403);
  const promoted = await p.request.patch(url + base + "/members/" + user.id, {
    ...opts,
    data: { permission: "editor" },
  });
  assert(promoted.ok());
  assert.deepEqual(await (await view()).json(), []);
  await viewer.close();
  console.log("PASS 项目只读成员不可访问，其他编辑成员不会看到本人的账号视频");
  assert.deepEqual(errors, []);
  console.log("PASS 角色设定相邻入口、电脑平板和手机排版");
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
