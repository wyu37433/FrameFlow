// This adapter speaks only the two public, OpenAI-compatible text endpoints.
// Browser profiles and gateway account management stay outside this boundary.
import { z } from "zod";
import { fail } from "./db.js";
import { parseScript } from "./ai.js";

const modelId = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/);
export const gatewayInput = z
  .object({
    action: z.enum(["models", "storyboard", "polish", "chat"]),
    model: modelId.optional(),
    prompt: z.string().trim().max(8000).optional(),
    key: z.string().trim().max(512).optional(),
  })
  .strict();

export function gatewayInfo() {
  const port = Number(process.env.DOUBAO2API_PORT || 9876);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return { address: null, configured: false };
  return {
    address: "http://127.0.0.1:" + port + "/v1",
    configured: !!process.env.DOUBAO2API_API_KEY?.trim(),
  };
}

export const instructions = {
  storyboard:
    '你是短剧导演。按剧情拆成1至12个中文分镜。仅输出 JSON 对象，不加代码围栏。格式 {"shots":[{"title":"短标题","description":"含运镜、场景、构图与细节的画面","dialogue":"台词或空串","kind":"中景","duration":4}]}。每镜时长为1到60的整数秒，景别从远景、全景、中景、近景、特写中选择。不要新增其他字段。',
  polish:
    "你是美术指导。把用户给出的单个镜头改写为一段可直接用于出图的中文提示词。忠于原剧情、人物和景别，补足光线、构图与细节，不添加字幕或文字。只输出提示词，不超过800字。",
  chat: "你是短剧创作助手，帮助编剧完善人物、情节、镜头和台词。请用简明中文回答当前问题。",
};
async function json(response) {
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    const note = {
      401: "网关认证失败，请检查 API Key 及网关账号状态",
      403: "网关拒绝访问，请检查密钥权限",
      404: "未找到网关接口，请核对端口和版本",
      429: "网关请求过于频繁，请稍后再试",
      503: "网关暂不可用，请在网关端检查账号或验证状态",
    }[response.status];
    fail(502, note || "豆包网关请求失败（" + response.status + "）");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body || []) {
    size += chunk.length;
    if (size > 1024 * 1024) fail(502, "网关回复过大，请缩短输入");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail(502, "网关未返回可用的 JSON 数据");
  }
}
export async function callGateway(input, request = fetch) {
  const { action, model, prompt, key } = gatewayInput.parse(input);
  const { address } = gatewayInfo();
  if (!address) fail(503, "DOUBAO2API_PORT 端口配置无效");
  const token = key || process.env.DOUBAO2API_API_KEY?.trim();
  if (token && !/^[A-Za-z0-9._~+/=-]{1,512}$/.test(token))
    fail(400, "请填写网关 API Key，不要填写 Cookie 或登录信息");
  if (action !== "models" && (!prompt || !model))
    fail(400, "请先连接网关、选择模型并输入文字");
  const get = async (path, body) => {
    try {
      const res = await request(address + path, {
        method: body ? "POST" : "GET",
        redirect: "error",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(body ? 300000 : 6500),
      });
      if (res.status === 401 && !token) {
        await res.body?.cancel().catch(() => {});
        fail(401, "已连接网关，请填写网关 API Key 后再测试");
      }
      return await json(res);
    } catch (e) {
      if (e.publicStatus) throw e;
      if (body)
        fail(502, "生成请求中断或超时，请先在网关核对结果。未自动重发。");
      fail(503, "无法连接 " + address + "，请确认本机 doubao2api 服务已经启动");
    }
  };
  // Reject unknown names before generating. Some versions silently fall back to another model.
  const catalog = await get("/models");
  if (!Array.isArray(catalog?.data)) fail(502, "服务没有返回兼容的模型列表");
  const ids = [
    ...new Set(
      catalog.data
        .map((m) => m?.id)
        .filter((id) => modelId.safeParse(id).success),
    ),
  ];
  if (!ids.length) fail(502, "网关未列出可用模型");
  if (action === "models") return { models: ids };
  if (!token) fail(401, "请先填写网关 API Key");
  if (!ids.includes(model)) fail(409, "所选模型已不在网关列表中，请重新连接");
  const result = await get("/chat/completions", {
    model,
    stream: false,
    messages: [
      { role: "system", content: instructions[action] },
      { role: "user", content: prompt },
    ],
  });
  const answer = result?.choices?.[0];
  const text = answer?.message?.content;
  if (answer?.finish_reason === "length")
    fail(502, "网关回复被截断，请缩短输入");
  if (typeof text !== "string" || !text.trim())
    fail(502, "网关没有返回文字，请检查所选模型");
  if (action === "storyboard") return parseScript(text);
  if (text.length > (action === "polish" ? 4110 : 20000))
    fail(502, "回复过长，请要求模型压缩内容");
  return { text: text.trim() };
}
