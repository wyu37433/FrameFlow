import cues from "../src/sound/foley.json" with { type: "json" };
import { chromium } from "playwright-core";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({
  viewport: { width: 1398, height: 680 },
  locale: "zh-CN",
  reducedMotion: "reduce",
});
const err = [];
p.on("pageerror", (e) => {
  console.log(e.message);
  err.push(e);
});
p.setDefaultTimeout(5500);
const btn = (name) => p.getByRole("button", { name, exact: true }),
  click = (name) => btn(name).click(),
  shot = async (name) => {
    if (process.env.FF_CAPTURE) {
      await wait(200);
      await p.screenshot({
        path: resolve(process.env.FF_CAPTURE, "check-" + name + ".png"),
      });
    }
  };
const input = p.getByLabel("对话输入");
try {
  await p.goto("http://127.0.0.1:" + (process.env.PORT || 4831) + "/");
  await p.locator(".ff-start").waitFor();
  await shot("empty");
  console.log(
    await p
      .locator(".ff-panel,.ff-launch,.ff-compose,.ff-views,.ff-welcome")
      .evaluateAll((x) =>
        x.map((n) => [
          n.className,
          n.offsetWidth,
          n.offsetHeight,
          n.getBoundingClientRect().x,
          n.getBoundingClientRect().y,
        ]),
      ),
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("phone");
  await click("对话");
  await input.waitFor();
  await shot("phone-chat");
  await click("收起对话");
  await p.setViewportSize({ width: 1398, height: 680 });
  await click("交换对话与文件位置");
  assert(
    (await p.locator(".ff-chat").boundingBox()).x >
      (await p.locator(".ff-files").boundingBox()).x,
  );
  await click("交换对话与文件位置");
  await click("收起项目栏");
  await click("我的项目");
  await click("收起对话");
  await click("对话");
  await click("生成素材");
  await p.getByText("画面描述", { exact: true }).waitFor();
  await click("关闭");
  await click("从资产库导入");
  await p.locator("aside").waitFor();
  await click("关闭");
  await click("打开账号池");
  await p.locator(".db-panel").waitFor();
  await click("关闭");
  await input.fill("/");
  await click("豆包 · 网页账号");
  await input.fill("写一段海边的故事");
  await click("发送");
  assert.equal(
    await p.locator("dialog textarea").inputValue(),
    "写一段海边的故事",
  );
  await click("关闭");
  await click("新建对话");
  await input.fill("/");
  await click("本地按段拆分");
  await input.fill("海边的小镇，落日融入山海。\n女孩挥手道别。");
  await click("发送");
  await click("追加 2 镜");
  await btn("已保存").waitFor();
  await click("宫格");
  await shot("grid");
  await click("画布");
  await shot("canvas");
  await click("列表");
  await click("剪辑");
  await click("镜头后移");
  assert((await p.locator(".ff-file").first().innerText()).includes("女孩"));
  await p.getByLabel("剪辑时长").fill("8");
  await p.keyboard.press("Enter");
  await p.getByText("剪辑 · 12 秒", { exact: true }).waitFor();
  await click("关闭剪辑");
  await click("搜索");
  await p.getByPlaceholder("搜索项目文件").fill("女孩");
  assert.equal(await p.locator(".ff-file").count(), 1);
  await click("关闭搜索");
  await p.locator(".ff-rowtools button").first().click();
  await p.waitForFunction(() =>
    document.querySelector(".ff-compose textarea")?.value.includes("@女孩"),
  );
  await btn("已保存").waitFor();
  await p.reload();
  await btn("列表").waitFor();
  assert.equal(await p.locator(".ff-file").count(), 2);
  await p.waitForFunction(() =>
    document.querySelector(".ff-compose textarea")?.value.includes("@女孩"),
  );
  await click("对话记录");
  await p.locator(".ff-history button").nth(1).click();
  await btn("查看请求").waitFor();
  await click("添加项目文件");
  const [chooser] = await Promise.all([
    p.waitForEvent("filechooser"),
    click("上传文件夹"),
  ]);
  await p.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    window.uploadSounds = [];
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.uploadSounds.push(args[1]);
      return start.apply(this, args);
    };
  });
  await chooser.setFiles(resolve("public/stills"));
  await p.waitForFunction(
    () => document.querySelectorAll(".ff-file").length === 8,
  );
  await p.waitForFunction(() => window.uploadSounds.length);
  assert.deepEqual(await p.evaluate(() => window.uploadSounds), [
    cues.ready[0],
  ]);
  await click("筛选项目文件");
  await click("图片");
  assert.equal(await p.locator(".ff-file").count(), 6);
  await click("查看素材1.webp");
  await click("添加为分镜");
  await click("添加");
  await btn("已保存").waitFor();
  await click("筛选项目文件");
  await click("分镜");
  assert.equal(await p.locator(".ff-file").count(), 3);
  console.log(
    "PASS 本地与联网模型确认、对话恢复、引用、目录导入、筛选、剪辑顺序和时长",
  );

  await click("切换到雾海来信");
  await btn("编辑海风的信").waitFor();
  await shot("demo-list");
  await click("宫格");
  await shot("demo-grid");
  await click("画布");
  await shot("demo-canvas");
  await click("剪辑");
  await shot("demo-time");
  await click("剪辑");
  await click("导航栏");
  await shot("demo-nav");
  await click("关闭导航栏");
  for (const width of [
    320, 360, 390, 440, 650, 680, 851, 910, 1050, 1280, 1440, 1700,
  ]) {
    await p.setViewportSize({ width, height: 810 });
    await wait(120);
    const issues = await p.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          ".ff-head button,.ff-page .bar button,.ff-compose-tools button,.ff-timeline input",
        ),
      )
        .filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          return (
            r.left < 0 ||
            r.right > innerWidth + 1 ||
            !el.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          );
        })
        .map((el) => el.title || el.innerText),
    );
    assert.deepEqual(issues, [], "视口 " + width + " 遮挡 " + issues);
  }
  assert.deepEqual(err, []);
  console.log("PASS");
} catch (e) {
  await shot("fail");
  console.log((await p.locator("body").innerText()).slice(0, 500));
  throw e;
} finally {
  await b.close();
}
