import { execFile, execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { fail } from "./db.js";

import { people } from "./presets.js";
export function installedVoices(local) {
  if (!local || process.platform !== "darwin") return [];
  try {
    const list = execFileSync("/usr/bin/say", ["-v", "?"], {
      encoding: "utf8",
      timeout: 5000,
    });
    const voices = list
      .split("\n")
      .flatMap((line) => {
        const m = line.match(/^(.+?)\s+(zh_CN|zh_HK|zh_TW|en_US)\s+#/);
        return m ? [{ id: m[1].trim(), locale: m[2] }] : [];
      })
      .sort((a, b) =>
        a.id === "Tingting"
          ? -1
          : b.id === "Tingting"
            ? 1
            : b.locale.localeCompare(a.locale),
      );
    const presets = people.flatMap((p) => {
      const native = voices.find(
        (v) =>
          v.locale === "zh_CN" &&
          (v.id === p.base || v.id.startsWith(p.base + " (")),
      );
      return native
        ? [
            {
              id: p.voice,
              locale: "zh_CN",
              label: p.name + " · " + p.tone,
              base: native.id,
              pitch: p.pitch,
              rate: p.rate,
            },
          ]
        : [];
    });
    return [...voices, ...presets];
  } catch {
    return [];
  }
}
let running = 0;
export async function synthesize(voices, input) {
  const { text, voice, rate } = z
    .object({
      text: z.string().trim().min(1).max(1000),
      voice: z.string().max(120),
      rate: z.number().int().min(90).max(300),
    })
    .strict()
    .parse(input);
  const model = voices.find((v) => v.id === voice);
  if (!model) fail(422, "本机没有此音色，请更换音色或上传配音");
  if (running >= 3) fail(429, "配音正在处理中，请稍后再试");
  running++;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), "frameflow-voice-"));
    const file = join(dir, "voice.wav");
    await new Promise((resolve, reject) => {
      const child = execFile(
        "/usr/bin/say",
        [
          "-v",
          model.base || voice,
          "-r",
          String(Math.round(rate / (model.pitch || 1))),
          "-o",
          file,
          "--file-format=WAVE",
          "--data-format=LEI16@22050",
        ],
        { timeout: 60000 },
        (err) => (err ? reject(err) : resolve()),
      );
      child.stdin.on("error", reject);
      child.stdin.end(text.replaceAll("[[", "［［"));
    });
    const wav = await readFile(file);
    if (wav.length < 500) throw Error("empty");
    return {
      wav: model.pitch && model.pitch !== 1 ? pitchWav(wav, model.pitch) : wav,
      name: "配音 · " + text.slice(0, 16).replace(/\s+/g, " ") + ".wav",
    };
  } catch {
    fail(422, "语音合成失败，请检查本机音色或改用上传配音");
  } finally {
    running--;
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// say emits mono 16-bit PCM with variable-sized ancillary chunks before data.
export function pitchWav(wav, factor) {
  if (
    wav.toString("ascii", 0, 4) !== "RIFF" ||
    wav.readUInt16LE(20) !== 1 ||
    wav.readUInt16LE(22) !== 1 ||
    wav.readUInt16LE(34) !== 16
  )
    throw Error("Unexpected PCM format");
  for (let i = 12; i + 8 <= wav.length;) {
    const size = wav.readUInt32LE(i + 4);
    if (wav.toString("ascii", i, i + 4) === "data") {
      const start = i + 8,
        count = size / 2,
        length = Math.round(count / factor);
      if (!Number.isInteger(count) || !count || start + size > wav.length)
        throw Error("Invalid PCM size");
      const result = Buffer.alloc(start + 2 * length);
      wav.copy(result, 0, 0, start);
      result.writeUInt32LE(result.length - 8, 4);
      result.writeUInt32LE(length * 2, i + 4);
      for (let j = 0; j < length; j++) {
        const x = j * factor,
          k = Math.floor(x),
          t = x - k;
        const a = wav.readInt16LE(start + k * 2),
          b = wav.readInt16LE(start + Math.min(k + 1, count - 1) * 2);
        result.writeInt16LE(Math.round(a + (b - a) * t), start + 2 * j);
      }
      return result;
    }
    i += 8 + size + (size % 2);
  }
  throw Error("No PCM data");
}
