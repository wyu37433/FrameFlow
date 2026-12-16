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
  const drag = async (a, z) => {
    await p.mouse.move(a.x, a.y);
    await p.mouse.down();
    await p.mouse.move(z.x, z.y, { steps: 10 });
    await p.mouse.up();
  };
  await p.goto(url + "/?view=flow");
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
  const scene = (await api(base)).data.board[0];

  const save = () => btn("已保存").waitFor();
  const inspect = p.locator(".wf-inspect");
  const field = (name) => inspect.getByLabel(name, { exact: true });
  const edit = async (label, val) => {
    await field(label).fill(val);
    await field(label).blur();
  };
  const pickShot = (i) => cards.nth(i).locator(".wf-nhead strong").click();
  const snap = async (name) => {
    await wait(260);
    await shot(name);
  };
  const read = async () => (await api(base)).data.board[0];
  const connect = async (a, b) => {
    const pos = async (loc) => {
      const r = await loc.boundingBox();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    await drag(await pos(a), await pos(b));
    await wait(250);
  };
  await p.locator(".wf-toolbar").getByText("角色设定").click();
  await click("新建角色");
  await edit("角色名称", "阿澄");
  await edit("角色设定", "黑色短发，明黄色外套，性格果断，随身带一封信。");
  await field("选择人设图文件").setInputFiles("public/stills/2.webp");
  await inspect.locator(".wf-portrait img").waitFor();
  await click("新建角色");
  await edit("角色名称", "小叶");
  await field("人设图").selectOption("demo5");
  await click("设为主角");
  await save();
  assert.equal((await read()).cast[1].id, (await read()).lead);
  await inspect
    .locator(".wf-rolelist button")
    .filter({ hasText: "阿澄" })
    .click();
  await click("设为主角");
  await save();
  const r = (await read()).cast[0];
  assert.equal((await read()).lead, r.id);
  assert.equal(
    await p.evaluate(
      async (path) =>
        (
          await fetch(path, {
            method: "DELETE",
            headers: { "X-FrameFlow": "1" },
          })
        ).status,
      base + "/assets/" + r.portrait,
    ),
    409,
  );
  await snap("cast");
  await click("关闭配置");
  const origin = await cards.first().boundingBox();
  await drag(
    { x: origin.x + 120, y: origin.y + 22 },
    { x: origin.x + 143, y: origin.y + 59 },
  );
  await save();
  assert((await read()).shots[0].flow.y > 164);
  await p.reload();
  await cards.nth(5).waitFor();
  assert((await cards.first().boundingBox()).y > origin.y + 22);
  await connect(
    p.locator(".wf-role").filter({ hasText: "阿澄" }).locator(".wf-actor"),
    cards.nth(1).locator(".wf-cast"),
  );
  await save();
  assert.equal((await read()).shots[1].roleId, r.id);
  await click("关闭配置");
  console.log("PASS 人设图上传、切换主角、删除保护、移动持久化、角色接线");
  await pickShot(0);
  await click("配置配音");
  await field("配音台词").fill("海上的雾散了，远处就是家乡。");
  const wave = p.waitForResponse((r) => r.url().endsWith("/voice"));
  await click("生成配音");
  const res = await wave;
  assert.equal(res.status(), 200);
  const audio = await res.json();
  const bytes = await (
    await p.request.get(url + base + "/assets/" + audio.id)
  ).body();
  assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
  if (process.env.FF_CAPTURE)
    writeFileSync(process.env.FF_CAPTURE + "/sample.wav", bytes);
  assert(audio.mime.startsWith("audio") && audio.size > 20000);
  await inspect.locator("audio").waitFor();
  await save();
  assert.equal((await read()).shots[0].audio, audio.id);
  await wait(2100);
  await snap("voice");
  await field("选择配音文件").setInputFiles({
    name: "旁白.wav",
    mimeType: "audio/wav",
    buffer: bytes,
  });
  await field("配音")
    .locator("option")
    .filter({ hasText: "旁白.wav" })
    .waitFor({ state: "attached" });
  assert.notEqual(await field("配音").inputValue(), audio.id);
  await field("配音").selectOption(audio.id);
  await save();
  await click("返回视频配置");
  await field("选择镜头画面文件").setInputFiles("tests/clip.mp4");
  await cards.first().locator("video").waitFor();
  await save();
  await click("关闭配置");
  const vid = cards.first().locator("video");
  const dub = cards.first().locator("audio");
  await vid.evaluate((v) => v.play());
  await wait(240);
  assert.equal(await dub.evaluate((a) => a.paused), false);
  await vid.evaluate((v) => {
    v.pause();
    v.currentTime = 0.52;
  });
  await wait(160);
  assert(
    await dub.evaluate((a) => a.paused && Math.abs(a.currentTime - 0.52) < 0.2),
  );
  assert.equal(await vid.evaluate((v) => v.volume), 0);
  await vid.evaluate((v) => (v.currentTime = 0));
  await snap("flow");
  console.log("PASS 视频下方预览、真实中文配音 WAV、播放暂停与拖动同步");

  await connect(
    p.locator(".wf-voice .wf-audio").first(),
    cards.nth(1).locator(".wf-dub"),
  );
  await save();
  assert.equal((await read()).shots[1].audio, audio.id);
  await click("关闭配置");
  await click("撤销");
  await save();
  assert.notEqual((await read()).shots[1].audio, audio.id);
  await pickShot(1);
  await click("豆包生成视频");
  await p.locator(".db-checked").first().waitFor();
  await click("打开两个登录窗口");
  await p.getByText("2 / 2 就绪", { exact: true }).waitFor();
  const mode = p.getByLabel("参考图来源");
  await mode.selectOption("role");
  const consent = p.getByLabel(/同时上传所选角色人设图/);
  assert.equal(await consent.isChecked(), false);
  await consent.check();
  await mode.selectOption("shot");
  assert.equal(await p.getByLabel(/同时上传所选分镜图片/).isChecked(), false);
  await mode.selectOption("role");
  await consent.check();
  const mismatch = await api(base + "/doubao/jobs", {
    scene: scene.id,
    tasks: [
      {
        shot: scene.shots[1].id,
        prompt: "人设图不符",
        kind: "video",
        reference: "demo5",
        portrait: r.id,
      },
    ],
  });
  assert.equal(mismatch.status, 422);
  const sending = p.waitForRequest(
    (q) => q.method() === "POST" && q.url().endsWith("/doubao/jobs"),
  );
  await click("生成 1 段视频");
  const [task] = (await sending).postDataJSON().tasks;
  assert.equal(task.reference, r.portrait);
  assert.equal(task.portrait, r.id);
  assert(task.prompt.includes(r.bio));
  await p.locator(".db-done").first().waitFor({ timeout: 30000 });
  const event = readFileSync(cwd + "/events.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l))
    .find((e) => e.phase === "start");
  assert(event.attached === 1 && event.video && event.text.includes(r.bio));
  await click("关闭");
  await cards.nth(1).locator("video").waitFor();
  await click("应用豆包视频");
  await save();
  assert.notEqual((await read()).shots[1].asset, scene.shots[1].asset);
  await click("关闭配置");
  await p.reload();
  await cards.nth(1).locator("video").waitFor();
  assert.equal(await cards.locator("video[controls]").count(), 2);
  await cards
    .nth(1)
    .locator("video")
    .evaluate(async (v) => {
      await v.play();
      v.pause();
    });
  console.log(
    "PASS 配音连线与撤销、模拟豆包人设图授权与错图拒绝、视频回收、双视频节点重载",
  );
  await snap("dual");
  await click("试运行");
  await inspect.locator("video").waitFor();
  await wait(240);
  assert(await inspect.locator("audio").evaluate((a) => !a.paused));
  await click("暂停试运行");
  await btn("继续试运行").waitFor();
  assert(await inspect.locator("audio").evaluate((a) => a.paused));
  await click("继续试运行");
  await wait(1030);
  assert(
    await inspect
      .locator("audio")
      .evaluate((a) => !a.paused && a.currentTime > 1),
  );
  await click("下个节点");
  await inspect.locator("h3").filter({ hasText: "海风的信" }).waitFor();
  await click("结束试运行");
  await pickShot(0);
  await click("单镜试运行");
  await inspect.getByText("试运行完成").waitFor({ timeout: 7500 });
  await click("结束试运行");
  await click("工作流自动布局");
  await wait(500);
  await connect(
    cards.first().locator(".wf-port.wf-out"),
    cards.nth(2).locator(".wf-in"),
  );
  await save();
  assert.equal((await read()).shots[1].title, "一封来信");
  await click("撤销");
  await save();
  assert.equal((await read()).shots[1].title, "海风的信");
  await click("添加节点");
  await click("视频分镜");
  await save();
  assert.equal((await read()).shots.length, 7);
  await click("关闭配置");
  await click("画布");
  await p.locator("article").first().locator("video[controls]").waitFor();
  await click("工作流");
  await cards.nth(6).waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.reload();
  await cards.first().waitFor();
  await wait(350);
  await p.locator(".wf-toolbar").getByText("角色设定").click();
  await snap("mobile");
  assert(await inspect.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  assert.equal(errors.length, 0);
  console.log("PASS 试运行、切镜、连线重排、撤销、追加节点、画布与移动端");
} finally {
  await b?.close();
  server.kill("SIGTERM");
  await exited;
  rmSync(cwd, { recursive: true, force: true });
}
