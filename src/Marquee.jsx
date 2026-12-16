import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Video,
  Check,
  X,
  Copy,
  Trash2,
  Plus,
  MessagesSquare,
  CheckCheck,
} from "lucide-react";
import { Button as B } from "./shared";
import { sound } from "./sound/audio";
import "./marquee.css";

// Interactive adaptation of 21st's Marquee Select Files.
export const modifier = (e) => e.shiftKey || e.ctrlKey || e.metaKey;
const clamp = (n, max) => Math.max(0, Math.min(n, max));

export function useMarquee(
  ids,
  scope,
  { limit = Infinity, initial = 0, dragHandle } = {},
) {
  const [picked, set] = useState(
    () =>
      new Set(
        Array.isArray(initial)
          ? initial.filter((id) => ids.includes(id)).slice(0, limit)
          : ids.slice(0, initial),
      ),
  );
  const prevScope = useRef(scope);
  const [box, draw] = useState(null);
  const drag = useRef(null);
  const zone = useRef(null);
  const keys = ids.join(",");
  // Never carry a selection into a different scene, query or asset filter.
  useLayoutEffect(() => {
    if (prevScope.current === scope) return;
    prevScope.current = scope;
    set(new Set());
    drag.current = null;
    draw(null);
  }, [scope]);
  useLayoutEffect(() => {
    const valid = new Set(ids);
    if (drag.current) {
      drag.current = null;
      draw(null);
    }
    set((old) =>
      [...old].every((id) => valid.has(id))
        ? old
        : new Set([...old].filter((id) => valid.has(id))),
    );
  }, [keys]);

  function clear() {
    drag.current = null;
    draw(null);
    set(new Set());
  }
  function toggle(id) {
    set((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else if (next.size < limit) next.add(id);
      return next;
    });
    sound("touch");
  }
  function cancel() {
    if (!drag.current) return;
    set(drag.current.before);
    drag.current = null;
    draw(null);
  }
  useEffect(() => {
    const key = (e) => {
      const node = zone.current;
      if (node && drag.current && e.key === "Escape") {
        e.preventDefault();
        cancel();
        return;
      }
      if (
        !node ||
        document.querySelector("dialog[open]") ||
        e.target.closest?.(
          "input, textarea, select, [contenteditable=true], .ff-chat",
        ) ||
        (document.querySelector(".studio > aside") && !node.closest("aside"))
      )
        return;
      if (e.key === "Escape" && picked.size) {
        e.preventDefault();
        clear();
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "a" &&
        ids.length &&
        (node.matches(":hover, :focus-within") ||
          picked.size ||
          node.matches(".canvas"))
      ) {
        e.preventDefault();
        drag.current = null;
        draw(null);
        set(new Set(ids.slice(0, limit)));
      }
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", cancel);
    };
  }, [keys, picked.size, limit]);

  function begin(e) {
    if (
      e.button !== 0 ||
      e.pointerType === "touch" ||
      !e.isPrimary ||
      e.target.closest("button,input,textarea,select,.ff-batch") ||
      (dragHandle
        ? !e.target.closest(dragHandle)
        : e.target.closest("[data-pick]"))
    )
      return;
    const node = zone.current;
    if (!node || !ids.length) return;
    const r = node.getBoundingClientRect();
    // Capture painted bounds once. This includes canvas zoom and pan, CSS
    // grid reflow and panel offsets without measuring every card per frame.
    const bounds = [...node.querySelectorAll("[data-pick]")].map((el) => {
      const b = el.getBoundingClientRect();
      return {
        id: el.dataset.pick,
        x: b.left - r.left + node.scrollLeft,
        y: b.top - r.top + node.scrollTop,
        w: b.width,
        h: b.height,
      };
    });
    drag.current = {
      pointer: e.pointerId,
      bounds,
      r,
      before: picked,
      handleId: dragHandle && e.target.closest("[data-pick]")?.dataset.pick,
      add: modifier(e),
      subtract: e.altKey,
      x: e.clientX - r.left + node.scrollLeft,
      y: e.clientY - r.top + node.scrollTop,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    return true;
  }
  function move(e) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const node = zone.current;
    const x = clamp(e.clientX - d.r.left, node.clientWidth) + node.scrollLeft,
      y = clamp(e.clientY - d.r.top, node.clientHeight) + node.scrollTop;
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < 4) return;
    d.moved = true;
    const left = Math.min(d.x, x),
      top = Math.min(d.y, y),
      width = Math.abs(x - d.x),
      height = Math.abs(y - d.y);
    const next = d.add || d.subtract ? new Set(d.before) : new Set();
    for (const b of d.bounds) {
      if (!d.subtract && next.size >= limit) break;
      if (
        left < b.x + b.w &&
        left + width > b.x &&
        top < b.y + b.h &&
        top + height > b.y
      )
        d.subtract ? next.delete(b.id) : next.add(b.id);
    }
    const previousSize = d.next?.size ?? d.before.size;
    if (previousSize !== next.size && e.type === "pointermove") {
      sound("step", {
        x: e.clientX,
        rate:
          next.size > previousSize ? 1 + Math.min(8, next.size) * 0.045 : 0.86,
      });
    }
    d.next = next;
    draw({ left, top, width, height });
    set(next);
  }
  function end(e) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    move(e);
    if (!d.moved && d.handleId) toggle(d.handleId);
    else if (!d.moved && !d.add && !d.subtract) clear();
    if (d.next?.size) sound("set", { x: e.clientX });
    drag.current = null;
    draw(null);
  }
  const events = {
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
  };
  const files = {
    ref: zone,
    ...events,
    onPointerDown: begin,
    onClickCapture: (e) => {
      const card = e.target.closest("[data-pick]");
      if (!card || e.target.closest("button:not(.ff-mini)")) return;
      if (modifier(e) || picked.size) {
        e.preventDefault();
        e.stopPropagation();
        toggle(card.dataset.pick);
      }
    },
  };
  return {
    zone,
    begin,
    events,
    files,
    clear,
    cancel,
    toggle,
    picked,
    box,
    drag,
    choose: (values) => set(new Set(values.slice(0, limit))),
    all: () => set(new Set(ids.slice(0, limit))),
    total: ids.length,
    rectangle: box && (
      <div aria-hidden="true" className="ff-marquee" style={box} />
    ),
  };
}

