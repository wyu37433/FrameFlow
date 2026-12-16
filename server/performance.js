// Serializable directions shared by the editor, generation prompt and server.
export const motions = [
  "静立",
  "点头",
  "摇头",
  "挥手",
  "指向前方",
  "摊手",
  "后退",
  "向前一步",
  "低头",
];
export const moods = [
  "平静",
  "微笑",
  "大笑",
  "惊讶",
  "难过",
  "生气",
  "紧张",
  "怀疑",
];
export const defaultCue = (role = "", text = "", audio = "") => ({
  id: crypto.randomUUID(),
  role,
  text,
  source: audio ? "asset" : "role",
  audio,
  voice: "",
  rate: 0,
  gain: 100,
  motion: "静立",
  action: "",
  mood: "平静",
  expression: "",
  intensity: 65,
  pause: 350,
  off: [],
});
export function effective(c) {
  const off = new Set(c.off);
  return {
    ...c,
    ...(off.has("voice") ? { source: "mute" } : {}),
    ...(off.has("move") ? { motion: "静立", action: "" } : {}),
    ...(off.has("face") ? { mood: "平静", expression: "" } : {}),
  };
}
export function directions(stage, cast) {
  return (stage?.lines || [])
    .map((line, i) => {
      const c = effective(line);
      const r = cast.find((r) => r.id === c.role);
      return [
        `第 ${i + 1} 段，${r?.name || "旁白"}`,
        c.text.trim() &&
          (c.source === "mute" ? "无声字幕" : "台词") +
            "「" +
            c.text.trim() +
            "」",
        "动作" + [c.motion, c.action.trim()].filter(Boolean).join("，"),
        "神态" + [c.mood, c.expression.trim()].filter(Boolean).join("，"),
        "表演强度 " + c.intensity + "%",
        c.pause && "停顿 " + c.pause + " 毫秒",
      ]
        .filter(Boolean)
        .join("，");
    })
    .join("\n");
}
// Only fields which affect execution enter the fingerprint, never canvas position.
export function stageKey(stage, cast) {
  const canonical = JSON.stringify(
    stage.lines.map((line) => {
      const c = effective(line),
        r = cast.find((a) => a.id === c.role);
      return [
        c.id,
        c.role,
        r?.name,
        r?.voice,
        r?.speaker?.key,
        c.text,
        c.source,
        c.audio,
        c.voice,
        c.rate,
        c.gain,
        c.motion,
        c.action,
        c.mood,
        c.expression,
        c.intensity,
        c.pause,
      ];
    }),
  );
  return stamp(canonical);
}
function stamp(canonical) {
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < canonical.length; i++) {
    a = Math.imul(a ^ canonical.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ canonical.charCodeAt(i);
  }
  return (
    (a >>> 0).toString(16).padStart(8, "0") +
    (b >>> 0).toString(16).padStart(8, "0")
  );
}

export function portraitKey(shot, cast) {
  const people = [...new Set(shot.stage.lines.map((c) => c.role))].map((id) => {
    const r = cast.find((a) => a.id === id);
    return [id, r?.portrait, r?.bio];
  });
  return stamp(
    JSON.stringify([
      stageKey(shot.stage, cast),
      shot.title,
      shot.description,
      people,
    ]),
  );
}
