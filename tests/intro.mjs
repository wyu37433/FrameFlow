import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const url = "http://127.0.0.1:" + (process.env.PORT || 4831);
async function run({
  portrait = false,
  fallback = false,
  reduce = false,
} = {}) {
  const p = await browser.newPage({
    viewport: portrait
      ? { width: 390, height: 844 }
      : { width: 1280, height: 800 },
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  if (fallback)
    await p.addInitScript(() => {
      const native = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === "webgl2" ? null : native.call(this, kind, ...args);
      };
    });
  await p.goto(url + "/?view=canvas");
  const layer = p.locator(".ff-opening");
  const skip = p.getByRole("button", { name: "跳过开场动画" });
  if (!reduce) {
    await skip.waitFor();
    if (fallback) {
      const video = layer.locator("video");
      await video.waitFor();
      assert(
        (await video.getAttribute("src")).includes(
          portrait ? "portrait.mp4" : "intro.mp4",
        ),
      );
      await p.waitForFunction(
        () => document.querySelector(".ff-opening video")?.currentTime > 0.15,
      );
    } else {
      await p.waitForFunction(
        () => document.querySelector(".ff-opening canvas")?.width > 300,
      );
      assert.equal(await layer.locator("video").count(), 0);
    }
    await layer.waitFor({ state: "detached" });
  }
  await p.getByRole("button", { name: "编辑海岸初晨" }).waitFor();
  assert.equal(await layer.count(), 0);
  if (!fallback) {
    const replay = p.getByRole("button", { name: "重播开场动画" });
    await replay.click();
    await skip.click();
    await replay.click();
    await p.keyboard.press("Escape");
    await layer.waitFor({ state: "detached" });
    await p.getByRole("button", { name: "编辑海岸初晨" }).click();
    await p.getByText("编辑分镜", { exact: true }).waitFor();
  }
  assert.deepEqual(errors, []);
  await p.close();
  console.log(
    "PASS",
    portrait ? "竖屏" : "横屏",
    reduce ? "减少动态效果" : fallback ? "视频降级" : "WebGL 渲染及退出",
  );
}
try {
  await run();
  await run({ portrait: true });
  await run({ reduce: true });
  await run({ fallback: true });
  await run({ fallback: true, portrait: true });
} finally {
  await browser.close();
}
