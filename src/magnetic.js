// Interactive adaptation of https://21st.dev/@21st/components/magnetic-button
// Only decorate real controls. The browser still owns activation and focus.
import "./magnetic.css";

const prominent =
  ".primary, .ff-launch button, .ff-export, .ff-banner button:first-of-type";
const exclude =
  "[draggable=true], .ff-track, .ff-mini, .ff-mark, .ff-face, .ff-opening, article, [inert]";
const clamp = (n, limit) => Math.min(limit, Math.max(-limit, n));

function control(target) {
  const button = target.closest?.('button:enabled:not([aria-disabled="true"])');
  return button && !button.closest(exclude) ? button : null;
}

export function installMagneticButtons() {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const timers = new Map();
  let active, origin, frame, pointer;
  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    pointer = null;
    if (!active) return;
    active.style.removeProperty("--pull-x");
    active.style.removeProperty("--pull-y");
    delete active.dataset.ffPull;
    active = null;
  }
  function follow() {
    frame = 0;
    const { target, clientX, clientY } = pointer;
    pointer = null;
    const b = control(target);
    if (b !== active) {
      reset();
      if (!b || !b.isConnected) return;
      active = b;
      origin = b.getBoundingClientRect();
      b.dataset.ffPull = b.matches(prominent) ? "main" : "tool";
    }
    if (!b) return;
    const large = b.dataset.ffPull === "main";
    const x = clamp(
      (clientX - origin.left - origin.width / 2) * 0.135,
      large ? 6 : 1.8,
    );
    const y = clamp(
      (clientY - origin.top - origin.height / 2) * 0.2,
      large ? 3.5 : 1.5,
    );
    b.style.setProperty("--pull-x", x.toFixed(2) + "px");
    b.style.setProperty("--pull-y", y.toFixed(2) + "px");
  }
  function move(e) {
    if (motion.matches || e.pointerType !== "mouse" || e.buttons) return;
    if (!active && !e.target.closest?.("button")) return;
    pointer = e;
    if (!frame) frame = requestAnimationFrame(follow);
  }

  function finish(b) {
    clearTimeout(timers.get(b));
    timers.delete(b);
    delete b.dataset.ffHit;
    b.style.removeProperty("--hit-x");
    b.style.removeProperty("--hit-y");
  }
  function pulse(e) {
    const b = control(e.target);
    if (!b || motion.matches || e.button !== 0) return;
    if (timers.has(b)) finish(b);
    const rect = b.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = e.detail ? e.clientX - rect.left : rect.width / 2;
    const y = e.detail ? e.clientY - rect.top : rect.height / 2;
    b.style.setProperty("--hit-x", (100 * x) / rect.width + "%");
    b.style.setProperty("--hit-y", (100 * y) / rect.height + "%");
    b.dataset.ffHit = b.matches(prominent) ? "main" : "tool";
    timers.set(
      b,
      setTimeout(() => finish(b), 600),
    );
  }
  function clear() {
    reset();
    timers.forEach((_, b) => finish(b));
  }
  const listen = (target, event, fn) =>
    target.addEventListener(event, fn, {
      passive: true,
      capture: true,
      signal: controller.signal,
    });
  listen(document, "pointermove", move);
  listen(document, "pointerout", (e) => {
    // A quick pass can leave the button before its first animation frame.
    if ((active || frame) && !active?.contains(e.relatedTarget)) reset();
  });
  listen(document, "click", pulse);
  listen(document, "focusin", (e) => {
    if (active && !active.contains(e.target)) reset();
  });
  listen(document, "scroll", reset);
  listen(document, "dragstart", reset);
  listen(document, "pointercancel", reset);
  listen(window, "resize", reset);
  listen(window, "blur", reset);
  listen(motion, "change", clear);
  return () => {
    controller.abort();
    clear();
  };
}
