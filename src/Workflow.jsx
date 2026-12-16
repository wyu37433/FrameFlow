import Performance from "./Performance";
import { Drama } from "lucide-react";
import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
} from "react";
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  MarkerType,
  applyNodeChanges,
  MiniMap,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Play,
  Pause,
  Plus,
  Minus,
  Maximize,
  AudioLines,
  Crown,
  UserRound,
  Video,
  Check,
  ChevronDown,
  X,
  SkipForward,
  SkipBack,
  Square,
  Network,
  Undo2,
  Redo2,
  Flag,
  GripVertical,
  Layers,
  Users,
  Map as MapIcon,
} from "lucide-react";
import { Button as B, blank } from "./shared";
import { useSpeech, outdated } from "./DoubaoSpeech";
import PresetLibrary from "./PresetLibrary";
import Inspector from "./FlowInspector";
import { useClips } from "./VideoNode";
import ShotPlayer, { Audition } from "./ShotPlayer";
import { sound } from "./sound/audio";

const C = createContext(null);
const colors = {
  shot: "#a89bfe",
  role: "#f4bf77",
  voice: "#62d6bd",
  start: "#85aeff",
  end: "#85aeff",
};
const sequence = (i) => ({ x: 300 + i * 396, y: 145 });
const speech = (s, i) =>
  s.dub?.pos || {
    x: (s.flow || sequence(i)).x + 20,
    y: (s.flow || sequence(i)).y + 405,
  };