export function PickMark({ pick, id, name }) {
  return (
    <button
      type="button"
      className="ff-pick"
      aria-label={"多选 " + name}
      aria-pressed={pick.picked.has(id)}
      draggable={false}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        pick.toggle(id);
      }}
    >
      <Check aria-hidden="true" />
    </button>
  );
}

export function PickBar({
  pick,
  shots = [],
  media = [],
  read,
  batch,
  onVideo,
  reference,
}) {
  const count = pick.picked.size;
  if (!count || pick.box) return null;
  const action = (kind, items) => {
    if (batch(kind, items)) pick.clear();
  };
  return (
    <div className="ff-batch" role="group" aria-label="多选操作">
      <span role="status">
        <b>{count}</b> 已选
      </span>
      {count < pick.total && (
        <B label="全选" icon={CheckCheck} onClick={pick.all} />
      )}
      {reference && (
        <B
          label="批量引用"
          icon={MessagesSquare}
          onClick={() => {
            reference(
              [...shots.map((s) => s.title), ...media.map((a) => a.name)].join(
                " @",
              ),
            );
            pick.clear();
          }}
        >
          引用
        </B>
      )}
      {!read && media.length > 0 && (
        <B
          label="素材转分镜"
          icon={Plus}
          onClick={() => action("assets", media)}
        >
          转分镜
        </B>
      )}
      {!read && shots.length > 0 && !media.length && (
        <>
          {onVideo && (
            <B label="批量生成视频" icon={Video} onClick={() => onVideo(shots)}>
              视频
            </B>
          )}
          <B
            label="复制选中分镜"
            icon={Copy}
            onClick={() => action("copy", shots)}
          >
            复制
          </B>
          <B
            label="删除选中分镜"
            icon={Trash2}
            onClick={() => action("delete", shots)}
          >
            删除
          </B>
        </>
      )}
      <B label="取消多选" icon={X} onClick={pick.clear} />
    </div>
  );
}
