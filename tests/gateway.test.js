import { test } from "node:test";
import assert from "node:assert/strict";
import { gatewayInfo, callGateway } from "../server/doubao-gateway.js";
delete process.env.DOUBAO2API_API_KEY;
delete process.env.DOUBAO2API_PORT;
const request = {
  model: "doubao-fast",
  action: "storyboard",
  prompt: "海边的列车",
  key: "test-key",
};
const row = {
  title: "海边",
  kind: "远景",
  description: "一列火车驶向海边",
  dialogue: "",
  duration: 4,
};
const list = () =>
  Response.json({
    data: [{ id: "doubao-fast" }, { id: "doubao-fast" }, { id: "glm-5.3" }, {}],
  });
test("网关仅接收模型列表与对话，使用命名明确的模型，不转发多余数据", async () => {
  assert.deepEqual(gatewayInfo(), {
    address: "http://127.0.0.1:9876/v1",
    configured: false,
  });
  const calls = [];
  const result = await callGateway(request, async (url, opts) => {
    calls.push(url);
    assert.equal(opts.redirect, "error");
    assert.equal(opts.headers.Authorization, "Bearer test-key");
    if (opts.method === "GET") return list();
    const b = JSON.parse(opts.body);
    assert.equal(b.messages[1].content, request.prompt);
    assert.equal(b.model, request.model);
    assert.equal(b.stream, false);
    assert(!opts.body.includes(request.key));
    return Response.json({
      choices: [
        {
          message: { content: "\n" + JSON.stringify({ shots: [row] }) + "\n" },
        },
      ],
    });
  });
  assert.deepEqual(calls, [
    "http://127.0.0.1:9876/v1/models",
    "http://127.0.0.1:9876/v1/chat/completions",
  ]);
  assert.deepEqual(result.shots, [row]);
});
test("拒绝未知模型、网页凭据和自定义地址，密钥不出现在元数据", async () => {
  await assert.rejects(
    callGateway({ ...request, model: "typo" }, list),
    /模型已不在/,
  );
  await assert.rejects(
    callGateway({ ...request, key: "sessionid=foo; x=1" }, list),
    /Cookie/,
  );
  await assert.rejects(
    callGateway({ ...request, address: "https://example.com" }, list),
  );
  process.env.DOUBAO2API_API_KEY = "debug-key";
  try {
    const info = gatewayInfo();
    assert(info.configured);
    assert(!JSON.stringify(info).includes("debug-key"));
    const res = await callGateway({ action: "models" }, async (_, opts) => {
      assert.equal(opts.headers.Authorization, "Bearer debug-key");
      return list();
    });
    assert.deepEqual(res.models, ["doubao-fast", "glm-5.3"]);
  } finally {
    delete process.env.DOUBAO2API_API_KEY;
  }
});
test("网关断开、限流、认证失败、空回复与格式错误不产生自动重试", async () => {
  for (const status of [401, 403, 429, 503]) {
    let n = 0;
    await assert.rejects(
      callGateway(request, async () => {
        n++;
        return new Response("sensitive", { status });
      }),
      (e) => !!e.publicStatus && !e.message.includes("sensitive"),
    );
    assert.equal(n, 1);
  }
  await assert.rejects(
    callGateway(request, async () => {
      throw Error();
    }),
    /无法连接/,
  );
  for (const text of ["", "格式异常"]) {
    let n = 0;
    await assert.rejects(
      callGateway(request, async () =>
        ++n === 1
          ? list()
          : Response.json({ choices: [{ message: { content: text } }] }),
      ),
      /文字|格式/,
    );
    assert.equal(n, 2);
  }
});
