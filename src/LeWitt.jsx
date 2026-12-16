import React, { useLayoutEffect, useRef, useState, useCallback } from "react";

// Browser adaptation of 21st's LeWitt Lines, drawn in the destination panel.
// https://21st.dev/@21st/components/lewitt-line-instructions
const paper = "#f2eee3",
  ink = "#1c1c1c",
  red = "#d7263d";
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 3;

// Intersect each parallel ruling with its quadrant. Alternate drawing from
// opposite ends, as in the reference. Coordinates are in CSS pixels.
function rules(w, h, spacing) {
  const rows = [];
  for (let q = 0; q < 4; q++) {
    const span = q === 0 ? w : q === 1 ? h : w + h;
    const count = Math.ceil(span / (spacing * (q < 2 ? 1 : Math.SQRT2)));
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count,
        k = u * span;
      let x = k,
        y = 0,
        a = k,
        b = h;
      if (q === 1) {
        x = 0;
        a = w;
        y = b = k;
      }
      if (q >= 2) {
        x = Math.max(0, k - h);
        y = k - x;
        a = Math.min(w, k);
        b = k - a;
        if (q === 3) {
          y = h - y;
          b = h - b;
        }
      }
      if (i % 2) {
        [x, a] = [a, x];
        [y, b] = [b, y];
      }
      rows.push({
        q,
        x,
        y,
        a,
        b,
        delay: q * 0.155 + u * 0.25 + (i % 3) * 0.013,
      });
    }
  }
  return rows;
}

