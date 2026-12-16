import { people } from "../server/presets.js";
import { installedVoices, synthesize } from "../server/voice.js";
import { writeFile } from "node:fs/promises";
const voices = installedVoices(true);
for (const { id, line: text, voice, rate } of people) {
  const { wav } = await synthesize(voices, { text, voice, rate });
  await writeFile("public/presets/" + id + ".wav", wav);
  console.log(id, wav.length);
}
