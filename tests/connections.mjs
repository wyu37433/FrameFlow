import { generate, catalog } from "../server/ai.js";
for (const m of catalog().filter((m) => m.configured)) {
  try {
    const res = await generate({ model: m.id, check: true });
    console.log(m.id, res.available ? "可用" : "验证通过，清单中未列出该模型");
  } catch (e) {
    console.log(m.id, e.publicStatus ? e.message : "连接失败");
  }
}
