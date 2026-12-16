import Portrait from "./Portrait";
import React, {
  useState,
  useRef,
  useEffect,
  useContext,
  createContext,
} from "react";
import { createPortal } from "react-dom";
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  BaseEdge,
  getBezierPath,
} from "@xyflow/react";
import {
  Drama,
  MessageCircle,
  AudioLines,
  PersonStanding,
  Smile,
  Clapperboard,
  Play,
  Plus,
  ChevronUp,
  ChevronDown,
  Trash2,
  Download,
  Maximize,
  LayoutGrid,
  X,
  Check,
  Film,
  LoaderCircle,
} from "lucide-react";
import { api, Button as B } from "./shared";
import {
  defaultCue,
  directions,
  stageKey,
  motions,
  moods,
} from "../server/performance.js";
import { sound } from "./sound/audio";
import "./performance.css";

const blocks = {
  line: ["角色与台词", MessageCircle, "#f6c17c", 0, 0],
  voice: ["配音", AudioLines, "#72dfc1", 365, 0],
  move: ["人物动作", PersonStanding, "#89baff", 0, 354],
  face: ["神态表情", Smile, "#f7a9ca", 365, 354],
  output: ["合并表演", Clapperboard, "#bbaaff", 750, 97],
};
const inputs = ["line", "voice", "move", "face"];
const C = createContext(null);
function Range({ label, value, min = 0, max, step = 1, onChange, unit = "%" }) {
  return (
    <label className="pf-range">
      {label}
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
      <b>
        {value}
        {unit}
      </b>
    </label>
  );
}
function Voice() {
  const { ctx, c, r, patch, shot } = useContext(C);
  const { speech } = ctx;
  const bean = c.source === "role" && r?.speaker;
  const v =
    ctx.me.voices.find(
      (v) => v.id === ((c.source === "local" && c.voice) || r?.voice),
    ) || ctx.me.voices[0];
  const job = speech.cueJobs.find(
    (j) =>
      j.shot === shot.id &&
      j.cue === c.id &&
      j.roleId === c.role &&
      j.speakerKey === r?.speaker?.key &&
      j.prompt === c.text.trim() &&
      j.previous === c.audio,
  );
  const pending = ["queued", "running", "sent"].includes(job?.status);
  return (
    <>
      <select
        aria-label="配音来源"
        value={c.source}
        onChange={(e) => patch({ source: e.target.value, audio: "", rate: 0 })}
      >
        <option value="role">
          跟随角色 ·{" "}
          {r?.speaker?.name ||
            ctx.me.voices.find((a) => a.id === r?.voice)?.label ||
            r?.voice ||
            ctx.me.voices[0]?.id ||
            "未设置"}
        </option>
        <option value="local">本机音色</option>
        <option value="asset">素材库录音</option>
        <option value="mute">静音 · 仅字幕</option>
      </select>
      {bean ? (
        <>
          <div className="pf-row">
            <B
              disabled={pending || !c.text.trim() || speech.busy}
              onClick={() => speech.submitCue(shot, c)}
            >
              {pending ? "正在朗读…" : "提交豆包朗读"}
            </B>
            <B disabled={speech.busy} onClick={speech.scan}>
              同步音色
            </B>
          </div>
          {job?.asset ? (
            <div className="pf-row">
              <audio
                controls
                src={"/api" + ctx.base + "/assets/" + job.asset}
              />
              <B
                onClick={() => {
                  ctx.A((old) =>
                    old.some((a) => a.id === job.asset)
                      ? old
                      : [
                          {
                            id: job.asset,
                            name: job.name,
                            mime: job.mime,
                            size: job.size,
                          },
                          ...old,
                        ],
                  );
                  patch({
                    source: "asset",
                    audio: job.asset,
                    recordedWith: job.speakerKey,
                  });
                }}
              >
                采用
              </B>
            </div>
          ) : (
            <small>
              {job?.detail ||
                speech.notice ||
                "账号池按角色音色分配，确认后才发送"}
            </small>
          )}
        </>
      ) : c.source === "asset" ? (
        <>
          <select
            aria-label="台词录音"
            value={c.audio}
            onChange={(e) => patch({ audio: e.target.value })}
          >
            <option value="">选择录音</option>
            {ctx.all
              .filter((a) => a.mime.startsWith("audio/"))
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
          {c.recordedWith && c.recordedWith !== r?.speaker?.key && (
            <small>角色音色已换，请重新跟随角色并朗读</small>
          )}
          {c.audio && <audio controls src={ctx.find(c.audio)?.url} />}
        </>
      ) : (
        c.source !== "mute" && (
          <>
            {c.source === "local" && (
              <select
                aria-label="本机音色"
                value={c.voice}
                onChange={(e) => patch({ voice: e.target.value, rate: 0 })}
              >
                <option value="">默认本机音色</option>
                {ctx.me.voices.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label || a.id}
                  </option>
                ))}
              </select>
            )}
            <Range
              label="语速"
              value={c.rate || v?.rate || 180}
              min={90}
              max={300}
              onChange={(rate) => patch({ rate })}
              unit=""
            />
          </>
        )
      )}
      {c.source !== "mute" && (
        <Range
          label="音量"
          value={c.gain}
          max={150}
          onChange={(gain) => patch({ gain })}
        />
      )}
    </>
  );
}
function Block({ id, mobile = false }) {
  const { ctx, c, r, patch, toggle, busy, index, addRole } = useContext(C);
  const [title, Icon, color] = blocks[id],
    off = c.off.includes(id),
    motion = id === "move";
  const prop = motion ? "motion" : "mood",
    detail = motion ? "action" : "expression";
  return (
    <div
      className={"pf-block pf-" + id + (off ? " pf-off" : "")}
      style={{ "--accent": color }}
    >
      <div className="pf-handle">
        <Icon size={17} />
        <strong>{title}</strong>
        {["line", "output"].includes(id) ? (
          <small>TAKE {String(index + 1).padStart(2, "0")}</small>
        ) : (
          <button
            disabled={!!busy}
            aria-label={title + "连接"}
            aria-pressed={!off}
            className="nodrag"
            onClick={() => toggle(id)}
          >
            {off ? "已断开" : "已连接"}
          </button>
        )}
      </div>
      <fieldset disabled={!!busy || off} className="nodrag nowheel nopan">
        {id === "line" ? (
          <>
            <div className="pf-row">
              {ctx.find(r?.portrait) && (
                <img src={ctx.find(r.portrait).url} alt="" />
              )}
              <select
                aria-label="表演角色"
                value={c.role}
                onChange={(e) =>
                  patch({
                    role: e.target.value,
                    voice: "",
                    source: "role",
                    audio: "",
                    rate: 0,
                  })
                }
              >
                <option value="">旁白</option>
                {ctx.cast.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <B icon={Plus} size={15} label="新建表演角色" onClick={addRole} />
            </div>
            <textarea
              aria-label="表演台词"
              value={c.text}
              maxLength={500}
              placeholder="写下这一句台词，留空可演无声动作"
              onChange={(e) => patch({ text: e.target.value })}
            />
            <small>
              {ctx.cast.length
                ? r?.bio || "旁白与角色共用同一条时间线"
                : "可在工作流的「角色设定」或「预设库」添加演员"}
            </small>
          </>
        ) : id === "voice" ? (
          <Voice />
        ) : id === "output" ? (
          <>
            <div className="pf-ports">
              {inputs.map((k) => (
                <span
                  key={k}
                  style={{
                    color: blocks[k][2],
                    opacity: c.off.includes(k) ? 0.45 : 1,
                  }}
                >
                  {blocks[k][0]}
                  <small>
                    {c.off.includes(k)
                      ? "已断开"
                      : k === "line"
                        ? r?.name || "旁白"
                        : k === "voice"
                          ? {
                              role: r?.speaker?.name || "跟随角色",
                              local: "本机",
                              asset: "录音",
                              mute: "静音",
                            }[c.source]
                          : k === "move"
                            ? c.motion
                            : c.mood}
                  </small>
                </span>
              ))}
            </div>
            <Range
              label="强度"
              value={c.intensity}
              max={100}
              onChange={(intensity) => patch({ intensity })}
            />
            <Range
              label="句后停顿"
              value={c.pause}
              max={4000}
              step={50}
              unit=" ms"
              onChange={(pause) => patch({ pause })}
            />
          </>
        ) : (
          <>
            <div className="pf-chips">
              {(motion ? motions : moods).map((v) => (
                <button
                  key={v}
                  aria-pressed={c[prop] === v}
                  onClick={() => patch({ [prop]: v })}
                >
                  {v}
                </button>
              ))}
            </div>
            <textarea
              aria-label={motion ? "动作细节" : "神态细节"}
              maxLength={200}
              value={c[detail]}
              placeholder={
                motion
                  ? "动作细节，如慢慢抬起右手"
                  : "神态细节，如眼神迟疑、嘴角上扬"
              }
              onChange={(e) => patch({ [detail]: e.target.value })}
            />
          </>
        )}
      </fieldset>
      {!mobile && id !== "output" && (
        <Handle
          id={id}
          type="source"
          position={Position.Right}
          style={{ background: color, top: id === "line" ? "35%" : "50%" }}
        />
      )}
      {!mobile && id === "voice" && (
        <Handle
          id="line"
          type="target"
          position={Position.Left}
          style={{ background: blocks.line[2], top: "35%" }}
        />
      )}
      {!mobile &&
        id === "output" &&
        inputs.map((k, i) => (
          <Handle
            key={k}
            id={k}
            type="target"
            position={Position.Left}
            style={{ background: blocks[k][2], top: 80 + i * 35 }}
          />
        ))}
    </div>
  );
}
const types = { block: Block };
// Keep the two long wires in the gap between the upper and lower row.
function Bridge(props) {
  const { sourceX: x, sourceY: y, targetX: u, targetY: v, id, style } = props;
  const track = id === "line" ? 312 : 333;
  const left = x + 37,
    right = u - 51;
  const path =
    x < 330 && u > 705 && Math.abs(x - 294) < 20 && Math.abs(u - 750) < 20
      ? "M " +
        x +
        " " +
        y +
        " C " +
        left +
        " " +
        y +
        " " +
        (left - 18) +
        " " +
        track +
        " " +
        (left + 18) +
        " " +
        track +
        " L " +
        (right - 18) +
        " " +
        track +
        " C " +
        (right + 18) +
        " " +
        track +
        " " +
        right +
        " " +
        v +
        " " +
        u +
        " " +
        v
      : getBezierPath(props)[0];
  return <BaseEdge id={id} path={path} style={style} />;
}
const edgeTypes = { bridge: Bridge };
function Graph() {
  const { stage, save, c, toggle, busy } = useContext(C);
  const [rf, init] = useState(null);
  const nodes = (positions = {}) =>
    Object.entries(blocks).map(([id, [, , , x, y]]) => ({
      type: "block",
      id,
      data: {},
      position: positions[id] || { x, y },
      dragHandle: ".pf-handle",
    }));
  const fit = () =>
    rf?.fitView({ padding: 0.09, duration: 200, maxZoom: 1.22 });
  useEffect(() => {
    if (!rf) return;
    const frame = requestAnimationFrame(() =>
      rf.fitView({ padding: 0.09, maxZoom: 1.22 }),
    );
    return () => cancelAnimationFrame(frame);
  }, [rf]);
  const edges = inputs
    .filter((k) => !c.off.includes(k))
    .map((k) => ({
      id: k,
      type:
        !Object.keys(stage.positions || {}).length &&
        ["line", "move"].includes(k)
          ? "bridge"
          : "default",
      source: k,
      sourceHandle: k,
      target: "output",
      targetHandle: k,
      style: { stroke: blocks[k][2], strokeWidth: 2 },
      animated: !!busy,
    }));
  if (!c.off.includes("voice"))
    edges.push({
      id: "speech",
      source: "line",
      sourceHandle: "line",
      target: "voice",
      targetHandle: "line",
      style: { stroke: blocks.line[2], strokeWidth: 2 },
    });
  return (
    <div className="pf-canvas">
      <ReactFlow
        colorMode="dark"
        nodeTypes={types}
        edgeTypes={edgeTypes}
        defaultNodes={nodes(stage.positions)}
        edges={edges}
        onInit={init}
        fitView
        fitViewOptions={{ padding: 0.09, maxZoom: 1.22 }}
        minZoom={0.22}
        maxZoom={1.8}
        deleteKeyCode={null}
        nodesDraggable={!busy}
        nodesConnectable={!busy}
        onNodeDragStop={(_, n) =>
          save({ positions: { ...stage.positions, [n.id]: n.position } })
        }
        onEdgeClick={(_, edge) => {
          if (edge.id !== "line")
            toggle(edge.id === "speech" ? "voice" : edge.id);
        }}
        isValidConnection={(l) =>
          l.sourceHandle === l.targetHandle &&
          ((l.target === "output" && l.source !== "line") ||
            (l.target === "voice" && l.source === "line"))
        }
        onConnect={(l) => {
          const id = l.target === "voice" ? "voice" : l.source;
          if (c.off.includes(id)) toggle(id);
        }}
      >
        <Background gap={20} size={1.2} color="#3e494c" />
      </ReactFlow>
      <div className="pf-tools">
        <B icon={Maximize} size={15} onClick={fit}>
          适应画布
        </B>
        <B
          icon={LayoutGrid}
          size={15}
          disabled={!!busy}
          onClick={() => {
            rf.setNodes(nodes());
            save({ positions: {} });
            setTimeout(fit, 70);
          }}
        >
          整理节点
        </B>
        <small>拖动标题排版，点击连线断开，拖动同色端口接回</small>
      </div>
    </div>
  );
}
export default function Performance({ ctx, shot, close }) {
  const dialog = useRef(),
    { cast, find, scene } = ctx;
  const [shown, show] = useState(false);
  const [seed] = useState(() => ({
    lines: (shot.dialogue.match(/[\s\S]{1,500}/g) || [""]).map((text, i) =>
      defaultCue(ctx.actor(shot)?.id || "", text, i ? "" : shot.audio),
    ),
  }));
  const stage = shot.stage || seed,
    { lines, result } = stage;
  const [selected, pick] = useState(lines[0].id),
    [status, setStatus] = useState("连接中"),
    [busy, work] = useState(""),
    [notice, note] = useState(""),
    [mobile, narrow] = useState(innerWidth < 1020);
  const index = Math.max(
      0,
      lines.findIndex((c) => c.id === selected),
    ),
    c = lines[index],
    r = cast.find((a) => a.id === c.role);
  const key = stageKey(stage, cast),
    stale = result && key !== result.key;
  const check = () =>
    api(ctx.base + "/stage/status")
      .then(() => setStatus("已连接"))
      .catch(() => setStatus("未连接"));
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    show(true);
    check();
    const resize = () => narrow(innerWidth < 1020);
    window.addEventListener("resize", resize);
    return () => {
      node.close();
      window.removeEventListener("resize", resize);
    };
  }, []);
  function save(fields) {
    if (busy) return;
    note("");
    ctx.change(shot.id, (s) => ({
      stage: { ...(s.stage || seed), ...fields },
    }));
  }
  const patch = (change) => {
    if (
      (c.recordedWith || (c.audio && c.audio === shot.audio)) &&
      ("role" in change ||
        "text" in change ||
        "source" in change ||
        "audio" in change)
    )
      change = {
        source: "role",
        audio: "",
        recordedWith: undefined,
        ...change,
      };
    save({
      lines: lines.map((x) => (x.id === c.id ? { ...c, ...change } : x)),
    });
  };
  function addRole() {
    const name = prompt("输入新角色的名字（最多 50 字）")?.trim();
    if (!name) return;
    if (name.length > 50 || cast.length >= 60)
      return note("角色名字最多 50 字，每个项目最多 60 个角色");
    if (cast.some((x) => x.name === name))
      return note("角色已存在，请从列表中选择");
    const role = crypto.randomUUID();
    ctx.transform((board) =>
      board.map((a, i) =>
        i
          ? a
          : {
              ...a,
              cast: [
                ...cast,
                { id: role, name, voice: "", portrait: "", bio: "" },
              ],
            },
      ),
    );
    patch({ role, voice: "", audio: "", source: "role", rate: 0 });
  }
  function toggle(id) {
    if (busy) return;
    patch({
      off: c.off.includes(id) ? c.off.filter((k) => k !== id) : [...c.off, id],
    });
    sound("link");
  }
  function add() {
    const next = defaultCue(
      cast[(cast.indexOf(r) + 1) % cast.length]?.id || "",
    );
    const copy = [...lines];
    copy.splice(index + 1, 0, next);
    save({ lines: copy });
    pick(next.id);
    sound("add");
  }
  function move(n) {
    const copy = [...lines];
    copy.splice(index, 1);
    if (n) copy.splice(index + n, 0, c);
    else pick(copy[Math.min(index, copy.length - 1)].id);
    save({ lines: copy });
  }
  async function render(exportOnly) {
    if (busy) return;
    work(exportOnly ? "正在准备节点…" : "正在合成对白与排练片…");
    note("");
    try {
      if (!shot.stage) ctx.change(shot.id, { stage });
      if (!(await ctx.sync())) throw Error("保存失败，请检查项目版本");
      const data = await api(ctx.base + "/stage/render", {
        scene: scene.id,
        shot: shot.id,
        key,
        exportOnly,
      });
      setStatus("已连接");
      if (exportOnly) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([JSON.stringify(data.graph, null, 2)], {
            type: "application/json",
          }),
        );
        a.download = shot.title + "-ComfyUI-API.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
        note("已导出 API 工作流，录音保存在本机 ComfyUI 的 input 目录。");
      } else {
        ctx.A((old) => [...data.assets, ...old]);
        ctx.change(shot.id, (s) =>
          s.stage && stageKey(s.stage, cast) === key
            ? { stage: { ...s.stage, result: data.result } }
            : {},
        );
        if (!(await ctx.sync())) throw Error("已生成，请检查项目保存状态");
        sound("ready");
      }
    } catch (e) {
      note(e.message);
      check();
    } finally {
      work("");
    }
  }
  const name = (x) => cast.find((a) => a.id === x.role)?.name || "旁白";
  function apply(movie) {
    const dialogue = lines.map((x) => name(x) + "：" + x.text).join("\n");
    ctx.change(shot.id, {
      ...(movie ? { asset: result.video } : {}),
      audio: result.audio,
      duration: Math.max(1, Math.ceil(result.seconds)),
      dub: { ...shot.dub, record: undefined, original: 0, gain: 1 },
      ...(dialogue.length <= 2000 ? { dialogue } : {}),
    });
    note(
      (movie ? "排练片和对白" : "对白") +
        "已应用，镜头时长已同步" +
        (dialogue.length > 2000 ? "。台词过长，完整文本仅保存在表演节点" : ""),
    );
  }
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="角色表演"
      className="pf"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <C.Provider
        value={{
          ctx,
          c,
          r,
          index,
          shot,
          stage,
          save,
          patch,
          toggle,
          addRole,
          busy,
        }}
      >
        <div className="pf-bar">
          <Drama size={22} />
          <strong>角色表演</strong>
          <span>
            {scene.title}　/　{shot.title}
          </span>
          <div className="spacer" />
          <button
            className={"pf-status " + (status === "已连接" ? "online" : "")}
            onClick={check}
            title="重新检查本机节点"
          >
            ComfyUI · {status}
          </button>
          <B
            icon={Download}
            label="导出 ComfyUI API 工作流"
            disabled={!!busy}
            size={16}
            onClick={() => render(true)}
          >
            导出节点
          </B>
          <B label="关闭角色表演" disabled={!!busy} icon={X} onClick={close} />
        </div>
        <div className="pf-body">
          {mobile ? (
            <div className="pf-stack">
              {Object.keys(blocks).map((id) => (
                <Block key={id} id={id} mobile />
              ))}
            </div>
          ) : (
            shown && <Graph />
          )}
          <div className="pf-side">
            <div className="pf-row">
              <strong>对白顺序</strong>
              <small>{lines.length} / 16</small>
              <div className="spacer" />
              <B
                icon={Plus}
                size={15}
                disabled={!!busy || lines.length >= 16}
                onClick={add}
              >
                添加一句
              </B>
            </div>
            <div className="pf-cues">
              {lines.map((x, i) => (
                <button
                  key={x.id}
                  disabled={!!busy}
                  aria-pressed={i === index}
                  onClick={() => {
                    pick(x.id);
                    note("");
                  }}
                >
                  <b>{String(i + 1).padStart(2, "0")}</b>
                  <div>
                    <strong>{name(x)}</strong>
                    <span>{x.text || "无声动作"}</span>
                  </div>
                  <small>
                    {x.off.includes("move") ? "" : x.motion}
                    <br />
                    {x.off.includes("face") ? "" : x.mood}
                  </small>
                </button>
              ))}
            </div>
            <div className="pf-row">
              <B
                icon={ChevronUp}
                size={14}
                disabled={!!busy || !index}
                onClick={() => move(-1)}
              >
                上移
              </B>
              <B
                icon={ChevronDown}
                size={14}
                disabled={!!busy || index === lines.length - 1}
                onClick={() => move(1)}
              >
                下移
              </B>
              <div className="spacer" />
              <B
                label="删除这一句"
                icon={Trash2}
                size={15}
                disabled={!!busy || lines.length === 1}
                onClick={() => move(0)}
              />
            </div>
            <hr />
            <Portrait
              {...{ ctx, shot, stage, close, busy, work, note, notice }}
            />
            <details className="pf-legacy">
              <summary>本机简绘排练与单独配音</summary>
              <div className="pf-row">
                <strong>排练预览</strong>
                <small>
                  {result
                    ? stale
                      ? "内容已变更，请重新排练"
                      : result.seconds.toFixed(1) + " 秒"
                    : "MP4 + WAV"}
                </small>
              </div>
              {result ? (
                <>
                  <video controls playsInline src={find(result.video)?.url} />
                  <div className="pf-row">
                    <B
                      disabled={!!busy || stale}
                      icon={Check}
                      size={14}
                      onClick={() => apply(false)}
                    >
                      应用整段配音
                    </B>
                    <B disabled={!!busy || stale} onClick={() => apply(true)}>
                      应用排练片
                    </B>
                    <a
                      href={find(result.audio)?.url}
                      download={find(result.audio)?.name}
                      title="下载对白 WAV"
                    >
                      <Download size={15} />
                    </a>
                  </div>
                </>
              ) : (
                <div className="pf-empty">
                  <Clapperboard size={25} />
                  运行后在这里查看整段表演
                </div>
              )}
              <small>
                本机排练用简绘人物演示动作、神态和口型。细节文字随指令发送到视频生成。应用后会同步镜头时长。
              </small>
              {status === "未连接" && (
                <small>请启动 npm run comfy 后点击顶部重新连接</small>
              )}

              <B
                className="pf-run"
                disabled={!!busy}
                icon={busy ? LoaderCircle : Play}
                size={16}
                onClick={() => render(false)}
              >
                {busy || "运行排练"}
              </B>
              <details>
                <summary>查看表演指令</summary>
                <p>{directions(stage, cast)}</p>
              </details>
              <B
                icon={Film}
                size={15}
                disabled={!!busy}
                onClick={() => {
                  if (!shot.stage) ctx.change(shot.id, { stage });
                  close();
                  ctx.open("doubao", { kind: "video", ids: [shot.id] });
                }}
              >
                进入豆包视频生成
              </B>
            </details>
            {shot.stage && (
              <button
                disabled={!!busy}
                onClick={() => {
                  if (
                    confirm(
                      "移除此镜头的表演节点？已应用的画面、配音和素材库文件会保留。",
                    )
                  ) {
                    ctx.change(shot.id, { stage: undefined });
                    close();
                  }
                }}
              >
                移除表演节点
              </button>
            )}
          </div>
        </div>
      </C.Provider>
    </dialog>,
    document.body,
  );
}
