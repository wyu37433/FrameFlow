// Motion: React Bits Glow Cursor. Click: independent adaptation of Jatin Yadav's
// https://21st.dev/@jatin-yadav05/components/click-trigger-particles
// Use transient, non-interactive decorations so the editor keeps its native cursor.
import { getSound } from "./audio";

export function pointerLight() {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const active = new Set();
  let last,
    lastTime = -Infinity;
  function allowed(e) {
    return (
      getSound().trail &&
      !reduced.matches &&
      !getSound().focus &&
      !document.querySelector(".player") &&
      !e.target.closest("input,textarea,[contenteditable=true],.wf-player")
    );
  }
  function add(e, kind, x, y) {
    const node = document.createElement("div");
    node.setAttribute("aria-hidden", "true");
    node.className = "ff-pointer-light " + kind;
    node.style.left = x + "px";
    node.style.top = y + "px";
    (e.target.closest("dialog") || document.body).append(node);
    active.add(node);
    const remove = () => {
      node.remove();
      active.delete(node);
    };
    if (kind === "ff-afterglow")
      node.addEventListener("animationend", remove, { once: true });
    setTimeout(remove, 520);
    return node;
  }
  return {
    move(e) {
      const now = performance.now();
      if (now - lastTime < 24 || !allowed(e)) return;
      const prev = last;
      last = { x: e.clientX, y: e.clientY };
      const elapsed = now - lastTime;
      lastTime = now;
      if (!prev || elapsed > 140) return;
      const d = Math.hypot(last.x - prev.x, last.y - prev.y);
      if (d < 3 || d > 230) return;
      const ray = add(
        e,
        "ff-afterglow",
        (last.x + prev.x) / 2,
        (last.y + prev.y) / 2,
      );
      ray.style.setProperty(
        "--angle",
        Math.atan2(last.y - prev.y, last.x - prev.x) + "rad",
      );
      ray.style.width = Math.min(d + 12, 76) + "px";
    },
    click(e) {
      if (!allowed(e)) return;
      const burst = add(e, "ff-particles", e.clientX, e.clientY);
      const phase = Math.random() * Math.PI;
      // Stagger two radii so a fast double-click doesn't paint a solid circle.
      for (let i = 0; i < 12; i++) {
        const theta = phase + ((i + Math.random() * 0.3) * Math.PI) / 6;
        const travel = (i % 2 ? 17 : 28) + Math.random() * 10;
        const dot = document.createElement("i");
        dot.style.setProperty("--dx", Math.cos(theta) * travel + "px");
        dot.style.setProperty("--dy", Math.sin(theta) * travel + "px");
        dot.style.setProperty("--size", (i % 3 === 0 ? 3.8 : 2.6) + "px");
        dot.style.animationDuration = 310 + Math.random() * 155 + "ms";
        burst.append(dot);
      }
      // A menu action may close or replace its dialog in the same event.
      requestAnimationFrame(() => {
        if (!active.has(burst)) return;
        const layer =
          document
            .elementFromPoint(e.clientX, e.clientY)
            ?.closest("dialog[open]") || document.body;
        if (burst.parentNode !== layer) layer.append(burst);
      });
    },
    clear() {
      active.forEach((n) => n.remove());
      active.clear();
      last = null;
    },
  };
}