function drawing(canvas, ctx, title, caption) {
  const W = canvas.clientWidth,
    H = canvas.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.scale(dpr, dpr);
  const pad = Math.min(W * 0.05, H * 0.075),
    gap = Math.max(3, pad * 0.16);
  const foot = Math.min(36, H * 0.09);
  const w = (W - 2 * pad - gap) / 2,
    h = (H - 2 * pad - foot - gap) / 2;
  if (w < 2 || h < 2) return () => {};
  const spacing = Math.max(3.6, Math.min(8, W / 155));
  const rows = rules(w, h, spacing);
  if (W < 480 && ["LIST VIEW", "GRID VIEW", "CANVAS"].includes(caption))
    title = title.slice(-2);
  const label = Array.from(title);
  const word = label.length > 9 ? label.slice(0, 8).join("") + "…" : title;
  const font = '900 100px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
  ctx.font = font;
  const size = Math.min(
    h * 0.74,
    (w * 1.68 * 100) / Math.max(1, ctx.measureText(word).width),
  );
  const titleFont = font.replace("100px", size + "px");
  ctx.font = titleFont;
  const metrics = ctx.measureText(word);
  const baseline =
    pad +
    h +
    gap / 2 +
    (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
  const mark = Math.min(17, foot * 0.64);
  const legend = rules(mark * 0.44, mark * 0.44, 2.35);
  return (progress) => {
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);

    ctx.lineWidth = Math.max(0.95, spacing * 0.245);
    for (const { q, x, y, a, b, delay } of rows) {
      const t = ease((progress - delay) / 0.26);
      if (!t) continue;
      const left = pad + (q % 2) * (w + gap),
        top = pad + (q >> 1) * (h + gap);
      const X = left + x + (a - x) * t,
        Y = top + y + (b - y) * t;
      ctx.fillStyle = ctx.strokeStyle = q === 3 ? red : ink;
      ctx.beginPath();
      ctx.moveTo(left + x, top + y);
      ctx.lineTo(X, Y);
      ctx.stroke();
      if (t < 0.994) {
        ctx.beginPath();
        ctx.arc(X, Y, ctx.lineWidth * 1.12, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    ctx.fillStyle = paper;
    ctx.textAlign = "center";
    ctx.font = titleFont;
    ctx.fillText(word, W / 2, baseline);
    if (foot < 13) return;
    const y = H - pad - foot * 0.22;
    ctx.lineWidth = 1.15;
    for (const { q, x, y: dy, a, b } of legend) {
      const left = pad + (q % 2) * mark * 0.58,
        top = y - mark / 2 + (q >> 1) * mark * 0.58;
      ctx.strokeStyle = q === 3 ? red : ink;
      ctx.beginPath();
      ctx.moveTo(left + x, top + dy);
      ctx.lineTo(left + a, top + b);
      ctx.stroke();
    }
    ctx.textAlign = "left";
    ctx.fillStyle = ink;
    ctx.font = "600 " + Math.min(12, foot * 0.48) + "px ui-monospace,monospace";
    const line = "FRAMEFLOW  /  " + caption;
    ctx.fillText(
      line.slice(0, Math.ceil(line.length * clamp(progress * 1.6))),
      pad + mark + 10,
      y + mark * 0.23,
      W - 2 * pad - mark - 10,
    );
  };
}

export function LeWitt({
  title,
  caption,
  pending = false,
  onDone,
  full = false,
}) {
  const ref = useRef(),
    waiting = useRef(pending),
    resume = useRef(null);
  useLayoutEffect(() => {
    waiting.current = pending;
    if (!pending) resume.current?.();
  }, [pending]);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx || motion.matches || document.hidden) {
      onDone();
      return;
    }
    const duration = full ? 980 : 800;
    let render = drawing(canvas, ctx, title, caption);
    let raf,
      exit,
      lastProgress = -1;
    const start = performance.now();
    function frame(now) {
      const elapsed = Math.max(0, now - start);
      const progress = clamp(0.07 + elapsed / (duration * 0.67));
      if (lastProgress !== progress) {
        render(progress);
        // Ease from the workspace charcoal into the reference paper tone.
        if (elapsed < 110) {
          ctx.fillStyle = "rgba(11,14,15," + (1 - elapsed / 110) ** 2 + ")";
          ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
        }
      }
      lastProgress = progress;
      if (!waiting.current && elapsed >= duration * 0.79) exit ??= now;
      const fade = exit == null ? 0 : clamp((now - exit) / (duration * 0.21));
      canvas.style.opacity = String(1 - fade);
      if (fade >= 1) return onDone();
      if (progress === 1 && waiting.current) {
        resume.current = () => {
          resume.current = null;
          raf = requestAnimationFrame(frame);
        };
      } else raf = requestAnimationFrame(frame);
    }
    frame(start);
    const resize = new ResizeObserver(() => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (
        canvas.width === Math.round(canvas.clientWidth * dpr) &&
        canvas.height === Math.round(canvas.clientHeight * dpr)
      )
        return;
      render = drawing(canvas, ctx, title, caption);
      render(lastProgress);
    });
    resize.observe(canvas);
    const skip = () => {
      if (!waiting.current) onDone();
    };
    const reduce = () => {
      if (motion.matches) onDone();
    };
    listenForSkip(true);
    function listenForSkip(active) {
      const listen = active ? "addEventListener" : "removeEventListener";
      motion[listen]("change", reduce);
      for (const name of ["pointerdown", "keydown", "wheel", "dragenter"])
        window[listen](name, skip, true);
    }
    return () => {
      resume.current = null;
      cancelAnimationFrame(raf);
      resize.disconnect();
      listenForSkip(false);
    };
  }, [title, caption, onDone, full]);
  return (
    <canvas
      className={"ff-lewitt" + (full ? " ff-lewitt-full" : "")}
      ref={ref}
      aria-hidden="true"
    />
  );
}

const views = {
  list: ["分镜列表", "LIST VIEW"],
  grid: ["分镜宫格", "GRID VIEW"],
  canvas: ["无限画布", "CANVAS"],
  flow: ["短剧工作流", "WORKFLOW"],
};
export function ViewTransition({ mode, timeline, scene }) {
  const previous = useRef({ mode, timeline, id: scene.id });
  const [cue, setCue] = useState(null);
  useLayoutEffect(() => {
    const prev = previous.current;
    previous.current = { mode, timeline, id: scene.id };
    if (
      prev.mode === mode &&
      prev.timeline === timeline &&
      prev.id === scene.id
    )
      return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const [title, caption] =
      prev.id !== scene.id
        ? [scene.title || "切换场次", "SCENE"]
        : timeline && !prev.timeline
          ? ["时间线", "TIMELINE"]
          : views[mode];
    setCue({ title, caption });
  }, [mode, timeline, scene.id, scene.title]);
  const clear = useCallback(() => setCue(null), []);
  return cue && <LeWitt {...cue} onDone={clear} />;
}
