import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({
  reducedMotion: "reduce",
  viewport: { width: 1586, height: 992 },
});
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", (e) => {
  console.error(e);
  errors.push(e);
});
const button = (name) => page.getByRole("button", { name, exact: true });
const click = (name) => button(name).click();
const cards = page.locator("article");
const saved = () => button("已保存").waitFor();
async function drag(from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}
try {
  await page.goto(
    "http://127.0.0.1:" + (process.env.PORT || 4831) + "/?view=canvas",
  );
  await cards.nth(5).waitFor();
  await page.waitForFunction(() =>
    [...document.images].every((i) => i.complete && i.naturalWidth > 0),
  );
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(
    () => document.querySelector("article").getBoundingClientRect().width < 370,
  );
  if (process.env.MOBILE) await page.screenshot({ path: process.env.MOBILE });
  await page.setViewportSize({ width: 1366, height: 768 });
  // A mobile card can also be above y=170 while the desktop fit is pending.
  await page.waitForFunction(() => {
    const card = document.querySelector("article");
    const { x, y } = card.getBoundingClientRect();
    return x > 120 && card.contains(document.elementFromPoint(x + 50, y + 50));
  });
  // Both the responsive drawers and the canvas ResizeObserver settle after the viewport event.
  await page.waitForFunction(() => {
    const frame = document.querySelector("article").getBoundingClientRect();
    const signature = [frame.x, frame.y, frame.width, frame.height].join(",");
    const state = window.lastFrame;
    window.lastFrame = {
      signature,
      count: state?.signature === signature ? state.count + 1 : 0,
    };
    return (
      window.lastFrame.count >= 3 &&
      frame.width < 265 &&
      document.querySelector(".ff-projects")
    );
  });
  const start = await cards.first().boundingBox();
  await drag(
    { x: start.x + 50, y: start.y + 50 },
    { x: start.x + 95, y: start.y + 80 },
  );
  const moved = await cards.first().boundingBox();
  assert(Math.abs(moved.x - start.x - 45) < 2);
  await saved();
  await click("撤销");
  await click("重做");
  await saved();
  await click("编辑海岸初晨");
  await page.getByLabel("镜头名称").fill("新海岸");
  await click("保存");
  await saved();
  await page.reload();
  await button("编辑新海岸").waitFor();
  const x = await cards.first().getAttribute("style");
  assert(!x.includes("left: 0px"));
  console.log("PASS 画布拖动、撤销、重做、改名、刷新恢复");
  const out = await cards.first().locator(".out").boundingBox(),
    to = await cards.nth(2).boundingBox();
  await drag(
    { x: out.x + out.width / 2, y: out.y + out.height / 2 },
    { x: to.x + 50, y: to.y + 60 },
  );
  await saved();
  assert((await cards.nth(1).innerText()).includes("一封来信"));
  await click("自动布局");
  await saved();
  await click("项目操作");
  await click("素材");
  await page
    .locator("aside input[type=file]")
    .setInputFiles("public/stills/3.webp");
  await click("应用3.webp");
  await saved();
  await page.reload();
  await page.locator('article img[alt="3.webp"]').waitFor();
  console.log("PASS 连线编排、自动布局、上传并应用素材");
  await click("添加分镜");
  await page.getByLabel("镜头名称").fill("新建测试");
  await click("添加");
  await saved();
  assert.equal(await cards.count(), 7);
  await click("项目操作");
  await click("豆包创作");
  await page.locator("dialog textarea").fill("阿澄出发\n她登上列车");
  await click("本地按段拆分");
  await click("追加 2 镜");
  await saved();
  assert.equal(await cards.count(), 9);
  await click("预览");
  await click("下一镜");
  await click("暂停");
  assert((await page.locator("dialog").innerText()).includes("2 / 9"));
  await click("关闭");
  await click("添加场次");
  await page.getByPlaceholder("输入名称").fill("第二幕");
  await click("确定");
  await saved();
  await click("添加第一张分镜");
  await click("添加");
  await saved();
  await page.reload();
  await click("第一幕 · 海边小镇");
  await page.getByText("第二幕").click();
  assert.equal(await cards.count(), 1);
  console.log("PASS 新增、按行拆镜、预览、场次切换和持久化");
  await click("雾海来信");
  await page
    .locator("dialog")
    .getByRole("button", { name: "新建项目" })
    .click();
  await page.getByPlaceholder("输入名称").fill("独立项目");
  await click("确定");
  await button("独立项目").waitFor();
  assert.equal(await cards.count(), 0);
  assert.deepEqual(errors, []);
  console.log("PASS 新建空白项目，无浏览器异常");
  await click("已保存");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    click("导出分镜清单"),
  ]);
  await click("关闭");
  await click("添加第一张分镜");
  await click("添加");
  await saved();
  await click("已保存");
  page.once("dialog", (d) => d.accept());
  await page.locator("dialog input[type=file]").setInputFiles({
    name: "清单.json",
    mimeType: "application/json",
    buffer: (await import("node:fs")).readFileSync(await download.path()),
  });
  await button("添加第一张分镜").waitFor();
  await saved();
  await click("撤销");
  await saved();
  assert.equal(await cards.count(), 1);
  await click("分享");
  await click("生成邀请链接");
  const link = await page.locator("dialog input[readonly]").inputValue();
  await click("关闭");
  const viewer = await browser.newPage();
  viewer.setDefaultTimeout(5000);
  await viewer.goto(link);
  await viewer.getByText("只读", { exact: true }).waitFor();
  await viewer.getByRole("button", { name: "画布", exact: true }).click();
  assert.equal(await viewer.locator("article").count(), 1);
  assert.equal(
    await viewer.getByRole("button", { name: "添加分镜" }).count(),
    0,
  );
  await viewer.close();
  console.log("PASS 导出、恢复与撤销，独立浏览器只读邀请");
} finally {
  await browser.close();
}