const tag = (k, id) => k + "-" + id;
const port = (type, id, position, top) => (
  <Handle
    type={type}
    id={id}
    position={position}
    className={"wf-port wf-" + id}
    style={top ? { top } : undefined}
  />
);
const types = { step: Step };
const pretty = (n) => String(n).padStart(2, "0");
function Step({ data, selected }) {
  const {
    ctx,
    choose,
    addVoice,
    addShot,
    playing,
    passed,
    clipFor,
    play,
    panel,
    drop,
    running,
  } = useContext(C);
  const { type, id } = data;
  const { cast, lead, read, find, actor, scene } = ctx;
  const i = data.index,
    s = scene.shots[i];
  const person =
    type === "role" ? cast.find((a) => a.id === id) : s && actor(s);
  const face = person && find(person.portrait);
  const current = type === "shot" && playing === id;
  const badge = type === "shot" && passed.includes(id);
  const clip = s && clipFor(s);
  const asset = s && find(s.asset);
  const media = clip?.asset
    ? {
        id: clip.asset,
        mime: clip.mime,
        url: "/api" + ctx.base + "/assets/" + clip.asset,
      }
    : asset;
  const aud = s && find(s.audio);
  const Icon = {
    shot: Video,
    role: UserRound,
    voice: AudioLines,
    start: Play,
    end: Flag,
  }[type];
  const title =
    type === "start"
      ? "开始"
      : type === "end"
        ? "结束"
        : type === "role"
          ? person?.name || "角色设定"
          : type === "voice"
            ? "台词配音"
            : s?.title;
  const nested = type === "shot" || type === "voice";
  if (nested && (!s || s.id !== id)) return null;
  return (
    <div
      data-step={type}
      data-id={id}
      className={
        "wf-node wf-" +
        type +
        (selected || (panel?.type === type && panel.id === id)
          ? " wf-active"
          : "") +
        (current ? " wf-running" : "")
      }
      style={{ "--tint": colors[type] }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => drop(e, type, id)}
    >
      <div className="wf-nhead">
        <span className="wf-symbol">
          <Icon size={16} />
        </span>
        {nested && <b>{pretty(i + 1)}</b>}
        <strong>{title}</strong>
        {type === "role" && person && lead === id && (
          <span className="wf-lead">
            <Crown size={13} />
            主角
          </span>
        )}
        {type === "shot" ? (
          badge ? (
            <Check size={16} />
          ) : (
            <B
              className="nodrag"
              icon={Play}
              size={15}
              label={"试运行" + title}
              onClick={(e) => {
                e.stopPropagation();
                play(id);
              }}
            />
          )
        ) : (
          <GripVertical size={15} />
        )}
      </div>
      {type === "start" && (
        <>
          <div className="wf-sub">
            {scene.title}
            <br />
            {scene.shots.length} 镜 ·{" "}
            {scene.shots.reduce((n, a) => n + a.duration, 0)} 秒
          </div>
          {port("source", "out", Position.Right, 26)}
        </>
      )}
      {type === "end" && (
        <>
          <div className="wf-sub">输出 · 分镜预览</div>
          {port("target", "in", Position.Left, 26)}
        </>
      )}
      {type === "role" && (
        <>
          <div className="wf-person">
            {face ? (
              <img src={face.url} draggable={false} alt={person.name} />
            ) : (
              <UserRound size={32} />
            )}
            <span>
              {person
                ? person.bio || "编辑人物设定与音色"
                : "添加人设图，指定主角"}
            </span>
          </div>
          {person && port("source", "actor", Position.Right, 26)}
        </>
      )}
      {type === "voice" && (
        <>
          <div className="wf-sub">{s.dialogue || "填写台词或上传录音"}</div>
          {(person ? person.speaker : s.dub?.speaker) && (
            <span
              className={
                "sp-tag" + (outdated(s, person, cast) ? " sp-warn" : "")
              }
            >
              {person?.name || "旁白"} ·{" "}
              {(person ? person.speaker : s.dub.speaker).name}
              {outdated(s, person, cast) ? " · 待更新" : ""}
            </span>
          )}
          {aud ? (
            <Audition
              disabled={running || !!ctx.activeModal}
              className="nodrag nowheel"
              src={aud.url}
              controls
              preload="metadata"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <small>
              {ctx.speech.jobs.some(
                (j) =>
                  j.shot === s.id &&
                  ["queued", "running", "sent"].includes(j.status),
              )
                ? "豆包配音中"
                : "待配音"}{" "}
              · {person?.name || "旁白"}
            </small>
          )}
          {port("source", "audio", Position.Top)}
        </>
      )}
      {type === "shot" && (
        <>
          {port("target", "in", Position.Left, 26)}
          {port("source", "out", Position.Right, 26)}
          {port("target", "cast", Position.Top)}
          {port("target", "dub", Position.Bottom)}
          <div className="wf-recipe">
            <div className="wf-meta">
              <span>
                {s.kind} · {s.duration}s
              </span>
              <B
                className="nodrag"
                icon={UserRound}
                size={13}
                onClick={(e) => {
                  e.stopPropagation();
                  choose("role", person?.id || lead || cast[0]?.id);
                }}
              >
                {person?.name || "角色"}
              </B>
              <B
                className="nodrag"
                icon={AudioLines}
                size={14}
                label={"配音" + s.title}
                onClick={(e) => {
                  e.stopPropagation();
                  addVoice(s);
                }}
              >
                {aud
                  ? outdated(s, person, cast)
                    ? "待更新"
                    : "已配音"
                  : "配音"}
              </B>
              {ctx.me.local && !read && (
                <B
                  className="nodrag wf-perform"
                  icon={Drama}
                  size={14}
                  disabled={running}
                  label={"表演" + s.title}
                  onClick={(e) => {
                    e.stopPropagation();
                    ctx.stage(s);
                  }}
                >
                  {s.stage?.lines.length || "表演"}
                </B>
              )}
            </div>
            <div className="wf-brief">
              {s.description || "点击配置镜头、人物和台词"}
            </div>
          </div>
          <div className="wf-output">
            <span>
              {media?.mime.startsWith("video")
                ? "视频预览"
                : media
                  ? "静帧预览"
                  : "视频预览"}
            </span>
            <small>
              {current
                ? "试运行中"
                : clip?.asset && clip.asset !== s.asset
                  ? "豆包结果 · 待应用"
                  : aud
                    ? "含配音"
                    : media?.mime.startsWith("video")
                      ? "原声"
                      : "待生成视频"}
            </small>
          </div>
          <ShotPlayer
            shot={s}
            asset={media}
            audio={aud}
            paused={!!ctx.activeModal || running}
          />
          {!read && !running && (
            <B
              className="wf-insert nodrag"
              icon={Plus}
              label={"在" + s.title + "后添加视频"}
              size={14}
              onClick={(e) => {
                e.stopPropagation();
                addShot(s.id);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
function Run({ ctx, ids, index, setIndex, finish, clipFor }) {
  const [paused, pause] = useState(false),
    [elapsed, tick] = useState(0),
    [error, report] = useState("");
  const clock = useRef(0);
  const s = ctx.scene.shots.find((a) => a.id === ids[index]);
  const clip = s && clipFor(s);
  const asset = clip?.asset
    ? {
        mime: clip.mime,
        id: clip.asset,
        url: "/api" + ctx.base + "/assets/" + clip.asset,
      }
    : s && ctx.find(s.asset);
  const done = index >= ids.length;
  function go(n) {
    if (n === index) return;
    clock.current = 0;
    tick(0);
    pause(false);
    report("");
    setIndex(n);
  }
  useEffect(() => {
    if (done || paused || error || !s) return;
    const base = performance.now() - clock.current;
    const timer = setInterval(() => {
      clock.current = performance.now() - base;
      tick(clock.current);
      if (clock.current >= s.duration * 1000) go(index + 1);
    }, 50);
    return () => clearInterval(timer);
  }, [index, paused, error, s?.duration, done]);
  return (
    <div className="wf-inspect wf-run">
      <div className="wf-heading">
        <strong>{done ? "试运行完成" : "试运行"}</strong>
        <B label="结束试运行" icon={X} size={17} onClick={finish} />
      </div>
      <div className="wf-form">
        {s && !done ? (
          <>
            <h3>
              {pretty(index + 1)}　{s.title}
            </h3>
            <ShotPlayer
              key={s.id}
              shot={s}
              asset={asset}
              audio={ctx.find(s.audio)}
              active
              paused={paused || !!error}
              onFailure={() =>
                report("播放受阻，请检查浏览器音视频支持，或点击继续。")
              }
            />
            <progress max={s.duration * 1000} value={elapsed} />
            <div className="wf-pair">
              <B
                icon={SkipBack}
                label="上个节点"
                disabled={!index}
                onClick={() => go(index - 1)}
              />
              <B
                icon={paused || error ? Play : Pause}
                label={paused || error ? "继续试运行" : "暂停试运行"}
                onClick={() => {
                  report("");
                  pause(!paused && !error);
                }}
              />
              <B
                icon={SkipForward}
                label="下个节点"
                onClick={() => go(index + 1)}
              />
              <span>
                {(elapsed / 1000).toFixed(1)} / {s.duration}s
              </span>
            </div>
            {error && <p>{error}</p>}
            <p>{s.dialogue || s.description}</p>
          </>
        ) : (
          <B className="wf-primary" icon={Play} size={16} onClick={() => go(0)}>
            重新试运行
          </B>
        )}
        <h4>
          运行记录 · {Math.min(ids.length, index)} / {ids.length}
        </h4>
        {ids.map((id, i) => {
          const item = ctx.scene.shots.find((a) => a.id === id);
          if (!item) return null;
          const video =
            clipFor(item)?.asset ||
            ctx.find(item.asset)?.mime.startsWith("video/");
          return (
            <B
              key={id}
              className={"wf-order" + (i === index ? " is-now" : "")}
              icon={i < index ? Check : i === index ? Play : Square}
              size={13}
              onClick={() => go(i)}
            >
              {item.title}
              <span>
                {video ? "视频" : item.asset ? "静帧" : "文字"}
                {item.audio ? " · 配音" : ""}
              </span>
            </B>
          );
        })}
        <small>按镜头时长播放当前素材或最新生成预览，不提交豆包任务。</small>
      </div>
    </div>
  );
}

export default function Workflow(ctx) {
  const {
    scene,
    cast,
    lead,
    read,
    me,
    base,
    activeModal,
    transform,
    action,
    open,
    change,
    toast,
    find,
    upload,
  } = ctx;
  const shots = scene.shots;
  const [rf, instance] = useState(null),
    [panel, show] = useState(null),
    [menu, popup] = useState(false),
    [map, toggle] = useState(false);
  const [run, start] = useState(null),
    [index, step] = useState(0);
  const { library, setLibrary } = ctx;
  const [stageId, stageOpen] = useState(null);
  const poolSpeech = useSpeech(
    ctx,
    !!stageId || !!library || panel?.type === "role" || panel?.type === "voice",
  );
  ctx = {
    ...ctx,
    speech: poolSpeech,
    activeModal: activeModal || !!library || !!stageId,
    stage: (s) => {
      popup(false);
      const target = s || addShot();
      if (target) stageOpen(target.id);
    },
    presets: (type, target) => setLibrary({ type, target }),
  };
  const root = useRef();
  const clips = useClips(
    base,
    scene.id,
    me.local && !read && !!shots.length,
    activeModal,
  );
  const clipFor = (s) =>
    find(s.asset)?.mime.startsWith("video/") ||
    find(s.asset)?.name.startsWith("预设背景 · ")
      ? null
      : clips[s.id];
  const playing = run?.[index];
  const blocked = read || !!run;
  const focus = (id) => {
    if (rf)
      rf.fitView({
        nodes: [{ id }],
        maxZoom: 1.04,
        padding: 0.25,
        duration: 160,
      });
  };
  const fit = () => rf?.fitView({ padding: 0.12, maxZoom: 1, duration: 180 });
  useLayoutEffect(() => {
    action.current = {
      fit,
      focus: (s) => {
        focus(tag("shot", s.id));
        show({ type: "shot", id: s.id });
      },
    };
    return () => {
      action.current = {};
    };
  });
  function choose(type, id) {
    popup(false);
    if (run) return;
    show(type ? { type, id } : null);
    if (type === "shot" || type === "voice") ctx.select(id);
  }
  function play(id) {
    if (run) return;
    if (!shots.length) return toast("请先添加一个视频节点");
    const stale = shots.filter(
      (s) => (!id || s.id === id) && outdated(s, ctx.actor(s), cast),
    );
    if (
      stale.length &&
      !confirm(
        stale.length +
          " 个镜头的配音与当前角色或台词不一致。要继续试听已有录音吗？",
      )
    )
      return;
    popup(false);
    show(null);
    step(0);
    start(id ? [id] : shots.map((s) => s.id));
    sound("touch");
  }
  useEffect(() => {
    if (playing) {
      focus(tag("shot", playing));
    }
  }, [playing, rf]);
  useEffect(() => {
    if (activeModal) {
      start(null);
      popup(false);
    }
  }, [activeModal]);
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        if (menu) popup(false);
        else if (run) start(null);
        else show(null);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [menu, run]);
  const raw = useMemo(() => {
    const list = [];
    const add = (type, id, position, index) =>
      list.push({
        id: tag(type, id),
        type: "step",
        position,
        data: { type, id, index },
        draggable: !blocked && (type !== "role" || !!id),
      });
    add("start", "first", scene.start || { x: 0, y: 145 });
    if (!cast.length) add("role", "", { x: 0, y: -26 });
    cast.forEach((r, i) =>
      add("role", r.id, r.pos || { x: 0, y: i === 0 ? -26 : 145 + i * 163 }),
    );
    shots.forEach((s, i) => {
      add("shot", s.id, s.flow || sequence(i), i);
      if (s.audio || s.dub) add("voice", s.id, speech(s, i), i);
    });
    add("end", "last", scene.end || { x: 300 + 396 * shots.length, y: 145 });
    return list;
  }, [scene, cast, blocked]);
  const [nodes, setNodes] = useState(raw);
  useLayoutEffect(() => {
    setNodes((old) => {
      const prev = new Map(old.map((a) => [a.id, a]));
      return raw.map((n) => ({ ...prev.get(n.id), ...n }));
    });
  }, [raw]);
  const edges = useMemo(() => {
    const all = [];
    function edge(
      source,
      target,
      sourceHandle,
      targetHandle,
      color,
      hot = false,
    ) {
      all.push({
        id: [source, target, targetHandle].join("/"),
        source,
        target,
        sourceHandle,
        targetHandle,
        animated: hot,
        style: { stroke: color, strokeWidth: hot ? 3 : 1.8 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color,
          width: 16,
          height: 16,
        },
      });
    }
    let prev = "start-first";
    shots.forEach((s, i) => {
      const here = tag("shot", s.id),
        role = ctx.actor(s);
      edge(
        prev,
        here,
        "out",
        "in",
        playing === s.id ? "#92f3d0" : "#988ee6",
        playing === s.id,
      );
      if (role) edge(tag("role", role.id), here, "actor", "cast", colors.role);
      if (s.dub || s.audio)
        edge(tag("voice", s.id), here, "audio", "dub", colors.voice);
      prev = here;
    });
    edge(prev, "end-last", "out", "in", "#988ee6");
    return all;
  }, [shots, lead, cast, playing]);
  function patchScene(fn) {
    transform((board) => board.map((a) => (a.id !== scene.id ? a : fn(a))));
  }
  function persistPositions(moved) {
    if (blocked) return;
    const byId = new Map(moved.map((n) => [n.id, n.position]));
    transform((board) =>
      board.map((a, i) => {
        const next = { ...a };
        if (!i)
          next.cast = (a.cast || []).map((r) => ({
            ...r,
            pos: byId.get(tag("role", r.id)) || r.pos,
          }));
        if (a.id === scene.id) {
          next.start = byId.get("start-first") || a.start;
          next.end = byId.get("end-last") || a.end;
          next.shots = a.shots.map((s) => {
            const vp = byId.get(tag("voice", s.id));
            return {
              ...s,
              flow: byId.get(tag("shot", s.id)) || s.flow,
              dub: vp ? { ...s.dub, pos: vp } : s.dub,
            };
          });
        }
        return next;
      }),
    );
  }
  function arrange() {
    transform((board) =>
      board.map((a, i) => ({
        ...a,
        ...(!i ? { cast: cast.map((r) => ({ ...r, pos: undefined })) } : {}),
        ...(a.id === scene.id
          ? {
              start: undefined,
              end: undefined,
              shots: a.shots.map((s) => ({
                ...s,
                flow: undefined,
                dub: s.dub && { ...s.dub, pos: undefined },
              })),
            }
          : {}),
      })),
    );
    setTimeout(fit, 100);
  }
  function addShot(after) {
    if (blocked || shots.length >= 1000) return toast("当前无法添加镜头");
    const at =
      after === "first"
        ? 0
        : after
          ? shots.findIndex((s) => s.id === after) + 1
          : shots.length;
    const s = blank(shots.length, {
      title: "新镜头 " + pretty(shots.length + 1),
    });
    const items = [...shots];
    items.splice(at, 0, s);
    patchScene((a) => ({
      ...a,
      end: undefined,
      shots: items.map((o, i) =>
        i > at
          ? {
              ...o,
              flow: undefined,
              dub: o.dub && { ...o.dub, pos: undefined },
            }
          : o,
      ),
    }));
    choose("shot", s.id);
    sound("add");
    setTimeout(() => focus(tag("shot", s.id)), 160);
    return s;
  }
  function addVoice(s) {
    if (run) return;
    if (!s) return toast("先选择一个视频节点");
    if (!read && !s.dub) change(s.id, { dub: {} });
    choose("voice", s.id);
  }
  function adopt(s, j) {
    ctx.A((old) =>
      old.some((a) => a.id === j.asset)
        ? old
        : [{ id: j.asset, name: j.name, mime: j.mime, size: j.size }, ...old],
    );
    change(s.id, { asset: j.asset });
    sound("set");
  }
  async function drop(e, type, id) {
    e.stopPropagation();
    e.preventDefault();
    if (blocked || !e.dataTransfer.files.length) return;
    const file = e.dataTransfer.files[0];
    if (type === "role" && id && file.type.startsWith("image/")) {
      try {
        const [a] = await upload([file]);
        if (a.mime.startsWith("image/"))
          transform((board) =>
            board.map((b, i) =>
              i
                ? b
                : {
                    ...b,
                    cast: (b.cast || []).map((c) =>
                      c.id === id ? { ...c, portrait: a.id } : c,
                    ),
                  },
            ),
          );
      } catch {}
    } else if (
      type === "shot" ||
      (type === "voice" && file.type.startsWith("audio/"))
    )
      upload([file], id).catch(() => {});
    else toast("请把文件拖到对应的角色、视频或配音节点");
  }
  function connect(link) {
    if (blocked) return;
    const from = nodes.find((n) => n.id === link.source)?.data,
      to = nodes.find((n) => n.id === link.target)?.data;
    if (!from || !to || from === to) return;
    const target = shots.find((s) => s.id === to.id);
    if (
      link.sourceHandle === "actor" &&
      link.targetHandle === "cast" &&
      target
    ) {
      change(to.id, { roleId: from.id });
      choose("shot", to.id);
    } else if (
      link.sourceHandle === "audio" &&
      link.targetHandle === "dub" &&
      target
    ) {
      const source = shots.find((s) => s.id === from.id);
      if (!source?.audio) return toast("请先生成或上传配音");
      if (
        target.audio &&
        target.audio !== source.audio &&
        !confirm("替换这个镜头的配音？")
      )
        return;
      change(target.id, {
        audio: source.audio,
        dub: { ...target.dub, gain: source.dub?.gain },
      });
      choose("voice", target.id);
    } else if (link.sourceHandle === "out" && link.targetHandle === "in") {
      const move = to.type === "end" ? from.id : to.id;
      const item = shots.find((s) => s.id === move);
      if (!item) return;
      const items = shots.filter((s) => s.id !== move);
      const at =
        to.type === "end"
          ? items.length
          : from.type === "start"
            ? 0
            : items.findIndex((s) => s.id === from.id) + 1;
      items.splice(at, 0, item);
      ctx.replace(
        items.map((s) => ({
          ...s,
          flow: undefined,
          dub: s.dub && { ...s.dub, pos: undefined },
        })),
      );
      toast("播放顺序已更新，可撤销");
    } else return toast("请连接同色端口，紫色排镜、金色角色、绿色配音");
    sound("link");
  }
  const picked =
    shots.find((s) => s.id === panel?.id) || ctx.chosen || shots[0];
  const value = {
    ctx,
    panel,
    running: !!run,
    choose,
    addVoice,
    addShot,
    playing,
    passed: run?.slice(0, index) || [],
    play,
    clipFor,
    drop,
  };
  return (
    <C.Provider value={value}>
      <div className="wf" ref={root}>
        {stageId && shots.some((s) => s.id === stageId) && (
          <Performance
            key={stageId}
            ctx={ctx}
            shot={shots.find((s) => s.id === stageId)}
            close={() => stageOpen(null)}
          />
        )}
        {library && !read && (
          <PresetLibrary
            ctx={ctx}
            start={library}
            close={() => setLibrary(null)}
            done={(type, id) => {
              setLibrary(null);
              choose(type, id);
              setTimeout(() => focus(tag(type, id)), 160);
            }}
          />
        )}
        <div className="wf-toolbar">
          <B onClick={() => open("scenes")}>
            <strong>{scene.title}</strong>
            <ChevronDown size={14} />
          </B>
          <span className="wf-summary">
            {shots.length} 个视频 · {cast.length} 个角色
          </span>
          <div className="spacer" />
          {me.local && !read && (
            <B
              className="wf-soft wf-stage"
              disabled={!!run}
              icon={Drama}
              size={16}
              onClick={() => ctx.stage(picked)}
            >
              角色表演
            </B>
          )}
          {!read && (
            <B
              className="wf-soft wf-presets"
              disabled={!!run}
              icon={Layers}
              size={15}
              onClick={() => ctx.presets("people")}
            >
              预设库
            </B>
          )}
          <B
            className="wf-soft"
            disabled={!!run}
            icon={UserRound}
            size={15}
            onClick={() => choose("role", lead || cast[0]?.id)}
          >
            角色设定
          </B>
          {me.local && !read && (
            <B
              className="wf-soft wf-pool"
              label="豆包账号池"
              disabled={!!run}
              icon={Users}
              size={15}
              onClick={() => {
                popup(false);
                open("doubao", { kind: "video" });
              }}
            >
              <span>
                <span className="wf-brand">豆包</span>账号池
              </span>
            </B>
          )}
          {!read && (
            <B
              icon={Plus}
              size={16}
              className="wf-soft"
              disabled={!!run}
              onClick={() => popup(!menu)}
            >
              添加节点
            </B>
          )}
          <B
            className="wf-primary"
            icon={run ? Square : Play}
            size={14}
            disabled={!shots.length}
            onClick={() => (run ? start(null) : play())}
          >
            {run ? "停止" : "试运行"}
          </B>
          {menu && (
            <div className="wf-menu">
              <B icon={Video} onClick={() => addShot()}>
                视频分镜
              </B>
              <B
                icon={UserRound}
                onClick={() => choose("role", lead || cast[0]?.id)}
              >
                角色设定
              </B>
              <B
                icon={AudioLines}
                disabled={!picked}
                onClick={() => addVoice(picked)}
              >
                台词配音
              </B>
              {me.local && (
                <B icon={Drama} onClick={() => ctx.stage(picked)}>
                  角色表演
                </B>
              )}
              {me.local && (
                <B icon={Layers} onClick={() => open("ai")}>
                  豆包拆镜
                </B>
              )}
            </div>
          )}
        </div>
        <div className="wf-body">
          <div className="wf-surface">
            <ReactFlow
              colorMode="dark"
              nodes={nodes}
              edges={edges}
              nodeTypes={types}
              onInit={instance}
              nodesDraggable={!blocked}
              nodesConnectable={!blocked}
              deleteKeyCode={null}
              defaultViewport={{
                x: innerWidth < 620 && shots.length ? innerWidth / 2 - 425 : 28,
                y: Math.max(46, (innerHeight - 900) * 0.27 + 56),
                zoom:
                  innerWidth < 620
                    ? 0.93
                    : Math.min(1, Math.max(0.72, (innerWidth - 55) / 1470)),
              }}
              minZoom={0.06}
              maxZoom={2.2}
              panOnDrag={[0, 1]}
              selectionKeyCode="Shift"
              multiSelectionKeyCode={["Meta", "Control"]}
              onNodesChange={(changes) =>
                setNodes((old) => applyNodeChanges(changes, old))
              }
              onNodeDragStop={(e, n, list) =>
                persistPositions(list?.length ? list : [n])
              }
              onPaneClick={() => choose()}
              onNodeClick={(e, n) => {
                if (e.target.closest("button,video,audio")) return;
                const { type, id } = n.data;
                choose(["start", "end"].includes(type) ? "sequence" : type, id);
              }}
              onConnect={connect}
              onConnectEnd={(e, state) => {
                if (
                  !blocked &&
                  !state.toNode &&
                  state.fromHandle?.id === "out" &&
                  e.target.closest?.(".react-flow__pane")
                ) {
                  const key = state.fromNode?.data;
                  addShot(key?.type === "start" ? "first" : key?.id);
                }
              }}
            >
              <Background gap={22} size={1.2} color="#3c454a" />
              {map && (
                <MiniMap
                  pannable
                  zoomable
                  nodeColor={(n) => colors[n.data.type]}
                  maskColor="#070b0dad"
                />
              )}
            </ReactFlow>
            <div className="wf-dock">
              <B
                icon={Minus}
                label="工作流缩小"
                onClick={() => rf?.zoomOut()}
              />
              <B icon={Plus} label="工作流放大" onClick={() => rf?.zoomIn()} />
              <B icon={Maximize} label="适应工作流" onClick={fit} />
              <B
                icon={MapIcon}
                label="切换小地图"
                onClick={() => toggle(!map)}
              />
              {!read && (
                <>
                  <B
                    icon={Network}
                    label="工作流自动布局"
                    disabled={!!run}
                    onClick={arrange}
                  />
                  <B
                    icon={Undo2}
                    label="撤销"
                    disabled={!!run || !ctx.canUndo}
                    onClick={ctx.undo}
                  />
                  <B
                    icon={Redo2}
                    label="重做"
                    disabled={!!run || !ctx.canRedo}
                    onClick={ctx.redo}
                  />
                </>
              )}
            </div>
            {!shots.length && !read && (
              <B
                className="wf-empty wf-primary"
                icon={Plus}
                onClick={() => addShot()}
              >
                添加第一个视频
              </B>
            )}
          </div>
          {panel && !run && (
            <Inspector
              ctx={ctx}
              panel={panel}
              choose={choose}
              addVoice={addVoice}
              play={play}
              adopt={adopt}
              clip={clips[panel.id]}
              addShot={addShot}
            />
          )}
          {run && (
            <Run
              ctx={ctx}
              ids={run}
              index={index}
              setIndex={step}
              finish={() => start(null)}
              clipFor={clipFor}
            />
          )}
        </div>
      </div>
    </C.Provider>
  );
}
