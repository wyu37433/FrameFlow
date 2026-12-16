import { actionCount, moveSound, sound, stopMotion } from "./audio";
import { pointerLight } from "./pointerLight";

const quiet = ".ff-opening, .player, audio, video, [inert]";
const buttons =
  "button, a[href], summary, [role=button], [role=tab], [role=option], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=switch], [role=radio], [role=checkbox], .item .media";
const controls =
  buttons +
  ", option, input, textarea, select, label, [contenteditable=true], [draggable=true], [data-pick], [data-shot], .react-flow__handle, .react-flow__node";
const disabled = ":disabled, [aria-disabled=true], [inert]";
function control(target) {
  const el = target.closest(controls);
  const item = el?.matches("label") ? el.control : el;
  return item && !item.closest(disabled) ? item : null;
}
const field = "input,select,textarea,[contenteditable=true]";

export function installFeedback() {
  const ac = new AbortController();
  const light = pointerLight();
  const listen = (name, fn) =>
    window.addEventListener(name, fn, {
      capture: true,
      passive: true,
      signal: ac.signal,
    });
  const skip = (e) => document.hidden || !!e.target.closest?.(quiet);
  const at = (e) => ({
    x: e.detail === 0 && e.type === "click" ? undefined : e.clientX,
  });
  // Allow the editor's own cues (link, delete, undo, etc.) to claim this gesture.
  function fallback(count, name, e) {
    const position = at(e);
    setTimeout(() => {
      if (!ac.signal.aborted && actionCount() === count) sound(name, position);
    }, 0);
  }
  let hovered,
    press,
    last,
    end,
    frame,
    nativeDrag,
    wheelAt = -Infinity,
    stepAt = -Infinity;
  function clear() {
    hovered = press = end = nativeDrag = last = null;
    cancelAnimationFrame(frame);
    frame = 0;
    stopMotion();
    light.clear();
  }
  listen("pointerdown", (e) => {
    end = null;
    if (skip(e) || !e.isPrimary) return;
    stopMotion();
    last = { x: e.clientX, y: e.clientY, t: performance.now() };
    press = {
      ...last,
      id: e.pointerId,
      actions: actionCount(),
      range: !!e.target.closest("input[type=range]"),
      pan: !!e.target.closest(".react-flow__pane, .surface"),
      quiet: !!e.target.closest(
        ".ff-audio,button:not([draggable=true]), summary, a[href], option, select",
      ),
      moving: false,
    };
  });
  // Layout changes alone must not trigger hover feedback (e.g. a batch import).
  function hover(e) {
    const item = control(e.target);
    if (hovered === item) return;
    hovered = item;
    if (!item) return;
    // De-duplicate by the actual control (including icon and label), never by time.
    sound("hover", at(e));
  }
  function sample(e, drag = false) {
    const x = e.clientX,
      y = e.clientY;
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame((t) => {
      frame = 0;
      const prior = last;
      last = { x, y, t };
      if (!prior) return;
      const d = Math.hypot(x - prior.x, y - prior.y);
      if (d < 0.6) return;
      const speed = d / Math.max(8, Math.min(66, t - prior.t));
      moveSound(drag ? "drag" : "glide", speed, x);
    });
  }
  listen("pointermove", (e) => {
    if (!e.isPrimary) return;
    if (skip(e)) {
      hovered = null;
      return;
    }
    const d = press?.id === e.pointerId ? press : null;
    if (!d && e.pointerType !== "mouse") return;
    if (!d && !e.buttons) {
      hover(e);
      light.move(e);
    }
    if (d?.quiet || d?.range) return;
    if (!d && hovered?.matches(buttons + ", option, input, select, textarea")) {
      cancelAnimationFrame(frame);
      frame = 0;
      last = null;
      stopMotion();
      return;
    }
    if (d && !d.moving) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      d.moving = true;
      fallback(actionCount(), d.pan ? "pan" : "lift", e);
    }
    if (navigator.userActivation?.hasBeenActive) sample(e, !!d);
  });
  listen("pointerup", (e) => {
    if (press?.id !== e.pointerId) return;
    const d = press;
    press = null;
    end = { ...d, t: performance.now() };
    if (e.target.matches("option:enabled") && e.button === 0) {
      // DOM pickers can close without emitting click/change when reselecting a value.
      sound("click", { ...at(e), tap: true });
      light.click(e);
      end.option = e.target;
    }
    if (d.moving) {
      cancelAnimationFrame(frame);
      frame = 0;
      stopMotion();
      fallback(actionCount(), "land", e);
    }
  });
  listen("click", (e) => {
    const prev = end;
    end = null;
    if (skip(e) || !e.isTrusted || e.button !== 0) return;
    const direct = e.detail > 0 && prev && performance.now() - prev.t < 420;
    if (direct && (prev.moving || prev.option)) return;
    const el = e.target;
    // Clicking a label synthesizes a second click on its associated control.
    if (el.closest("label")?.control && !el.closest(field + ",button,a"))
      return;
    if (el.closest(disabled)) return;
    const item = control(el);
    if (e.detail > 0) light.click(e);
    // Capture the tap before React opens a dialog, navigates away or removes the button.
    if (item?.matches(buttons)) {
      if (!item.closest(".ff-speaker,[data-demo-click]"))
        sound("click", { ...at(e), tap: true });
      const name = item.getAttribute("aria-label") || "";
      if (name.endsWith("放大") || name.endsWith("缩小"))
        sound(name.endsWith("放大") ? "zoomIn" : "zoomOut", at(e));
      return;
    }
    if (direct && prev.actions !== actionCount()) return;
    if (
      el.closest(
        "input[type=checkbox],input[type=radio],input[type=range],option",
      )
    )
      return;
    const cue = el.closest(field) ? "field" : "click";
    fallback(actionCount(), cue, e);
  });
  listen("contextmenu", (e) => {
    if (!skip(e)) fallback(actionCount(), "menu", e);
  });
  listen("input", (e) => {
    const el = e.target;
    if (!e.isTrusted || skip(e) || el.closest(".ff-audio")) return;
    if (el.matches("[type=checkbox],[type=radio]"))
      fallback(actionCount(), el.checked ? "check" : "uncheck", e);
    else if (el.matches("select")) {
      if (
        end?.option?.closest("select") === el &&
        performance.now() - end.t < 160
      )
        return;
      fallback(actionCount(), "check", e);
    } else if (el.matches("[type=range]")) {
      const t = performance.now();
      if (t - stepAt > 58) {
        stepAt = t;
        sound("step", {
          rate:
            0.86 +
            (0.34 * (+el.value - Number(el.min))) /
              Math.max(1, Number(el.max || 100) - Number(el.min)),
        });
      }
    } else if (
      el.matches(field) &&
      !["password", "file", "hidden"].includes(el.type) &&
      !e.isComposing
    )
      sound("key");
  });
  listen("keydown", (e) => {
    if (e.repeat || skip(e) || e.target.closest(field + ",.ff-audio")) return;
    if (
      [
        "Tab",
        "Escape",
        "Delete",
        "Backspace",
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        "Home",
        "End",
        "0",
        ".",
        "h",
        "v",
        "n",
        "?",
      ].includes(e.key) ||
      ((e.ctrlKey || e.metaKey) && /^[azcyvx]$/i.test(e.key))
    )
      fallback(actionCount(), "key", e);
  });
  listen("wheel", (e) => {
    if (
      skip(e) ||
      !(e.deltaY || e.deltaX) ||
      !navigator.userActivation?.hasBeenActive
    )
      return;
    const t = performance.now();
    if (t - wheelAt < 116) return;
    wheelAt = t;
    const canvas = e.target.closest(".canvas"),
      flow = e.target.closest(".react-flow") && !e.target.closest(".nowheel");
    const zoom =
      flow ||
      (canvas &&
        !e.target.closest("textarea,.ff-context") &&
        (e.ctrlKey ||
          e.metaKey ||
          (!canvas.hasAttribute("data-pan-wheel") &&
            Math.abs(e.deltaY) >= 80 &&
            !e.deltaX &&
            !e.shiftKey)));
    sound(
      zoom && e.deltaY
        ? e.deltaY < 0
          ? "zoomIn"
          : "zoomOut"
        : canvas
          ? "pan"
          : "scroll",
      at(e),
    );
  });
  listen("dragstart", (e) => {
    if (skip(e)) return;
    nativeDrag = true;
    if (!press?.moving) fallback(actionCount(), "lift", e);
    press = null;
  });
  listen("dragover", (e) => {
    if (!skip(e)) sample(e, true);
  });
  listen("drop", (e) => {
    nativeDrag = false;
    stopMotion();
    if (!skip(e)) fallback(actionCount(), "land", e);
  });
  listen("dragend", (e) => {
    if (nativeDrag) fallback(actionCount(), "shut", e);
    clear();
  });
  listen("pointercancel", () => {
    if (!nativeDrag) clear();
  });
  listen("pointerout", (e) => {
    if (!e.relatedTarget && !press && !nativeDrag) clear();
  });
  listen("blur", (e) => {
    if (e.target === window) clear();
  });
  listen("visibilitychange", clear);
  return () => {
    ac.abort();
    clear();
  };
}
