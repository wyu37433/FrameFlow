import studio from "./cues.json";
import pointer from "./pointer.json";
import foley from "./foley.json";

const packs = {
  pointer: { cues: pointer },
  studio: { cues: { ...studio, switch: studio.next, ready: studio.set } },
  foley: { cues: foley },
};

const key = "frameflow.sound.v1";
const listeners = new Set();
const voices = new Set();
const important = new Set([
  "link",
  "ready",
  "add",
  "set",
  "remove",
  "spread",
  "undo",
  "redo",
]);
function read() {
  let s;
  try {
    s = JSON.parse(localStorage.getItem(key));
  } catch {}
  return {
    volume:
      Number.isInteger(s?.volume) && s.volume > 0 && s.volume <= 100
        ? s.volume
        : 42,
    pack: s?.pack === "studio" ? "studio" : "foley",
    muted: s?.muted === true,
    focus: s?.focus === true,
    movement:
      Number.isInteger(s?.movement) && s.movement >= 0 && s.movement <= 100
        ? s.movement
        : 60,
    trail: s?.trail !== false,
  };
}
let settings = read();
export const getSound = () => settings;
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
let context,
  master,
  serial = 0;
let last = "",
  lastTime = -Infinity;
function download(id) {
  const bank = packs[id];
  return (bank.bytes ??= fetch("/sound/" + id + ".wav")
    .then((r) => {
      if (!r.ok) throw Error("sound");
      return r.arrayBuffer();
    })
    .catch(() => {
      bank.bytes = undefined;
      return null;
    }));
}
if (!settings.muted) {
  download(settings.pack);
  download("pointer");
}
function decode(id) {
  const bank = packs[id];
  bank.decoding ??= download(id)
    .then((data) => {
      if (!data) throw Error("sound");
      return context.decodeAudioData(data);
    })
    .catch(() => {
      bank.bytes = bank.decoding = undefined;
      return null;
    });
  return bank.decoding;
}
export function unlock() {
  if (settings.muted || document.hidden) return;
  try {
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      context = new Audio({ latencyHint: "interactive" });
      master = context.createGain();
      master.gain.value = settings.volume / 100;
      master.connect(context.destination);
    }
    if (context.state !== "running") context.resume().catch(() => {});
    decode(settings.pack);
    decode("pointer");
  } catch {
    /* Audio is optional even on devices without Web Audio. */
  }
}
function fade(voice) {
  if (voice.ending) return;
  voice.ending = true;
  const t = context.currentTime;
  voice.node.gain.setTargetAtTime(0, t, 0.005);
  voice.source.stop(t + 0.025);
  voices.delete(voice);
}
export function hush() {
  serial++;
  stopMotion();
  voices.forEach(fade);
}
function update(next) {
  const changed = settings.pack !== next.pack;
  settings = next;
  if (changed || settings.muted || settings.focus) hush();
  if (changed) last = "";
  if (!settings.movement) stopMotion();
  if (master)
    master.gain.setTargetAtTime(
      settings.muted ? 0 : settings.volume / 100,
      context.currentTime,
      0.01,
    );
  listeners.forEach((fn) => fn());
}
export function configure(patch) {
  update({ ...settings, ...patch });
  try {
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {}
  if (!settings.muted) unlock();
}
function occupied() {
  return (
    document.hidden ||
    !!document.querySelector(".player") ||
    [...document.querySelectorAll("video,audio")].some(
      (el) => !el.paused && !el.muted && el.volume,
    )
  );
}
let actions = 0;
export const actionCount = () => actions;
const motionCues = new Set([
  "scroll",
  "step",
  "pan",
  "zoomIn",
  "zoomOut",
  "glide",
  "drag",
]);
const panAt = (x) =>
  Math.max(-0.32, Math.min(0.32, (x / Math.max(1, innerWidth) - 0.5) * 0.64));
export async function sound(
  name,
  { x, offset = 0, demo = false, rate = 1, tap = false } = {},
) {
  const moving = motionCues.has(name);
  if ((!moving && name !== "hover") || demo) actions++;
  if (moving && !demo && !settings.movement) return;
  if (
    settings.muted ||
    occupied() ||
    (settings.focus && !demo && !important.has(name))
  )
    return;
  const started = performance.now();
  if (
    !demo &&
    name !== "hover" &&
    name !== "click" &&
    name === last &&
    started - lastTime <
      (name === "orbit"
        ? 500
        : ["field", "key", "step", "touch"].includes(name)
          ? 28
          : 85)
  )
    return;
  last = name;
  lastTime = started;
  const token = serial;
  unlock();
  const { cues, decoding } =
    packs[Object.hasOwn(pointer, name) ? "pointer" : settings.pack];
  if (!context || !decoding || !cues[name]) return;
  try {
    const buffer = await decoding;
    const delay = (performance.now() - started) / 1000;
    if (
      !buffer ||
      token !== serial ||
      occupied() ||
      settings.muted ||
      (!demo && name !== "intro" && delay > 0.22) ||
      context.state === "closed"
    )
      return;
    // No delayed hover sounds on the first gesture if autoplay was blocked.
    if (name === "hover" && context.state !== "running") return;
    if (name === "intro") offset += delay;
    const [start, duration] = cues[name];
    if (offset >= duration) return;
    const source = context.createBufferSource(),
      node = context.createGain();
    const voice = { source, node, name };
    voices.forEach((v) => {
      if (
        v.name === name ||
        (v.name === "lift" && ["land", "link"].includes(name))
      )
        fade(v);
    });
    if (voices.size >= 3) fade(voices.values().next().value);
    voices.add(voice);
    source.buffer = buffer;
    source.playbackRate.value = rate;
    node.gain.value =
      name === "hover"
        ? 1.85
        : tap
          ? 0.98
          : moving && !demo
            ? settings.movement / 85
            : 1;
    source.connect(node);
    if (Number.isFinite(x) && context.createStereoPanner) {
      const pan = context.createStereoPanner();
      pan.pan.value = panAt(x);
      node.connect(pan).connect(master);
    } else node.connect(master);
    if (offset > 0) {
      node.gain.value = 0;
      node.gain.linearRampToValueAtTime(1, context.currentTime + 0.028);
    }
    source.onended = () => {
      voices.delete(voice);
      source.disconnect();
      node.disconnect();
    };
    const span = ["glide", "drag"].includes(name) ? 0.55 : duration - offset;
    if (span < duration && moving) {
      const t = context.currentTime;
      node.gain.setValueAtTime(0, t);
      node.gain.linearRampToValueAtTime(
        demo ? 0.62 : settings.movement / 100,
        t + 0.09,
      );
      node.gain.linearRampToValueAtTime(0, t + span);
    }
    source.start(0, start + offset, span);
  } catch {
    /* Device changes must never interrupt editing. */
  }
}
window.addEventListener("storage", (e) => {
  if (e.key === key || e.key === null) update(read());
});
for (const event of ["pointerdown", "keydown", "touchend"])
  window.addEventListener(
    event,
    () => {
      if (!packs[settings.pack].decoding || context?.state !== "running")
        unlock();
    },
    { capture: true, passive: true },
  );
document.addEventListener(
  "play",
  (e) => {
    if (!e.target.muted) hush();
  },
  true,
);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hush();
});
window.addEventListener("pagehide", hush);

