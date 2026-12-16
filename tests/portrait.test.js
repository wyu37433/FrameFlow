import test from "node:test";
import assert from "node:assert/strict";
import { defaultCue, portraitKey } from "../server/performance.js";
import { castFor, videoPrompt, checkCurrent } from "../server/portrait.js";
const cast = ["林溪", "顾阳", "小林"].map((name, i) => ({
  id: crypto.randomUUID(),
  name,
  portrait: crypto.randomUUID(),
  bio: "演员" + i,
}));
const first = {
  ...defaultCue(cast[0].id, "船来了"),
  action: "抬起左手",
  motion: "挥手",
  mood: "微笑",
  expression: "望向船",
  intensity: 55,
};
const second = {
  ...defaultCue(cast[1].id, "太好了"),
  motion: "向前一步",
  mood: "惊讶",
};
const shot = {
  id: "s",
  title: "海风的信",
  description: "黄昏",
  stage: { lines: [first, second] },
};
test("按首次出镜安排左右站位，跳过旁白并拒绝缺图、重图或第三人", () => {
  const select = (lines, people = cast) =>
    castFor({ stage: { lines } }, people);
  assert.deepEqual(select([defaultCue(), second, first, second]), [
    cast[1],
    cast[0],
  ]);
  assert.throws(() => select([defaultCue()]), /人设图/);
  assert.throws(() => select([first, second, defaultCue(cast[2].id)]), /拆成/);
  assert.throws(() => select([first, second], [cast[0]]), /人设图/);
  assert.throws(
    () =>
      select(
        [first, second],
        [cast[0], { ...cast[1], portrait: cast[0].portrait }],
      ),
    /共用/,
  );
});
test("视频指令逐句使用配音时间与节点，关闭的动作、表情和声音不进入指令", () => {
  const plan = {
    people: cast.slice(0, 2),
    duration: 6,
    timeline: [
      { slot: 0, start: 0, end: 2.41, voice: true },
      { slot: 1, start: 2.76, end: 5.05, voice: true },
    ],
  };
  const prompt = videoPrompt(shot, plan);
  assert.match(prompt, /林溪.*左边.*顾阳.*右边/);
  assert.match(
    prompt,
    /0.00–2.41秒，林溪.*挥手，抬起左手，微笑，望向船，表演强度55%.*350毫秒/,
  );
  assert.match(prompt, /2.76–5.05秒，顾阳.*向前一步，惊讶/);
  plan.timeline[0].voice = false;
  const off = videoPrompt(
    {
      ...shot,
      stage: { lines: [{ ...first, off: ["voice", "move", "face"] }, second] },
    },
    plan,
  );
  assert.doesNotMatch(off, /船来了|抬起左手|挥手|微笑|望向船/);
  assert.match(off, /林溪，不开口，静立，平静/);
});
test("角色换图或表演修改后旧任务失效，画布位移不影响表演", () => {
  const pack = { key: portraitKey(shot, cast), scene: "a", shot: "s" };
  const current = (s, people) =>
    checkCurrent([{ id: "a", shots: [s], cast: people }], pack);
  current({ ...shot, x: 555 }, cast);
  assert.throws(
    () =>
      current(shot, [{ ...cast[0], portrait: crypto.randomUUID() }, cast[1]]),
    /重新准备/,
  );
  assert.throws(
    () =>
      current(
        { ...shot, stage: { lines: [{ ...first, pause: 150 }, second] } },
        cast,
      ),
    /重新准备/,
  );
});
