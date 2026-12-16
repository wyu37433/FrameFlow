import test from "node:test";
import assert from "node:assert/strict";
import { defaultCue, directions, stageKey } from "../server/performance.js";
import { stageSchema } from "../server/stage-schema.js";
import { validateSpeech } from "../server/doubao-speech.js";
const speaker = { key: "e".repeat(64), name: "音色一" };
const cast = [
  { id: crypto.randomUUID(), name: "阿澄", voice: "v1", speaker },
  { id: crypto.randomUUID(), name: "小叶", voice: "v2" },
];
const cue = {
  ...defaultCue(cast[0].id, "你到了吗？"),
  motion: "挥手",
  mood: "紧张",
  action: "望向对岸",
  expression: "眉心微蹙",
};
const stage = { lines: [cue, defaultCue(cast[1].id, "我在这里。")] };
test("表演模型限定单镜段数、停顿、动作、句子唯一性", () => {
  assert.deepEqual(stageSchema.parse(stage), stage);
  for (const v of [
    [],
    [cue, cue],
    [{ ...cue, pause: 4999 }],
    [{ ...cue, motion: "未知" }],
    Array.from({ length: 17 }, () => defaultCue()),
  ])
    assert.equal(stageSchema.safeParse({ lines: v }).success, false);
});
test("调序和改变音色会使旧排练失效，拖动位置不会", () => {
  const key = stageKey(stage, cast);
  assert.equal(
    key,
    stageKey({ ...stage, positions: { face: { x: 25, y: 32 } } }, cast),
  );
  assert.notEqual(key, stageKey({ lines: [...stage.lines].reverse() }, cast));
  assert.notEqual(key, stageKey(stage, [{ ...cast[0], voice: "v3" }, cast[1]]));
  assert.match(
    directions(stage, cast),
    /阿澄.*挥手.*望向对岸.*紧张.*眉心微蹙\n?.*\n.*小叶/,
  );
  const text = directions(
    { lines: [{ ...cue, off: ["voice", "move", "face"] }] },
    cast,
  );
  assert.doesNotMatch(text, /望向对岸|挥手|紧张|眉心微蹙/);
  assert.match(text, /无声字幕.*静立.*平静/);
});
test("豆包分句请求需与角色、当前来源、台词和原录音同时匹配", () => {
  const task = {
    cue: cue.id,
    speaker,
    roleId: cue.role,
    prompt: cue.text,
    previous: "",
  };
  const verify = (line, edits = {}) =>
    validateSpeech(
      [{ cast }],
      { stage: { lines: [line] } },
      { ...task, ...edits },
    );
  verify(cue);
  for (const change of [
    { role: cast[1].id },
    { id: crypto.randomUUID() },
    { audio: crypto.randomUUID() },
    { text: "改过" },
    { off: ["voice"] },
    { source: "local" },
  ])
    assert.throws(() => verify({ ...cue, ...change }));
  assert.throws(() =>
    verify(cue, { speaker: { ...speaker, key: "a".repeat(64) } }),
  );
});
