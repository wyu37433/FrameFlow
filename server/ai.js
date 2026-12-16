import { fail } from "./db.js";
import { z } from "zod";
const providers = {
  deepseek: ["https://api.deepseek.com", "DEEPSEEK_API_KEY"],
  silicon: ["https://api.siliconflow.cn/v1", "SILICONFLOW_API_KEY"],
};
const models = [
  ["deepseek", "deepseek-flash", "text"],
  ["deepseek", "deepseek-v4-pro", "text"],
  ["silicon", process.env.SILICONFLOW_TEXT_MODEL || "Qwen/Qwen3-8B", "text"],
  [
    "silicon",
    process.env.SILICONFLOW_IMAGE_MODEL || "Qwen/Qwen-Image",
    "image",
  ],
];
export const catalog = () =>
  models.map(([provider, id, type]) => ({
    provider,
    id,
    type,
    configured:
      !!process.env[providers[provider][1]] &&
      (process.env.LOCAL_STUDIO === "1" ||
        process.env.ALLOW_SHARED_KEYS === "1"),
  }));
const script = z.object({
  shots: z
    .array(
      z.object({
        title: z.string().min(1).max(80),
        description: z.string().min(1).max(4000),
        dialogue: z.string().max(2000).optional().default(""),
        kind: z.string().max(20),
        duration: z.number().min(1).max(600),
      }),
    )
    .min(1)
    .max(30),
});
export function parseScript(text) {
  try {
    return script.parse(
      JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)),
    );
  } catch {
    fail(502, "模型返回的分镜格式不完整，请缩短剧本后重试");
  }
}
export async function generate(input, request = fetch) {
  const { model, prompt, key, check } = z
    .object({
      model: z.string(),
      prompt: z.string().trim().max(8000).default(""),
      key: z.string().trim().max(512).optional(),
      check: z.boolean().optional(),
    })
    .parse(input);
  const item = models.find((x) => x[1] === model);
  if (!item) fail(400, "模型不可用");
  const [base, env] = providers[item[0]],
    token = key || process.env[env];
  if (!token) fail(400, "请填写该平台的 API Key");
  if (!check && !prompt) fail(400, "请输入内容");
  const image = item[2] === "image";
  const body = image
    ? { model, prompt, image_size: "1664x928" }
    : {
        model,
        messages: [
          {
            role: "system",
            content:
              '你是短剧导演。按剧情生成1至12个中文分镜，仅返回JSON对象 {"shots":[{"title":"短标题","description":"含运镜和细节的具体画面","dialogue":"台词或空串","kind":"远景/全景/中景/近景/特写之一","duration":4}]}。duration为1到60的整数秒。',
          },
          { role: "user", content: prompt },
        ],
        max_tokens: 4000,
        ...(item[0] === "deepseek"
          ? {
              thinking: { type: "disabled" },
              response_format: { type: "json_object" },
            }
          : { enable_thinking: false }),
      };
  const response = await request(
    base +
      (check ? "/models" : image ? "/images/generations" : "/chat/completions"),
    {
      method: check ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: check ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
      redirect: "error",
    },
  ).catch(() => fail(502, "模型平台连接失败或超时"));
  if (!response.ok)
    fail(
      502,
      {
        401: "密钥认证失败，请更换 API Key",
        402: "模型账户余额不足",
        429: "请求过于频繁，请稍后再试",
        403: "当前账户没有调用权限",
      }[response.status] || "模型请求失败，平台返回 " + response.status,
    );
  const data = await response
    .json()
    .catch(() => fail(502, "模型平台返回了无法解析的数据"));
  if (check)
    return { available: data.data?.some((x) => x.id === model) ?? false };
  if (!image) return parseScript(data.choices?.[0]?.message?.content);
  const source = data.images?.[0]?.url || data.data?.[0]?.url;
  if (!URL.canParse(source)) fail(502, "平台未返回有效的图片地址");
  const url = new URL(source);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !/(^|\.)(siliconflow\.cn|siliconflow\.com|siliconflow\.com\.cn)$/.test(
      url.hostname,
    )
  )
    fail(502, "未识别的图片存储域名，已停止下载");
  const res = await request(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) fail(502, "生成图下载失败");
  let size = 0;
  const chunks = [];
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > 20 * 1024 * 1024) fail(413, "生成图片过大");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
