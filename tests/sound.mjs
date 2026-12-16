import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import cues from "../src/sound/foley.json" with { type: "json" };
import classic from "../src/sound/cues.json" with { type: "json" };
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(8000);
  await p.addInitScript(() => {
    const native = AudioBufferSourceNode.prototype.start;
    window.played = [];
    AudioBufferSourceNode.prototype.start = function (when, start, duration) {
      const x = this.buffer
        .getChannelData(0)
        .subarray(
          Math.round(start * this.buffer.sampleRate),
          Math.round((start + duration) * this.buffer.sampleRate),
        );
      const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      native.apply(this, arguments);
      window.played.push({ start, duration, peak });
    };
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const events = () => p.evaluate(() => window.played);
  await p.goto(
    "http://127.0.0.1:" + (process.env.PORT || 4831) + "/?view=canvas",
  );
  assert.deepEqual(await events(), []);
  await click("听开场");
  await p.waitForFunction(() => window.played.length === 1);
  assert((await events())[0].start >= cues.intro[0]);
  await click("跳过开场动画");
  await click("项目操作");
  await click("设置");
  await click("试听");
  await p.waitForFunction(() => window.played.length >= 3);
  assert.equal((await events()).at(-1).start, cues.link[0]);
  assert((await events()).every((x) => x.peak > 0.01 && x.peak < 1));
  const hear = async (name, offset) => {
    const count = (await events()).length;
    await click(name);
    await p.waitForFunction(
      ([n, offset]) => window.played.slice(n).some((ev) => ev.start === offset),
      [count, offset],
    );
    const last = (await events()).at(-1);
    assert.equal(last.start, offset);
    assert(last.peak > 0.01 && last.peak < 1);
  };
  await hear("经典音色", classic.link[0]);
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage["frameflow.sound.v1"]).pack),
    "studio",
  );
  await hear("Freesound 拟音", cues.link[0]);
  for (const [name, key] of [
    ["落位", "land"],
    ["连线", "link"],
    ["新增", "add"],
    ["完成", "ready"],
  ])
    await hear("试听" + name, cues[key][0]);
  for (const width of [1280, 375]) {
    await p.setViewportSize({ width, height: 812 });
    const panel = p.locator(".ff-audio");
    assert(
      await panel.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.getBoundingClientRect().right <= innerWidth,
      ),
    );
    if (process.env.FF_CAPTURE)
      await panel.screenshot({
        path: process.env.FF_CAPTURE + "/sound-" + width + ".png",
      });
  }
  await p.setViewportSize({ width: 1280, height: 800 });
  await click("专注模式");
  await click("关闭");
  const n = (await events()).length;
  await click("项目操作");
  await click("素材");
  await click("关闭");
  await click("预览");
  await click("下一镜");
  await click("关闭");
  assert.equal((await events()).length, n);
  await click("静音交互音效");
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.reload();
  await click("自动布局");
  await p.waitForTimeout(650);
  assert.equal((await events()).length, 0);
  await click("开启交互音效");
  await p.waitForFunction(() => window.played.length);
  await click("撤销");
  await p.waitForFunction(() => window.played.length > 1);
  assert.equal((await events()).at(-1).start, cues.undo[0]);
  console.log(
    "PASS 开屏按需播放、两套音色、四项试听、移动端宽度、专注与预览、静音记忆、撤销",
  );
} finally {
  await browser.close();
}
