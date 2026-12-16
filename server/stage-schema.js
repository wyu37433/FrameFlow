import { z } from "zod";
import { motions, moods } from "./performance.js";
const id = z.union([z.uuid(), z.literal("")]);
const point = z.object({ x: z.number().finite(), y: z.number().finite() });
const cue = z.object({
  id: z.uuid(),
  role: id,
  text: z.string().max(500),
  source: z.enum(["role", "local", "asset", "mute"]),
  recordedWith: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  audio: id,
  voice: z.string().max(120),
  rate: z.union([z.literal(0), z.int().min(90).max(300)]),
  gain: z.int().min(0).max(150),
  motion: z.enum(motions),
  mood: z.enum(moods),
  action: z.string().max(200),
  expression: z.string().max(200),
  intensity: z.int().min(0).max(100),
  pause: z.int().min(0).max(4000),
  off: z.array(z.enum(["voice", "move", "face"])).max(3),
});
export const stageSchema = z.object({
  lines: z
    .array(cue)
    .min(1)
    .max(16)
    .refine((rows) => new Set(rows.map((c) => c.id)).size === rows.length),
  positions: z
    .partialRecord(z.enum(["line", "voice", "move", "face", "output"]), point)
    .optional(),
  pos: point.optional(),
  live: z
    .object({
      video: z.uuid(),
      audio: z.uuid(),
      key: z.string().length(16),
      voiceKey: z.string().length(16),
    })
    .optional(),
  result: z
    .object({
      video: z.uuid(),
      audio: z.uuid(),
      seconds: z.number().positive().max(125),
      key: z.string().regex(/^[a-f0-9]{16}$/),
      promptId: z.uuid(),
    })
    .optional(),
});
