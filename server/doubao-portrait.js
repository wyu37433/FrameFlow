import { setTimeout as wait } from "node:timers/promises";
function stop(reason) {
  throw Object.assign(Error(reason), { safe: true });
}
const atHome = (p) =>
  /^https:\/\/www\.doubao\.com\/chat\/(?:[?#].*)?$/.test(p.url());
const inputSelector =
  'input[data-testid="upload-file-input"],[data-testid="chat_input"] input[type=file]';
const images =
  '.guidance-input-surface img,[data-testid="chat_input"] img,[data-testid*="upload"] img,[class*="attachment"] img';
const previews = (p) =>
  p
    .locator(images)
    .evaluateAll((nodes) =>
      nodes
        .filter(
          (n) =>
            n.complete &&
            n.naturalWidth > 60 &&
            n.getBoundingClientRect().width >= 26,
        )
        .map((n) => n.currentSrc || n.src),
    );
export async function setDuration(page, seconds) {
  const config = page
    .getByText(/^(?:自动|16:9|9:16|1:1|3:4|4:3|21:9)\s*[·•]\s*\d+\s*s$/i)
    .filter({ visible: true })
    .first();
  if (!(await config.isVisible())) stop("未找到视频时长设置，已停止提交");
  await config.click({ timeout: 3500 });
  const slider = page.locator("[role=slider]:visible").first();
  await slider.waitFor({ timeout: 3200 });
  const min = Number(await slider.getAttribute("aria-valuemin")),
    max = Number(await slider.getAttribute("aria-valuemax"));
  if (max - min !== 11) stop("视频时长范围发生变化，请核对");
  const target = min + seconds - 4;
  await slider.press("Home");
  for (let i = min; i < target; i++) await slider.press("ArrowRight");
  await wait(350);
  if (+(await slider.getAttribute("aria-valuenow")) !== target)
    stop("未设置到目标时长");
  await page
    .getByText("16:9", { exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await wait(350);
  if (await slider.isVisible()) await page.keyboard.press("Escape");
  await wait(400);
  const value = (await config.innerText({ timeout: 2500 })).replace(/\s/g, "");
  if (!value.includes("16:9") || !value.endsWith("·" + seconds + "s"))
    stop("视频比例或时长未生效，请检查豆包窗口");
}
export async function attachPeople(page, files, signal) {
  const input = page.locator(inputSelector).first();
  if (!atHome(page) || !(await input.count()))
    stop("未找到豆包新对话的参考图入口");
  if (files.length > 1 && !(await input.evaluate((n) => n.multiple)))
    stop("该账号当前不支持多图，请拆为单人镜头");
  const existing = await previews(page);
  signal.throwIfAborted();
  await input.setInputFiles(files, { timeout: 6000 });
  for (let i = 0; i < 50; i++) {
    await wait(500, undefined, { signal });
    if (!atHome(page)) stop("已离开豆包新对话");
    if (
      await page
        .getByText(
          /上传失败|不支持上传真人|请勿上传真人|不支持上传含有真人|素材审核未通过|含有真人肖像|不支持真人图片/,
        )
        .filter({ visible: true })
        .first()
        .isVisible()
    )
      stop("豆包拒绝了角色参考图，未发送");
    const fresh = (await previews(page)).filter(
      (src) => !existing.includes(src),
    );
    if (new Set(fresh).size === files.length) {
      await wait(1450, undefined, { signal });
      if (
        new Set((await previews(page)).filter((src) => !existing.includes(src)))
          .size === files.length
      )
        return;
    }
  }
  stop("豆包没有确认全部角色图，未提交视频");
}
