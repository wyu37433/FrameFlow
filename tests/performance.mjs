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
  const run = async () => {
    const req = p.waitForResponse((r) => r.url().endsWith("/stage/render"), {
      timeout: 180000,
    });
    await push("运行排练");
    const resp = await req;
    const data = await resp.json();
    assert.equal(resp.status(), 200, JSON.stringify(data).slice(0, 160));
    await dialog.locator("video").waitFor();
    await p.waitForFunction(
      () => document.querySelector("dialog.pf video")?.readyState >= 1,
    );
    return data.result;
  };
  await dialog.locator(".pf-legacy>summary").click();
  const result = await run();
  assert(result.seconds > 2);
  console.log("ComfyUI result", result.seconds);
  await dialog.locator("video").evaluate((v) => {
    v.currentTime = v.duration * 0.72;
  });
  await p.waitForFunction(() => {
    const v = document.querySelector("dialog.pf video");
    return v && !v.seeking && v.readyState >= 2;
  });
  await p.mouse.move(15, 15);
  await wait(900);
  await shot("preview");
  if (process.env.FF_CAPTURE) {
    for (const [id, ext] of [
      [result.video, "mp4"],
      [result.audio, "wav"],
    ]) {
      const resp = await p.request.get(url + base + "/assets/" + id);
      assert(resp.ok());
      writeFileSync(
        process.env.FF_CAPTURE + "/stage." + ext,
        await resp.body(),
      );
    }
  }
  await push("应用排练片");
  await push("关闭角色表演");
  await btn("已保存").waitFor();
  const saved = (await read()).shots.find((x) => x.stage);
  assert.equal(saved.audio, result.audio);
  assert.equal(saved.asset, result.video);
  assert.equal(saved.stage.lines[0].motion, "挥手");
  assert.equal(saved.stage.lines[1].mood, "惊讶");
  assert.equal(
    (
      await api(base + "/stage/render", {
        shot: saved.id,
        scene: scene.id,
        key: "0000000000000000",
      })
    ).status,
    409,
  );
  await p.reload();
  await toolbar.waitFor();
  await open();
  await dialog.locator(".pf-legacy>summary").click();
  await dialog.locator("video").waitFor();
  const exportResponse = p.waitForResponse((r) =>
    r.url().endsWith("/stage/render"),
  );
  await push("导出 ComfyUI API 工作流");
  const { graph } = await (await exportResponse).json();
  if (process.env.FF_CAPTURE)
    writeFileSync(
      process.env.FF_CAPTURE + "/dialogue-api.json",
      JSON.stringify(graph, null, 2),
    );
  assert.equal(
    Object.values(graph).filter((n) => n.class_type === "FFTake").length,
    2,
  );
  const head = dialog.locator(".pf-line .pf-handle");
  const start = await head.boundingBox();
  await p.mouse.move(start.x + 55, start.y + 14);
  await p.mouse.down();
  await p.mouse.move(start.x + 55, start.y + 41, { steps: 7 });
  await p.mouse.up();
  await wait(750);
  assert((await read()).shots.find((x) => x.stage).stage.positions.line.y > 5);
  await field("表演台词").fill("改过的台词");
  assert(await btn("应用排练片").isDisabled());
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator(".pf-stack").waitFor();
  assert(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth));
  await shot("mobile");
  await push("进入豆包视频生成");
  await p
    .locator(".db-person")
    .filter({ hasText: "表演指令" })
    .locator("summary")
    .first()
    .click();
  await p
    .getByText(/改过的台词.*挥手.*微笑/)
    .first()
    .waitFor();
  assert.deepEqual(errors, []);
  console.log("PASS performance");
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