// Use a single loop, with a short release after the last pointer sample.
// The two textures have periodic boundaries in the source WAV.
let motion,
  motionEnd,
  motionRequest = 0;
export function stopMotion() {
  ++motionRequest;
  clearTimeout(motionEnd);
  if (motion) {
    fade(motion);
    motion = null;
  }
}
export async function moveSound(name, speed, x) {
  if (
    settings.muted ||
    settings.focus ||
    !settings.movement ||
    context?.state !== "running"
  )
    return;
  const request = ++motionRequest;
  try {
    const buffer = await decode("pointer");
    if (!buffer || request !== motionRequest) return;
    if (!motion || motion.name !== name) {
      if (occupied()) return;
      stopMotion();
      const source = context.createBufferSource(),
        node = context.createGain();
      const pan = context.createStereoPanner?.();
      const [start, length] = pointer[name];
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = start;
      source.loopEnd = start + length;
      node.gain.value = 0;
      source.connect(node);
      if (pan) node.connect(pan).connect(master);
      else node.connect(master);
      source.onended = () => {
        source.disconnect();
        node.disconnect();
        pan?.disconnect();
      };
      source.start(0, start);
      motion = { source, node, pan, name };
    }
    const t = context.currentTime,
      amount = Math.min(1, Math.sqrt(speed / 1.8));
    const gain =
      ((0.14 + 0.69 * amount) *
        (name === "drag" ? 1.18 : 0.88) *
        settings.movement) /
      100;
    motion.node.gain.setTargetAtTime(gain, t, 0.02);
    motion.source.playbackRate.setTargetAtTime(0.72 + 0.62 * amount, t, 0.045);
    motion.pan?.pan.setTargetAtTime(panAt(x), t, 0.035);
    clearTimeout(motionEnd);
    motionEnd = setTimeout(stopMotion, 84);
  } catch {
    stopMotion();
  }
}
