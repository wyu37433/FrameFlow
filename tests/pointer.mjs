import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import cues from "../src/sound/foley.json" with { type: "json" };
import pointer from "../src/sound/pointer.json" with { type: "json" };
const browser = await chromium.launch({ channel: "chrome", headless: true });
const p = await browser.newPage({
  reducedMotion: "reduce",
  viewport: { width: 1440, height: 900 },
});
const errors = [];
p.on("pageerror", (error) => errors.push(error.message));
p.setDefaultTimeout(6500);
try {
  await p.addInitScript(
    ({ cues, pointer }) => {
      const start = AudioBufferSourceNode.prototype.start;
      window.events = [];
      AudioBufferSourceNode.prototype.start = function (
        when,
        offset,
        duration,
      ) {
        const bank = this.buffer.duration < 6 ? pointer : cues;
        const name = Object.keys(bank).find(
          (k) => Math.abs(offset - bank[k][0]) < 0.00001,
        );
        const item = { name, loop: this.loop, ended: false };
        this.addEventListener("ended", () => (item.ended = true));
        window.events.push(item);
        return start.apply(this, arguments);
      };
    },
    { cues, pointer },
  );
  const names = () => p.evaluate(() => window.events.map((x) => x.name));
  const reset = () => p.evaluate(() => (window.events = []));
  const wait = (ms) => p.waitForTimeout(ms);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const heard = async (name) => {
    await p.waitForFunction(
      (n) => window.events.some((x) => x.name === n),
      name,
      { timeout: 2300 },
    );
  };
  const url = "http://127.0.0.1:" + (process.env.PORT || 4831);
  await p.goto(url + "/?view=canvas");
  const first = p.locator("article").first();
  await first.waitFor();
  await wait(500);
  const pos = await first.boundingBox(),
    x = pos.x + 49,
    y = pos.y + 53;
  const mouse = p.mouse;
  await mouse.move(x, y);
  assert((await names()).every((name) => name === "hover"));
  await mouse.click(x, y);
  await heard("touch");
  assert(!(await names()).includes("click"));
  await wait(130);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await reset();
  await mouse.move(x + 95, y + 45, { steps: 14 });
  await heard("glide");
  assert(await p.locator(".ff-afterglow").count());
  await wait(210);
  const loops = await p.evaluate(() => window.events.filter((e) => e.loop));
  assert.equal(loops.length, 1);
  assert(loops[0].ended);
  await reset();
  await mouse.down();
  await mouse.move(x + 145, y + 75, { steps: 12 });
  await mouse.up();
  await heard("land");
  const drag = (await names()).filter((n) => n !== "hover");
  assert.deepEqual(drag, ["lift", "drag", "land"]);
  await wait(180);
  await reset();
  await mouse.wheel(0, -120);
  await heard("zoomIn");
  await wait(160);
  await mouse.wheel(0, 120);
  await heard("zoomOut");
  await wait(180);
  await mouse.wheel(21, 10);
  await heard("pan");
  await reset();
  const menu = p.getByRole("button", { name: "项目操作", exact: true });
  await menu.hover();
  await p.locator("button[data-ff-pull]").first().waitFor();
  await click("项目操作");
  await heard("hover");
  assert.equal(
    await p.locator(".ff-particles").last().locator("i").count(),
    12,
  );
  assert.equal(await p.locator(".ff-click-ring").count(), 0);
  await click("设置");
  await wait(750);
  await reset();
  await p.getByRole("heading", { name: "账号与设置" }).click();
  await heard("click");
  await reset();
  for (const [label, name] of [
    ["点按", "click"],
    ["滑动", "glide"],
    ["拖动", "drag"],
    ["缩放", "zoomIn"],
  ]) {
    await click("试听" + label);
    await heard(name);
  }
  const slider = p.getByRole("slider", { name: "移动音量" });
  await slider.focus();
  await p.keyboard.press("Home");
  await wait(200);
  await reset();
  await mouse.move(60, 220, { steps: 20 });
  await mouse.wheel(0, 100);
  await wait(250);
  assert((await names()).every((n) => n === "hover"));
  await slider.focus();
  await p.keyboard.press("End");
  await wait(650);
  await reset();
  await mouse.wheel(0, 90);
  await heard("scroll");
  await click("关闭");
  await wait(420);
  await reset();
  await click("编辑海岸初晨");
  await p.getByLabel("镜头名称").click();
  await heard("field");
  await p.keyboard.type("test", { delay: 52 });
  await heard("key");
  await click("取消");
  await wait(400);
  await reset();
  await click("预览");
  await p.locator(".player").waitFor();
  // The pointer entered the preview button before playback began.
  assert(
    (await names()).every(
      (n) => n === "hover" || n === "glide" || n === "click",
    ),
  );
  await reset();
  await mouse.move(332, 426, { steps: 13 });
  await click("下一镜");
  await wait(200);
  assert.deepEqual(await names(), []);
  await click("关闭");
  await wait(350);
  await reset();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await mouse.move(625, 452, { steps: 10 });
  await heard("glide");
  assert.equal(await p.locator(".ff-pointer-light").count(), 0);
  await wait(180);
  await click("静音交互音效");
  await reset();
  await mouse.move(942, 340, { steps: 15 });
  await mouse.click(942, 340);
  await mouse.wheel(0, 120);
  await wait(250);
  assert.deepEqual(await names(), []);
  assert.deepEqual(errors, []);
  console.log(
    "PASS 滑动循环及停声、拖放去重、悬停、平移、双向缩放、滚动、输入、预览静音、移动音量、光效、减少动态效果",
  );
} catch (e) {
  console.log(await p.evaluate(() => window.events.slice(-10)));
  if (process.env.FF_CAPTURE)
    await p.screenshot({ path: process.env.FF_CAPTURE + "/pointer-error.png" });
  throw e;
} finally {
  await browser.close();
}
