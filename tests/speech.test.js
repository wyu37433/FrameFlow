import test from "node:test";
import assert from "node:assert/strict";
import { plan } from "../server/balance.js";
import { validateSpeech } from "../server/doubao-speech.js";
const voice = { key: "a".repeat(64), name: "温柔桃子（升级版）" };
const other = { key: "b".repeat(64), name: "温柔桃子（经典版）" };
test("只在同版本音色可用的就绪账号间均分，禁止不同版本或同名不同标签替代", () => {
  const pool = [
    {
      id: "A",
      state: "ready",
      voices: [other, { ...other, name: voice.name }],
    },
    { id: "B", state: "ready", voices: [voice] },
    { id: "C", state: "ready", voices: [voice] },
    { id: "D", state: "closed", voices: [voice] },
  ];
  const item = { speaker: voice };
  assert.deepEqual(
    plan(pool, [item, item, item, item, { ...item, account: "A" }]),
    ["B", "C", "B", "C", null],
  );
  assert.deepEqual(plan([pool[0], pool[3]], [item]), [null]);
});
test("跨场次跟随同一角色，旧单镜音色不覆盖角色。台词、配音文件、主角或音色变动均拦截", () => {
  const role = { id: "A", speaker: voice },
    board = [
      { cast: [role, { id: "B", speaker: other }], lead: "A" },
      { shots: [] },
    ];
  const s = { audio: "", dialogue: "对白", dub: { speaker: other } };
  board[1].shots.push(s);
  const task = {
    roleId: "A",
    speaker: voice,
    prompt: s.dialogue,
    previous: "",
  };
  validateSpeech(board, s, task);
  for (const patch of [
    { dialogue: "新台词" },
    { audio: "新录音" },
    { roleId: "B" },
  ])
    assert.throws(() => validateSpeech(board, { ...s, ...patch }, task));
  board[0].lead = "B";
  assert.throws(() => validateSpeech(board, s, task));
  validateSpeech(board, { ...s, roleId: "A" }, task);
  role.speaker = other;
  assert.throws(() => validateSpeech(board, { ...s, roleId: "A" }, task));
  validateSpeech(
    board,
    { ...s, roleId: "" },
    { ...task, roleId: "", speaker: other },
  );
});
