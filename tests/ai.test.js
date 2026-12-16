import { test } from "node:test";
import assert from "node:assert/strict";
import { generate, catalog } from "../server/ai.js";
const shot = {
  title: "列车",
  description: "列车缓慢驶入。",
  dialogue: "",
  kind: "中景",
  duration: 4,
};
for (const { id, provider, type } of catalog()) {
  test(id + " 适配器请求与响应（模拟）", async () => {
    const call = async (url, options) => {
      if (url instanceof URL) {
        assert.equal(options.headers, undefined);
        return new Response(new Uint8Array([1, 2]));
      }
      assert.equal(options.headers.Authorization, "Bearer test");
      assert.equal(JSON.parse(options.body).model, id);
      assert.equal(
        url,
        (provider === "deepseek"
          ? "https://api.deepseek.com"
          : "https://api.siliconflow.cn/v1") +
          (type === "image" ? "/images/generations" : "/chat/completions"),
      );
      return Response.json(
        type === "image"
          ? { images: [{ url: "https://cdn.siliconflow.cn/test.png" }] }
          : {
              choices: [
                { message: { content: JSON.stringify({ shots: [shot] }) } },
              ],
            },
      );
    };
    const out = await generate(
      { prompt: "列车", model: id, key: "test" },
      call,
    );
    if (type === "image") assert.deepEqual([...out], [1, 2]);
    else assert.deepEqual(out.shots, [shot]);
  });
}
test("错误密钥、非结构化结果与非授权下载地址", async () => {
  const input = { key: "test", model: catalog()[0].id, prompt: "分镜" };
  await assert.rejects(
    generate(input, async () => new Response(null, { status: 401 })),
    /认证失败/,
  );
  await assert.rejects(
    generate(input, async () => Response.json({ choices: [] })),
    /格式/,
  );
  await assert.rejects(
    generate(
      { ...input, model: catalog().find((m) => m.type === "image").id },
      async () =>
        Response.json({ images: [{ url: "https://example.com/img" }] }),
    ),
    /未识别/,
  );
});
