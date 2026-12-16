// Exercise real controls at pointer speed, with the actual Web Audio graph.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import cues from "../src/sound/pointer.json" with { type: "json" };
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
});
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.setDefaultTimeout(4200);
const btn = (name) => p.getByRole("button", { name, exact: true });
const wait = (n) => p.waitForTimeout(n);
const reset = () =>
  p.evaluate(() => {
    window.fx = [];
    window.peaks = [];
  });
const count = (key) =>
  p.evaluate((k) => window.fx.filter((x) => x === k).length, key);
const check = async (key, n) => {
  await wait(65);
  assert.equal(
    await count(key),
    n,
    key + " " + JSON.stringify(await p.evaluate(() => window.fx)),
  );
};
async function sweep(els) {
  const centres = await els.evaluateAll((list) =>
    list.map((el) => {
      let r = el.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    }),
  );
  assert(centres.length > 1);
  await reset();
  for (const pt of centres) await p.mouse.move(...pt);
  await check("hover", centres.length);
  console.log("PASS 移入提示", centres.length, await els.first().innerText());
}
try {
  await p.addInitScript((cues) => {
    window.fx = [];
    window.peaks = [];
    const begin = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (t, s) {
      if (this.buffer.duration < 6)
        window.fx.push(
          Object.keys(cues).find((k) => Math.abs(s - cues[k][0]) < 0.00001),
        );
      return begin.apply(this, arguments);
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest === this.context.destination) {
        const meter = this.context.createAnalyser();
        meter.fftSize = 1024;
        connect.call(this, meter);
        const values = new Float32Array(meter.fftSize);
        setInterval(() => {
          meter.getFloatTimeDomainData(values);
          window.peaks.push(Math.max(...values));
        }, 6);
      }
      return connect.call(this, dest, ...args);
    };
  }, cues);
  await p.goto(
    "http://127.0.0.1:" + (process.env.PORT || 4831) + "/?view=canvas",
  );
  await p.locator("article").first().waitFor();
  await p.keyboard.press("Shift");
  await wait(430);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.mouse.move(5, 12);
  await sweep(p.locator(".ff-views button:enabled:visible"));
  await wait(200);
  const button = btn("对话");
  await reset();
  await button.locator("svg").hover();
  await button.locator("span").hover();
  await wait(320);
  await check("hover", 1);
  const peak = () => p.evaluate(() => Math.max(0, ...window.peaks));
  const h = await peak();
  assert(h > 0.004, "no hover output " + h);
  await reset();
  await button.click();
  await check("click", 1);
  const c = await peak();
  console.log("PASS 文字和图标只响一次，实测音频峰值", h, c);
  assert(c > h && c < 1);
  const particles = p.locator(".ff-particles").last();
  assert.equal(await particles.locator("i").count(), 12);
  assert(
    await particles.evaluate((n) =>
      [...n.children].every(
        (el) =>
          getComputedStyle(el).pointerEvents === "none" &&
          el.getAnimations().length === 1,
      ),
    ),
  );
  if (process.env.FF_CAPTURE)
    await p.screenshot({ path: process.env.FF_CAPTURE + "/particles.png" });
  await wait(650);
  assert.equal(await particles.count(), 0);
  await btn("项目操作").click();
  await sweep(p.locator(".ff-pop button:enabled:visible"));
  await btn("设置").click();
  await wait(560);
  await sweep(p.locator(".ff-samples button:enabled"));
  const motion = p.getByRole("slider", { name: "移动音量" });
  await motion.focus();
  await p.keyboard.press("Home");
  await reset();
  await btn("试听滑动").hover();
  await btn("试听点按").hover();
  await check("hover", 2);
  await reset();
  const sample = btn("试听点按");
  const r = await sample.boundingBox();
  await p.mouse.dblclick(r.x + r.width / 2, r.y + r.height / 2, { delay: 38 });
  await check("click", 2);
  await btn("关闭").click();
  await btn("编辑海岸初晨").click();
  await wait(260);
  const select = p
    .locator("dialog label")
    .filter({ hasText: "景别" })
    .locator("select");
  await select.click();
  const options = select.locator("option:enabled");
  await options.first().waitFor({ state: "visible" });
  if (process.env.FF_CAPTURE)
    await p.screenshot({ path: process.env.FF_CAPTURE + "/options.png" });
  await sweep(options);
  await reset();
  await options.nth(1).click();
  await wait(130);
  console.log("选项点击", await p.evaluate(() => window.fx));
  assert.equal(await select.inputValue(), await options.nth(1).innerText());
  assert(
    (await count("check")) + (await count("click")) + (await count("field")) >=
      1,
  );
  await select.click();
  await options.nth(1).waitFor({ state: "visible" });
  await reset();
  await options.nth(1).click();
  await check("click", 1);
  await btn("取消").click();
  await wait(380);
  await btn("工作流").click();
  await p.locator(".wf-toolbar").waitFor();
  await wait(720);
  await sweep(p.locator(".wf-toolbar button:enabled:visible"));
  assert.deepEqual(errors, []);
  console.log(
    "PASS 交互按键，快速切换，双击，菜单，下拉选项，工作流，粒子动画与清理",
  );
} catch (err) {
  console.log(await p.evaluate(() => window.fx));
  if (process.env.FF_CAPTURE)
    await p.screenshot({
      path: process.env.FF_CAPTURE + "/feedback-error.png",
    });
  throw err;
} finally {
  await b.close();
}
