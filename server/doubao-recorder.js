// Runs exclusively in the isolated, new reply tab during the requested read-aloud.
// Mix a single rendered output into a mono WAV. No microphone or system capture.
export function startRecorder() {
  const begin = performance.now();
  const connect = AudioNode.prototype.connect;
  const taps = new Map(),
    streams = [],
    contexts = [],
    samples = [];
  let tail = 0,
    sampleRate = 0,
    total = 0,
    last = 0,
    peak = 0,
    stopped = false,
    error = "",
    ended = false,
    media;
  let activeNode;
  function tap(node, ctx) {
    if (stopped || taps.has(node)) return;
    if (!sampleRate) sampleRate = ctx.sampleRate;
    if (sampleRate !== ctx.sampleRate || sampleRate > 96000) {
      error = "音频采样率变化，已停止";
      return;
    }
    const recorder = ctx.createScriptProcessor(2048, 1, 1);
    taps.set(node, recorder);
    recorder.onaudioprocess = (e) => {
      if (stopped || error || (activeNode && node !== activeNode)) return;
      const data = e.inputBuffer.getChannelData(0);
      let strength = 0;
      for (const x of data) strength = Math.max(strength, Math.abs(x));
      if (strength > 0.001) {
        activeNode = node;
        last = performance.now();
        tail = samples.length + 1;
        peak = Math.max(peak, strength);
      }
      if (!last) return;
      if (total > sampleRate * 300) {
        error = "单段配音超过五分钟";
        return;
      }
      const buf = new Int16Array(data.length);
      for (let i = 0; i < data.length; i++)
        buf[i] = Math.round(Math.max(-1, Math.min(1, data[i])) * 32767);
      samples.push(buf);
      total += buf.length;
    };
    connect.call(node, recorder);
    connect.call(recorder, ctx.destination);
  }
  AudioNode.prototype.connect = function (to, ...args) {
    const result = connect.call(this, to, ...args);
    if (to === this.context.destination && !media) tap(this, this.context);
    return result;
  };
  async function playing(e) {
    const el = e.target;
    if (!(el instanceof HTMLAudioElement) || media || taps.size || stopped)
      return;
    media = el;
    try {
      const stream = el.captureStream();
      streams.push(stream);
      const ctx = new AudioContext();
      contexts.push(ctx);
      tap(ctx.createMediaStreamSource(stream), ctx);
      await ctx.resume();
    } catch {
      error = "浏览器不支持保存此朗读音频";
    }
  }
  // Some read-aloud players use a detached Audio element. Its events never
  // bubble through document. Observe only the requested reply during playback.
  const originalPlay = HTMLMediaElement.prototype.play;
  const detached = new Set();
  HTMLMediaElement.prototype.play = function (...args) {
    if (this instanceof HTMLAudioElement && !this.isConnected) {
      this.addEventListener("playing", playing);
      this.addEventListener("ended", finish);
      detached.add(this);
    }
    return originalPlay.apply(this, args);
  };
  const finish = (e) => {
    if (e.target === media) ended = true;
  };
  document.addEventListener("playing", playing, true);
  document.addEventListener("ended", finish, true);
  return {
    status() {
      const now = performance.now();
      if (!last && now - begin > 75000)
        error = "未检测到可保存的豆包朗读，请查看任务窗口";
      const active = document.querySelector(
        '[aria-label*="停止朗读"],[aria-label*="暂停朗读"],[title*="停止朗读"],[title*="暂停朗读"]',
      );
      return {
        error,
        done:
          !!last &&
          (media
            ? (ended || media.ended) && now - last > 250
            : !active && now - last > 3200),
      };
    },
    wav() {
      if (peak < 0.008 || total < sampleRate * 0.12) return null;
      samples.length = Math.min(samples.length, tail + 3);
      total = samples.reduce((n, c) => n + c.length, 0);
      const bytes = new Uint8Array(44 + total * 2),
        view = new DataView(bytes.buffer);
      const write = (i, s) => bytes.set(new TextEncoder().encode(s), i);
      write(0, "RIFF");
      view.setUint32(4, bytes.length - 8, true);
      write(8, "WAVEfmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      write(36, "data");
      view.setUint32(40, total * 2, true);
      let pos = 44;
      for (const chunk of samples) {
        bytes.set(new Uint8Array(chunk.buffer), pos);
        pos += chunk.byteLength;
      }
      let out = "";
      for (let i = 0; i < bytes.length; i += 24576)
        out += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)));
      return out;
    },
    stop() {
      stopped = true;
      AudioNode.prototype.connect = connect;
      HTMLMediaElement.prototype.play = originalPlay;
      for (const el of detached) {
        el.removeEventListener("playing", playing);
        el.removeEventListener("ended", finish);
      }
      document.removeEventListener("playing", playing, true);
      document.removeEventListener("ended", finish, true);
      for (const [n, r] of taps) {
        try {
          n.disconnect(r);
        } catch {}
        r.disconnect();
        r.onaudioprocess = null;
      }
      streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
      contexts.forEach((c) => c.close());
      samples.length = 0;
    },
  };
}
