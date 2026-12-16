import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
assert(
  process.env.FF_GATEWAY_FIXTURE === "1",
  "用 node tests/ui-suite.mjs gateway 启动独立测试",
);
const jobs = [];
const token = "frameflow-dummy";
const fixture = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  const reply = (out) => res.end(JSON.stringify(out));
  if (req.headers.authorization !== "Bearer " + token) {
    res.statusCode = 401;
    return reply({ error: "not authorized" });
  }
  if (req.url === "/v1/models" && req.method === "GET")
    return reply({ data: [{ id: "doubao-fast" }, { id: "doubao-expert" }] });
  if (req.url !== "/v1/chat/completions" || req.method !== "POST") {
    res.statusCode = 404;
    return reply({});
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  const payload = JSON.parse(body);
  jobs.push(payload);
  const style = payload.messages[0].content;
  const content = style.includes("JSON")
    ? JSON.stringify({
        shots: ["夜车进站", "站台重逢"].map((title, i) => ({
          title,
          kind: "中景",
          duration: i + 3,
          dialogue: "",
          description: i
            ? "晚风吹起她的围巾，两人在长椅旁相遇。"
            : "蓝调时刻，夜车缓缓驶入站台。",
        })),
      })
    : style.includes("美术")
      ? "薄雾中的夜车，冷蓝色逆光。"
      : "让汽笛声先于列车入画。";
  await wait(550);
  reply({ choices: [{ message: { content }, finish_reason: "stop" }] });
});
fixture.listen(+process.env.DOUBAO2API_PORT, "127.0.0.1");
await once(fixture, "listening");
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await b.newPage({
    reducedMotion: "reduce",
    viewport: { width: 1380, height: 930 },
  });
  p.setDefaultTimeout(7000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e));
  const btn = (name) => p.getByRole("button", { name, exact: true }),
    click = (name) => btn(name).click();
  const connect = async () => {
    await p.getByLabel("网关 API Key").fill(token);
    await click("测试连接");
    await p.getByLabel("豆包网关模型").waitFor();
  };
  await p.goto("http://127.0.0.1:" + process.env.PORT + "/?doubao=1");
  await click("豆包 API");
  await click("测试连接");
  await p.getByText(/已连接网关，请填写/).waitFor();
  await connect();
  assert.equal(jobs.length, 0);
  await p.getByLabel("豆包网关模型").selectOption("doubao-expert");
  await p
    .getByLabel("网关创作内容")
    .fill("傍晚，一列夜车缓缓进站。两位老朋友在站台上重逢。");
  const started = once(fixture, "request");
  await click("生成分镜草稿");
  await started;
  const conflicts = await p.evaluate(async () => {
    const endpoint = "/api/projects/" + localStorage.ffProject;
    const { board } = await (await fetch(endpoint)).json();
    const post = async (path, body) =>
      (
        await fetch(endpoint + "/doubao/" + path, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-FrameFlow": "1" },
          body: JSON.stringify(body),
        })
      ).json();
    return Promise.all([
      post("gateway", {
        action: "chat",
        model: "doubao-fast",
        prompt: "重复测试",
      }),
      post("jobs", {
        scene: board[0].id,
        tasks: [{ shot: board[0].shots[0].id, prompt: "占用测试" }],
      }),
    ]);
  });
  assert(conflicts.every((x) => x.error.includes("网关忙")));
  await btn("追加 2 镜到当前场次").waitFor();
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].model, "doubao-expert");
  assert.equal(jobs[0].stream, false);
  if (process.env.FF_CAPTURE)
    await p.screenshot({
      path: resolve(process.env.FF_CAPTURE, "gateway-qa.png"),
    });
  await click("追加 2 镜到当前场次");
  assert.equal(await p.locator(".db-checked").count(), 2);
  await p.getByLabel("选择夜车进站").waitFor();
  await click("豆包 API");
  await click("润色提示词");
  await p.getByLabel("待润色镜头").selectOption({ index: 7 });
  await click("生成润色稿");
  await click("应用到该镜提示词");
  assert.equal(
    await p.getByLabel("夜车进站提示词").inputValue(),
    "薄雾中的夜车，冷蓝色逆光。",
  );
  await click("关闭");
  await btn("已保存").waitFor();
  await p.reload();
  await btn("编辑夜车进站").waitFor();
  console.log(
    "PASS 本机独立模拟网关，鉴权、读取模型、并发拦截、拆镜确认、网页分配与润色、刷新恢复",
  );
  await p.getByLabel("对话输入").fill("/");
  await click("豆包 · doubao2api");
  await p.getByLabel("对话输入").fill("如何加强进站的临场感？");
  await click("发送");
  await connect();
  await click("创作问答");
  await click("发送问题");
  await click("加入对话");
  await p.getByText("让汽笛声先于列车入画。", { exact: true }).waitFor();
  assert.equal(jobs.length, 3);
  assert.equal(
    await p.evaluate(
      (k) => JSON.stringify([localStorage, sessionStorage]).includes(k),
      token,
    ),
    false,
  );
  await click("豆包");
  await click("豆包 API");
  assert.equal(await p.getByLabel("网关 API Key").inputValue(), "");
  await p.setViewportSize({ width: 390, height: 844 });
  await click("测试连接");
  await p.getByText(/已连接网关，请填写/).waitFor();
  assert(
    await p.locator(".gw").evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  );
  assert.deepEqual(errors, []);
  console.log("PASS 对话面板回填、密钥清除和手机布局，未调用真实模型");
} finally {
  await b.close();
  fixture.close();
  fixture.closeAllConnections();
}
