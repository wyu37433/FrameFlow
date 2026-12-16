import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { people, places, ages } from "../server/presets.js";
import { pitchWav } from "../server/voice.js";
import { samples } from "../src/samples.js";

const data = (name) =>
  readFileSync(new URL("../public/presets/" + name, import.meta.url));
test("预设图片、年龄、台词和声音绑定完整", () => {
  const all = [...people, ...places];
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  for (const item of all)
    assert.equal(data(item.id + ".jpg").readUInt16BE(0), 0xffd8);
  for (const age of ages)
    assert.deepEqual(
      new Set(people.filter((p) => p.group === age).map((p) => p.gender)),
      new Set(["女", "男"]),
    );
  assert.equal(
    new Set(people.map((p) => samples[p.id].key)).size,
    people.length,
  );
  for (const p of people) {
    assert(places.some((place) => place.id === p.place));
    assert.match(samples[p.id].key, /^[a-f0-9]{64}$/);
    assert(p.line && p.voice === "preset-" + p.id);
    for (const suffix of samples[p.id].clip
      ? [".wav", "-doubao.wav"]
      : [".wav"]) {
      const wave = data(p.id + suffix);
      assert.equal(wave.toString("ascii", 8, 12), "WAVE");
      const offset = wave.indexOf("data");
      const length = wave.readUInt32LE(offset + 4);
      const seconds = length / wave.readUInt32LE(28);
      assert(seconds > 0.5 && seconds < 5, p.id);
      assert(length + offset + 8 <= wave.length);
      let peak = 0;
      for (let i = offset + 8; i < offset + length + 8; i += 2)
        peak = Math.max(peak, Math.abs(wave.readInt16LE(i)));
      assert(peak > 1000, p.id);
    }
  }
});
test("音调调整保留 WAV 头与采样率，按比例调整样本数", () => {
  const input = data("linxi.wav");
  const idx = input.indexOf("data") + 4;
  for (const pitch of [0.91, 1, 1.31]) {
    const output = pitchWav(input, pitch);
    assert.equal(output.readUInt32LE(4), output.length - 8);
    assert.equal(
      output.readUInt32LE(idx),
      2 * Math.round(input.readUInt32LE(idx) / 2 / pitch),
    );
    assert.equal(output.readUInt32LE(24), 22050);
  }
});
