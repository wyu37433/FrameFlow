import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import {
  Video,
  Copy,
  Pencil,
  AlignHorizontalJustifyStart,
  AlignVerticalJustifyStart,
  CircleHelp,
  MousePointer2,
  Hand,
  Plus,
  Network,
  Undo2,
  Redo2,
  Minus,
  Maximize,
  Ellipsis,
  ChevronDown,
  Volume2,
} from "lucide-react";
import { useMarquee, PickMark, PickBar, modifier } from "./Marquee";
import VideoNode, {
  useClips,
  motionPrompt,
  nodeWidth,
  nodeHeight,
} from "./VideoNode";
import ShotPlayer from "./ShotPlayer";
import { sound } from "./sound/audio";
import { Button as B, Media } from "./shared";
const W = 400,
  H = 258;
function edge(a, b) {
  const x = a.x + W,
    y = a.y + H / 2,
    u = b.x,
    v = b.y + H / 2;
  if (u >= x) {
    const dx = Math.max(35, (u - x) / 2);
    return (
      "M" +
      x +
      " " +
      y +
      " C" +
      (x + dx) +
      " " +
      y +
      " " +
      (u - dx) +
      " " +
      v +
      " " +
      (u - 10) +
      " " +
      v
    );
  }
  const down = b.y > a.y,
    sign = down ? 1 : -1;
  if (Math.abs(a.y - b.y) > H + 20) {
    const ax = a.x + W * 0.58,
      bx = b.x + W * 0.28,
      ay = a.y + (down ? H : 0),
      by = b.y + (down ? 0 : H),
      my = (ay + by) / 2,
      r = Math.min(50, Math.abs(ay - by) / 2, Math.abs(ax - bx) / 2),
      d = ax > bx ? -1 : 1;
    return (
      "M" +
      ax +
      " " +
      ay +
      " Q" +
      ax +
      " " +
      my +
      " " +
      (ax + d * r) +
      " " +
      my +
      " H" +
      (bx - d * r) +
      " Q" +
      bx +
      " " +
      my +
      " " +
      bx +
      " " +
      (by - sign * 5)
    );
  }
  const mid = Math.min(a.y, b.y) - 40;
  return (
    "M" +
    x +
    " " +
    y +
    " C" +
    (x + 60) +
    " " +
    y +
    " " +
    (x + 60) +
    " " +
    mid +
    " " +
    x +
    " " +
    mid +
    " H" +
    u +
    " C" +
    (u - 60) +
    " " +
    mid +
    " " +
    (u - 60) +
    " " +
    v +
    " " +
    (u - 10) +
    " " +
    v
  );
}
export default function Canvas({
  scene,
  me,
  base,
  change,
  A,
  activeModal,
  toast,
  select,
  selected,
  find,
  edit,
  replace,
  batch,
  open,
  add,
  undo,
  redo,
  canUndo,
  canRedo,
  read,
  moveAfter,
  apply,
  upload,
  action,
}) {
  const drag = useRef(),
    space = useRef(false);
  const [view, V] = useState({ x: 0, y: 0, k: 1 }),
    [hand, tool] = useState(false),
    [ghost, G] = useState(null);
  const [menu, showMenu] = useState(null);
  const [panWheel, setWheel] = useState(
    () => localStorage.getItem("ff:wheel") === "pan",
  );
  const pool = me.local && !read;
  const shots = scene.shots;
  const clips = useClips(
    base,
    scene.id,
    pool && shots.some((s) => s.videoNode),
    activeModal,
  );

  useEffect(() => {
    if (!menu) return;
    const close = (e) => {
      if (!e.target.closest?.(".ff-context")) showMenu(null);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [menu]);
  const pick = useMarquee(
    shots.map((s) => s.id),
    scene.id,
  );
  const wrap = pick.zone;
  const items = ghost?.mode === "move" ? translated(ghost) : shots;
  const group = shots.filter((s) => pick.picked.has(s.id));
  const chosen = shots.find((s) => s.id === selected);
  function sendMany(list) {
    if (list.length > 60) return toast("一次最多分配 60 镜，请缩小选区");
    open("doubao", { ids: list.map((s) => s.id), kind: "video" });
  }
  function generator(s, at) {
    if (!pool) return;
    if (!s) return open("doubao", { kind: "video" });
    pick.clear();
    select(s.id);
    let n = s.videoNode;
    if (!n) {
      let pos = at ? { x: at.x, y: at.y - 76 } : { x: s.x + 482, y: s.y - 47 };
      const taken = shots.flatMap((a) => [a, a.videoNode].filter(Boolean));
      const occupied = (pos) =>
        taken.some(
          (a) =>
            pos.x < a.x + (a.id ? W : nodeWidth) + 16 &&
            pos.x + nodeWidth + 16 > a.x &&
            pos.y < a.y + (a.id ? H : nodeHeight) + 16 &&
            pos.y + nodeHeight + 16 > a.y,
        );
      if (!at && occupied(pos)) {
        const nearby = [
          { x: s.x + 482, y: s.y - nodeHeight - 40 },
          { x: s.x + 482, y: s.y + 316 },
          { x: s.x, y: s.y - nodeHeight - 40 },
          { x: s.x, y: s.y + 316 },
        ];
        pos = nearby.find((p) => !occupied(p)) || pos;
      }
      for (let i = 0; i <= taken.length && occupied(pos); i++)
        pos.y += nodeHeight + 36;
      n = { ...pos, ratio: "16:9", prompt: motionPrompt(s) };
      change(s.id, { videoNode: n });
      sound("link");
    }
    const target = { ...s, videoNode: n };
    if (
      wrap.current.clientWidth < 650 ||
      Math.abs(n.y - s.y) > 430 ||
      Math.abs(n.x - s.x) > 630
    )
      fit([{ ...n, w: nodeWidth, h: nodeHeight }], true);
    else fit([target], true);
  }
  function align(vertical) {
    const x = Math.min(...group.map((a) => a.x)),
      y = Math.min(...group.map((a) => a.y));
    const next = shots.map((s) => {
      const i = group.indexOf(s);
      return i < 0
        ? s
        : {
            ...s,
            x: x + (vertical ? 0 : i * 470),
            y: y + (vertical ? i * 350 : 0),
          };
    });
    replace(next);
    fit(next.filter((a) => pick.picked.has(a.id)));
    sound("spread");
  }
  function context(e) {
    if (
      e.target.closest(
        "button,textarea,input,select,video[controls],.ff-generator,.ff-context",
      )
    )
      return;
    e.preventDefault();
    const id = e.target.closest("[data-shot]")?.dataset.shot;
    const s = shots.find((a) => a.id === id);
    if (s && !pick.picked.has(id)) {
      pick.clear();
      select(id);
    }
    const r = wrap.current.getBoundingClientRect();
    showMenu({
      id,
      pos: point(e),
      x: Math.max(6, Math.min(e.clientX - r.left, r.width - 212)),
      y: Math.max(6, Math.min(e.clientY - r.top, r.height - 230)),
    });
  }
  const target = shots.find((a) => a.id === menu?.id);
  const multi = target && pick.picked.has(target.id) && group.length > 1;
  function translated(d) {
    return shots.map((s) =>
      d.group.has(s.id) ? { ...s, x: s.x + d.pos.x, y: s.y + d.pos.y } : s,
    );
  }
  const live = useRef(),
    touches = useRef(new Map()),
    pinch = useRef(null);
  function fit(list = shots, focus = false) {
    if (!wrap.current) return;
    const { clientWidth: w, clientHeight: h } = wrap.current;
    const mobile = w < 650;
    if (!list.length) return V({ x: 40, y: 90, k: Math.min(1, (w - 80) / W) });
    list = list.flatMap((s) =>
      s.videoNode ? [s, { ...s.videoNode, w: nodeWidth, h: nodeHeight }] : [s],
    );
    const l = Math.min(...list.map((s) => s.x)),
      t = Math.min(...list.map((s) => s.y)),
      r = Math.max(...list.map((s) => s.x + (s.w || W))),
      b = Math.max(...list.map((s) => s.y + (s.h || H)));
    const top = mobile ? 76 : Math.min(99, h * 0.113),
      bottom = mobile ? 120 : Math.min(130, h * 0.15);
    const k = Math.max(
      0.015,
      Math.min(
        focus ? 1 : 1.35,
        (w * (mobile ? 0.9 : 0.934)) / (r - l),
        Math.max(95, h - top - bottom) / (b - t),
      ),
    );
    V({
      k,
      x: (w - (r + l) * k) / 2,
      y:
        top +
        (h - top - bottom - (b + t) * k) / 2 -
        (mobile ? 0 : Math.min(18, Math.max(0, h - 700) * 0.095)),
    });
  }
  function zoom(k, px, py) {
    const { width, height } = wrap.current.getBoundingClientRect();
    const x = px ?? width / 2,
      y = py ?? height / 2;
    V((p) => {
      const n = Math.max(0.025, Math.min(3, k));
      return {
        x: x - ((x - p.x) * n) / p.k,
        y: y - ((y - p.y) * n) / p.k,
        k: n,
      };
    });
  }
  live.current = {
    group,
    chosen,
    panWheel,
    open,
    shots,
    fit,
    view,
    zoom,
    undo,
    redo,
    read,
    selected,
    edit,
    add,
  };
  useLayoutEffect(() => {
    action.current = {
      fit,
      focus: (s) => fit([s], true),
      choose: pick.choose,
      clear: pick.clear,
      toggle: pick.toggle,
      picked: pick.picked,
    };
  });
  useLayoutEffect(() => {
    const resize = () => {
      const { fit: f, shots: list } = live.current;
      if (wrap.current.clientWidth < 650 && list.length) {
        const first = list[0];
        const column = list
          .filter((s) => Math.abs(s.x - first.x) < 20 && s.y >= first.y)
          .slice(0, 2);
        f(column, true);
      } else f();
    };
    drag.current = null;
    G(null);
    showMenu(null);
    resize();
    const wheel = (e) => {
      if (e.target.closest("textarea,.ff-context") && !e.ctrlKey) return;
      showMenu(null);
      e.preventDefault();
      if (pick.drag.current || drag.current) return;
      const { view: p, zoom } = live.current,
        rect = wrap.current.getBoundingClientRect();
      if (
        e.ctrlKey ||
        e.metaKey ||
        (!live.current.panWheel &&
          Math.abs(e.deltaY) >= 80 &&
          !e.deltaX &&
          !e.shiftKey)
      )
        zoom(
          p.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0015)),
          e.clientX - rect.left,
          e.clientY - rect.top,
        );
      else
        V((v) => ({
          ...v,
          x: v.x - e.deltaX - (e.shiftKey ? e.deltaY : 0),
          y: v.y - (e.shiftKey ? 0 : e.deltaY),
        }));
    };
    const key = (e) => {
      if (e.type === "keyup" && e.code === "Space") space.current = false;
      if (
        document.querySelector("dialog[open]") ||
        /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
      )
        return;
      const a = live.current;
      if (e.code === "Space") {
        e.preventDefault();
        space.current = e.type === "keydown";
      }
      if (e.type === "keyup") return;
      if (e.key === "Escape") {
        showMenu(null);
        drag.current = null;
        G(null);
        return;
      }
      if (e.key === "." && !e.ctrlKey && !e.metaKey)
        a.fit(a.group.length ? a.group : a.chosen ? [a.chosen] : a.shots);
      if (e.key === "?") a.open("help");
      if (e.altKey && ["Equal", "Minus"].includes(e.code)) {
        e.preventDefault();
        a.zoom(a.view.k * (e.code === "Equal" ? 1.2 : 1 / 1.2));
      }
      if (e.key === "0") a.fit();
      if (
        e.key === "Enter" &&
        a.selected &&
        a.shots.some((s) => s.id === a.selected) &&
        e.target.tagName !== "BUTTON"
      )
        a.edit(a.selected);
      if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "v") tool(false);
      if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "h") tool(true);
      if (!a.read && e.key.toLowerCase() === "n" && !e.metaKey && !e.ctrlKey)
        a.add();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (!a.read) (e.shiftKey ? a.redo : a.undo)();
      }
    };
    const el = wrap.current;
    const cancel = () => {
      drag.current = null;
      space.current = false;
      touches.current.clear();
      pinch.current = null;
      G(null);
      showMenu(null);
    };
    window.addEventListener("blur", cancel);
    el.addEventListener("wheel", wheel, { passive: false });
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    return () => {
      action.current = {};
      window.removeEventListener("blur", cancel);
      el.removeEventListener("wheel", wheel);
      observer.disconnect();

      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
    };
  }, [scene.id]);
  function point(e) {
    const r = wrap.current.getBoundingClientRect();
    return {
      x: (e.clientX - r.left - view.x) / view.k,
      y: (e.clientY - r.top - view.y) / view.k,
    };
  }
  function touch(e) {
    if (e.pointerType !== "touch") return;
    const r = wrap.current.getBoundingClientRect(),
      t = touches.current;
    t.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top });
    if (t.size !== 2) return;
    const [a, b] = [...t.values()];
    const x = (a.x + b.x) / 2,
      y = (a.y + b.y) / 2,
      d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    if (!pinch.current) {
      pinch.current = { x, y, d, view };
      drag.current = null;
      G(null);
    }
    const p = pinch.current,
      k = Math.max(0.025, Math.min(3, (p.view.k * d) / p.d));
    V({
      k,
      x: x - ((p.x - p.view.x) * k) / p.view.k,
      y: y - ((p.y - p.view.y) * k) / p.view.k,
    });
    return true;
  }
  function start(e, s, port = false) {
    e.stopPropagation();
    if (touch(e) || e.button > 1) return;
    if (
      (!hand || (!s && (e.ctrlKey || e.metaKey))) &&
      !space.current &&
      e.button === 0
    ) {
      if (!s && pick.begin(e)) return;
      if (s && !port && modifier(e)) {
        pick.toggle(s.id);
        return;
      }
    }
    const mode =
      hand || space.current || e.button === 1 || !s
        ? "pan"
        : port === "node"
          ? "node"
          : port
            ? "link"
            : "move";
    if (mode !== "pan") {
      if (port || !pick.picked.has(s.id)) pick.clear();
      select(s.id);
      if (read) return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      mode,
      group: s && pick.picked.has(s.id) ? pick.picked : new Set([s?.id]),
      pointer: e.pointerId,
      id: s?.id,
      target: s,
      view,
      x: e.clientX,
      y: e.clientY,
      port,
    };
  }
  function move(e) {
    if (touches.current.has(e.pointerId) && touch(e)) return;
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!d.active && Math.hypot(dx, dy) < 4) return;
    if (!d.active && d.mode !== "pan") sound("lift", { x: d.x });
    d.active = true;
    if (d.mode === "pan")
      return V({ ...view, x: d.view.x + dx, y: d.view.y + dy });
    d.pos =
      d.mode === "link" ? point(e) : { x: dx / d.view.k, y: dy / d.view.k };
    G({ ...d });
  }
  function end(e) {
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    G(null);
    if (e.type === "pointercancel") return;
    if (!d.active) {
      if (!d.target) select(null);
      else if (d.mode === "move") sound("touch", { x: e.clientX });
      return;
    }
    if (d.mode === "node") {
      const n = d.target.videoNode;
      change(d.id, { videoNode: { ...n, x: n.x + d.pos.x, y: n.y + d.pos.y } });
      sound("land");
    }
    if (d.mode === "move") {
      sound("land", { x: e.clientX });
      replace(translated(d));
    }
    if (d.mode === "link") {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const id = under?.closest("[data-shot]")?.dataset.shot;
      const owner = under?.closest("[data-generator]")?.dataset.generator;
      if (pool && d.port === "out" && owner && owner !== d.id) {
        const previous = shots.find((a) => a.id === owner);
        if (!previous?.videoNode) return;
        if (d.target.videoNode)
          return toast("这个镜头已有视频节点，请先移除旧节点");
        if (
          [owner, d.id].some((key) =>
            ["queued", "running", "sent", "review"].includes(
              clips[key]?.status,
            ),
          )
        )
          return toast("生成中的节点暂时不能更换来源");
        replace(
          shots.map((s) =>
            s.id === owner
              ? { ...s, videoNode: undefined }
              : s.id === d.id
                ? {
                    ...s,
                    videoNode: {
                      ...previous.videoNode,
                      prompt: motionPrompt(s),
                    },
                  }
                : s,
          ),
        );
        sound("link");
        toast("已切换分镜来源和提示词，可撤销");
        return;
      }
      if (id && id !== d.id) {
        d.port === "out" ? moveAfter(id, d.id) : moveAfter(d.id, id);
        sound("link", { x: e.clientX });
      } else if (!id && d.port === "out" && under?.matches(".surface"))
        generator(d.target, d.pos);
    }
  }
  const nodes = items
    .filter((s) => s.videoNode)
    .map((s) => {
      const n = s.videoNode;
      return ghost?.mode === "node" && ghost.id === s.id
        ? {
            ...s,
            videoNode: { ...n, x: n.x + ghost.pos.x, y: n.y + ghost.pos.y },
          }
        : s;
    });
  return (
    <main
      onContextMenu={context}
      ref={wrap}
      className={"canvas " + (hand ? "hand" : "")}
      data-pan-wheel={panWheel ? "" : undefined}
      style={{
        "--pick-scale": Math.min(3, Math.max(0.85, 1 / view.k)),
        "--handle-size": Math.max(1, Math.min(2.3, 0.85 / view.k)),
        backgroundPosition: view.x + "px " + view.y + "px",
        backgroundSize:
          Math.max(12, 21 * view.k) + "px " + Math.max(12, 21 * view.k) + "px",
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const target = e.target.closest("[data-shot]")?.dataset.shot;
        const id = e.dataTransfer.getData("asset");
        if (!read) {
          if (id) apply(id, target || "new", point(e));
          else if (e.dataTransfer.files.length)
            upload(e.dataTransfer.files, target || "new", point(e)).catch(
              () => {},
            );
        }
      }}
    >
      <div
        className="surface"
        {...pick.events}
        onPointerUp={(e) => {
          if (pick.drag.current && !modifier(e)) select(null);
          pick.events.onPointerUp(e);
        }}
        onPointerDown={(e) => start(e)}
        onDoubleClick={(e) => !read && !hand && add(point(e))}
      />
      <div
        className="world"
        style={{
          transform:
            "translate(" +
            view.x +
            "px," +
            view.y +
            "px) scale(" +
            view.k +
            ")",
        }}
      >
        <svg className="links">
          <defs>
            <marker
              id="arrow"
              markerWidth="6"
              markerHeight="7"
              refX="5"
              refY="3.5"
              orient="auto"
            >
              <path d="M0 0 L5 3.5 L0 7Z" fill="#abb1b9" />
            </marker>
          </defs>
          {items.slice(1).map((s, i) => (
            <path
              key={s.id}
              d={edge(items[i], s)}
              fill="none"
              stroke="#abb1b9"
              strokeWidth={2.2}
              markerEnd="url(#arrow)"
            />
          ))}
          {nodes.map((s) => {
            const n = s.videoNode,
              x = s.x + W,
              y = s.y + H / 2,
              v = n.y + 76,
              c = Math.max(55, Math.abs(n.x - x) * 0.42);
            return (
              <path
                key={s.id}
                d={`M${x} ${y} C${x + c} ${y} ${n.x - c} ${v} ${n.x} ${v}`}
                fill="none"
                stroke="#81e8c6"
                strokeWidth={2.7}
                strokeDasharray="8 5"
              />
            );
          })}
          {ghost?.mode === "link" && (
            <line
              x1={ghost.target.x + (ghost.port === "out" ? W : 0)}
              y1={ghost.target.y + H / 2}
              x2={ghost.pos.x}
              y2={ghost.pos.y}
              stroke="#64f4ce"
              strokeWidth={3}
            />
          )}
        </svg>
        {items.map((s, i) => (
          <article
            key={s.id}
            data-shot={s.id}
            data-pick={s.id}
            data-marked={pick.picked.has(s.id) || undefined}
            className={!pick.picked.size && selected === s.id ? "selected" : ""}
            style={{ left: s.x, top: s.y }}
            onPointerDown={(e) => start(e, s)}
            onDoubleClick={() => edit(s.id)}
          >
            <PickMark pick={pick} id={s.id} name={s.title} />
            <div className="frame">
              {find(s.asset)?.mime.startsWith("video/") ? (
                <ShotPlayer
                  shot={s}
                  asset={find(s.asset)}
                  audio={find(s.audio)}
                  paused={!!activeModal}
                />
              ) : (
                <Media a={find(s.asset)} />
              )}
              {s.audio && <Volume2 className="sound" />}
              <time>{s.duration}s</time>
            </div>
            <div className="caption">
              <b>{String(i + 1).padStart(2, "0")}</b>
              <strong>{s.title}</strong>
              <span>{s.kind}</span>
              <B
                label={"编辑" + s.title}
                icon={Ellipsis}
                size={26}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => edit(s.id)}
              />
            </div>
            {["in", "out"].map((p) => (
              <i
                key={p}
                title={
                  pool && p === "out"
                    ? "连接分镜调整顺序，拖到空白处生成视频"
                    : "拖到另一张分镜，调整顺序"
                }
                className={"port " + p}
                onPointerDown={(e) => start(e, s, p)}
              />
            ))}
          </article>
        ))}
        {nodes.map((s) => (
          <VideoNode
            key={"generator" + s.id}
            shot={s}
            index={shots.findIndex((a) => a.id === s.id)}
            base={base}
            clip={pool ? clips[s.id] : null}
            paused={!!activeModal}
            open={open}
            read={!pool}
            change={change}
            find={find}
            start={(e, a) => start(e, a, "node")}
            focus={() =>
              fit([{ ...s.videoNode, w: nodeWidth, h: nodeHeight }], true)
            }
            applyClip={(j) => {
              A((old) =>
                old.some((a) => a.id === j.asset)
                  ? old
                  : [
                      { id: j.asset, name: j.name, mime: j.mime, size: j.size },
                      ...old,
                    ],
              );
              change(s.id, { asset: j.asset });
              sound("set");
              toast("视频已应用到分镜，可撤销");
            }}
          />
        ))}
      </div>
      {menu && (
        <div
          className="ff-context"
          role="group"
          aria-label="画布操作"
          style={{ left: menu.x, top: menu.y }}
          onClick={() => showMenu(null)}
        >
          {target ? (
            <>
              {pool && (
                <B
                  icon={Video}
                  size={16}
                  onClick={() => (multi ? sendMany(group) : generator(target))}
                >
                  {multi
                    ? "分配选中镜头生成视频"
                    : target.videoNode
                      ? "定位视频节点"
                      : "添加视频节点"}
                </B>
              )}
              {!multi && (
                <B icon={Pencil} size={16} onClick={() => edit(target.id)}>
                  查看分镜
                </B>
              )}
              {!read && multi && (
                <>
                  <B
                    icon={AlignHorizontalJustifyStart}
                    size={16}
                    onClick={() => align(false)}
                  >
                    水平等距排列
                  </B>
                  <B
                    icon={AlignVerticalJustifyStart}
                    size={16}
                    onClick={() => align(true)}
                  >
                    垂直等距排列
                  </B>
                </>
              )}
              {!read && (
                <B
                  icon={Copy}
                  size={16}
                  onClick={() => {
                    if (batch("copy", multi ? group : [target])) pick.clear();
                  }}
                >
                  复制分镜
                </B>
              )}
              <B
                icon={Maximize}
                size={16}
                onClick={() => fit(multi ? group : [target])}
              >
                聚焦选区
              </B>
            </>
          ) : (
            <>
              {!read && (
                <B icon={Plus} size={16} onClick={() => add(menu.pos)}>
                  在这里添加分镜
                </B>
              )}
              <B icon={Maximize} size={16} onClick={() => fit()}>
                适应全部
              </B>
              <B
                icon={Hand}
                size={16}
                onClick={() => {
                  localStorage.setItem("ff:wheel", panWheel ? "zoom" : "pan");
                  setWheel(!panWheel);
                }}
              >
                {panWheel ? "切换为滚轮缩放" : "切换为滚轮平移"}
              </B>
            </>
          )}
          <hr />
          <B icon={CircleHelp} size={16} onClick={() => open("help")}>
            快捷键与帮助
          </B>
        </div>
      )}
      {pick.rectangle}
      <PickBar
        onVideo={pool ? sendMany : null}
        pick={pick}
        shots={shots.filter((s) => pick.picked.has(s.id))}
        batch={batch}
        read={read}
      />
      {!shots.length && (
        <div className="empty">
          <h2>这一幕还没有分镜</h2>
          {!read && (
            <B className="primary" icon={Plus} onClick={() => add()}>
              添加第一张分镜
            </B>
          )}
        </div>
      )}
      <div className="scenes">
        <B onClick={() => open("scenes")}>
          {scene.title}
          <ChevronDown size={18} />
        </B>
        {!read && (
          <B label="添加场次" icon={Plus} onClick={() => open("newScene")} />
        )}
      </div>
      <div className="dock bar">
        <B
          label="选择 (V)"
          className={!hand ? "active" : ""}
          icon={MousePointer2}
          onClick={() => {
            if (hand) sound("touch");
            tool(false);
          }}
        />
        <B
          label="平移 (H)"
          icon={Hand}
          className={hand ? "active" : ""}
          onClick={() => {
            if (!hand) sound("touch");
            tool(true);
          }}
        />
        {!read && (
          <>
            <em />
            <B icon={Plus} label="添加分镜" onClick={() => add()}>
              <span>添加分镜</span>
            </B>
            {pool && (
              <B
                label="视频节点"
                icon={Video}
                onClick={() =>
                  group.length > 1
                    ? sendMany(group)
                    : generator(group[0] || chosen)
                }
              >
                <span>视频</span>
              </B>
            )}
            <B icon={Network} label="自动布局" onClick={() => open("layout")}>
              <span>自动布局</span>
            </B>
            <em />
            <B label="撤销" icon={Undo2} disabled={!canUndo} onClick={undo} />
            <B label="重做" icon={Redo2} disabled={!canRedo} onClick={redo} />
          </>
        )}
      </div>
      <div className="zoom bar">
        <B label="缩小" icon={Minus} onClick={() => zoom(view.k / 1.2)} />
        <B label="实际大小" onClick={() => zoom(1)}>
          {Math.round(view.k * 100)}%
        </B>
        <B label="放大" icon={Plus} onClick={() => zoom(view.k * 1.2)} />
        <em />
        <B
          label="适应画布 (0)"
          icon={Maximize}
          size={17}
          onClick={() => fit()}
        />
      </div>
    </main>
  );
}
