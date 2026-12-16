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
    console.log(e.stack?.slice(0, 600));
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
  await inspect.getByText("账号池", { exact: true }).click();
  await click("打开两个登录窗口");
  await p.getByText("2 / 2 就绪", { exact: true }).waitFor();
  await click("关闭");
  await click("同步音色");
  const choose = field("豆包音色");
  await choose
    .locator("option")
    .nth(3)
    .waitFor({ state: "attached", timeout: 18000 });
  const keys = await choose
    .locator("option")
    .evaluateAll((nodes) => nodes.map((e) => e.value));
  assert.notEqual(keys[1], keys[3]);
  await choose.selectOption(keys[1]);
  await save();
  await inspect
    .locator(".wf-rolelist button")
    .filter({ hasText: "小叶" })
    .click();
  await choose.selectOption(keys[2]);
  await save();
  await snap("voice-cast");
  const [a, b2] = (await read()).cast;
  assert.equal(a.speaker.name, "温柔桃子");
  assert.equal(b2.speaker.name, "磁性俊宇（升级版）");
  await click("关闭配置");
  await pickShot(1);
  await click("配置配音");
  await snap("voice-panel");
  assert.equal(errors.length, 0);
  const events = () =>
    readFileSync(cwd + "/events.jsonl", "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
  const post = (tasks) =>
    api(base + "/doubao/jobs", { scene: scene.id, tasks });
  function task(i, r = a) {
    return {
      shot: scene.shots[i].id,
      kind: "voice",
      prompt: scene.shots[i].dialogue,
      speaker: r.speaker,
      previous: "",
      roleId: r.id,
    };
  }
  assert.equal((await post([{ ...task(1), speaker: b2.speaker }])).status, 409);
  p.on("dialog", (dialog) => dialog.accept());
  const sent = p.waitForRequest(
    (q) => q.method() === "POST" && q.url().endsWith("/doubao/jobs"),
  );
  await click("本场同角色配音 · 2 镜");
  const reply = await (await sent).response();
  assert.equal(reply.status(), 200);
  assert.equal(new Set((await reply.json()).assigned).size, 2);
  assert.equal((await post([task(1)])).status, 409);
  const complete = async (i) => {
    for (let n = 0; n < 70; n++) {
      const r = (await read()).shots[i];
      if (r.audio) return r;
      await wait(500);
    }
    const state = (await api(base + "/doubao/voices?scene=" + scene.id)).data;
    throw Error(JSON.stringify(state.jobs.map((j) => [j.status, j.detail])));
  };
  const [s1, s2] = await Promise.all([complete(1), complete(4)]);
  assert.equal(s1.dub.record.key, a.speaker.key);
  assert.equal(s2.dub.record.key, a.speaker.key);
  assert.notEqual(s1.audio, s2.audio);
  const log = events().filter((e) => e.phase === "read");
  assert.equal(log.length, 2);
  assert(log.every((e) => e.voice === a.speaker.name));
  assert.equal(new Set(log.map((e) => e.id)).size, 2);
  const wav = await (
    await p.request.get(url + base + "/assets/" + s1.audio)
  ).body();
  assert(wav.length > 20000 && wav.toString("ascii", 0, 4) === "RIFF");
  console.log(
    "PASS 同角色两镜均分两个账号、同音色、逐字朗读、WAV 回填、拒绝错音色与重复任务",
  );
  await click("关闭配置");
  await pickShot(0);
  await inspect.getByLabel("出镜角色").selectOption(b2.id);
  await click("配置配音");
  await field("配音台词").fill("这是小叶的声音。");
  await save();
  await click("豆包生成配音");
  const s3 = await complete(0);
  assert.equal(s3.dub.record.key, b2.speaker.key);
  assert.equal(
    events()
      .filter((e) => e.phase === "read")
      .at(-1).voice,
    b2.speaker.name,
  );
  await snap("voice-done");
  await click("同步音色");
  await inspect
    .getByText(/个音色/)
    .first()
    .waitFor({ timeout: 14000 });
  const status = (await api(base + "/doubao/voices?scene=" + scene.id)).data;
  assert(
    status.accounts.every(
      (c) => c.voices.find((v) => v.selected)?.name === a.speaker.name,
    ),
  );
  await p.reload();
  await cards.first().waitFor();
  await pickShot(0);
  await inspect
    .getByText(/豆包 · 磁性俊宇/)
    .first()
    .click();
  await inspect.locator("audio").first().waitFor();
  assert.equal(await field("配音").inputValue(), s3.audio);
  console.log("PASS 第二角色自动切换声音、恢复原值、重载持久化");
  await field("配音台词").fill("模拟错词");
  await save();
  await click("豆包生成配音");
  await inspect.getByText(/回复与台词不一致/).waitFor({ timeout: 22000 });
  assert.equal((await read()).shots[0].audio, s3.audio);
  await click("账号池与任务记录");
  await p.locator(".db-panel .db-job audio").first().waitFor();
  assert.equal(await p.locator(".db-panel .db-job audio").count(), 3);
  assert.equal(errors.length, 0);
  console.log("PASS 逐字核对失败留待复核，旧音频保留，任务记录试听");
  await click("关闭");
  await p.locator(".wf-toolbar").getByText("角色表演").click();
  const performance = p.locator("dialog.pf");
  await performance.getByLabel("表演角色", { exact: true }).selectOption(b2.id);
  await performance.getByLabel("表演台词").fill("排练专用台词");
  await click("提交豆包朗读");
  await performance.getByText(/该镜头正在排队/).waitFor();
  await click("关闭角色表演");
  await p.locator(".wf-shot").nth(1).locator(".wf-perform").click();
  await performance.getByLabel("表演角色", { exact: true }).selectOption(b2.id);
  await performance.getByLabel("表演台词").fill("排练专用台词");
  const posted = p.waitForResponse(
    (r) => r.url().endsWith("/doubao/jobs") && r.request().method() === "POST",
  );
  await click("提交豆包朗读");
  const accepted = await posted;
  assert.equal(accepted.status(), 200, await accepted.text());
  await btn("采用").waitFor({ timeout: 45000 });
  await click("采用");
  await wait(800);
  const take = (await read()).shots[1];
  assert.equal(take.audio, s1.audio);
  assert.equal(take.stage.lines[0].recordedWith, b2.speaker.key);
  assert(take.stage.lines[0].audio && take.stage.lines[0].audio !== s1.audio);
  await performance.getByLabel("表演台词").fill("更换台词");
  await wait(800);
  assert.equal((await read()).shots[1].stage.lines[0].audio, "");
  assert.deepEqual(errors, []);
  console.log("PASS 模拟豆包分句生成、试听采用、隔离原镜音频、改词撤回旧录音");
} catch (err) {
  if (process.env.FF_CAPTURE)
    await b
      ?.contexts()[0]
      ?.pages()[0]
      ?.screenshot({ path: process.env.FF_CAPTURE + "/speech-error.png" })
      .catch(() => {});
  throw err;
} finally {
  await b?.close();
  server.kill("SIGTERM");
  await exited;
  rmSync(cwd, { recursive: true, force: true });
}
