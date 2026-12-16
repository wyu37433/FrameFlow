import React, { useEffect, useState, useRef } from "react";
import {
  Workflow as WorkflowIcon,
  ArrowLeftRight,
  MessagesSquare,
  Menu,
  LayoutGrid,
  Group,
  Scissors,
  FolderTree,
  Upload,
  Share2,
  CloudCheck,
  CloudAlert,
  CloudUpload,
  X,
  PanelRight,
  Plus,
  Ellipsis,
  ListFilter,
  Search,
  FolderUp,
  Sparkle,
  LibraryBig,
  Minus,
  Undo2,
  Redo2,
  ArrowRight,
  Layers3,
  Play,
  FileImage,
  Clapperboard,
  ChevronDown,
  Settings,
  CircleHelp,
  Pencil,
  GripVertical,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Sparkles,
  Image as ImageIcon,
  FolderOpen,
  PanelLeft,
  Check,
} from "lucide-react";
import { Button as B, Media, Modal } from "./shared";
import { SoundButton } from "./sound/Controls";
import { sound } from "./sound/audio";
import Conversation from "./Conversation";
import Canvas from "./Canvas";
import "./flow.css";
const Workflow = React.lazy(() => import("./Workflow"));
import { useMarquee, PickMark, PickBar } from "./Marquee";
import { ViewTransition } from "./LeWitt";

const modes = [
  ["list", "列表", Menu],
  ["grid", "宫格", LayoutGrid],
  ["canvas", "画布", Group],
  ["flow", "工作流", WorkflowIcon],
];
const accept =
  "image/png,image/jpeg,image/webp,image/gif,video/quicktime,video/mp4,video/webm,audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4";
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
function Entry({ icon, children, onClick, ...props }) {
  return (
    <B icon={icon} size={15} onClick={onClick} {...props}>
      {children}
    </B>
  );
}
function Banner({ launch, close, pool }) {
  return (
    <div className="ff-banner">
      <span className="ff-star">✳</span>
      <strong>
        {pool
          ? "豆包多账号生成图片和视频，自动均分任务"
          : "帧序 · 从剧本拆分到分镜编排"}
      </strong>
      {pool && (
        <span className="ff-limits">
          最多 <b>8</b> 个账号　单批 <b>60</b> 镜
        </span>
      )}
      <B onClick={launch}>
        {pool ? "打开账号池" : "查看指南"}
        <ArrowRight size={14} />
      </B>
      <B label="关闭横幅" icon={X} size={17} onClick={close} />
    </div>
  );
}

function Start({ uploadFiles, open, read, zoom, browse }) {
  return (
    <div
      className="ff-start"
      style={{ "--intro-size": Math.min(1.55, zoom / 70) }}
    >
      <div className="ff-welcome">开始创作</div>
      <div>
        {read
          ? "项目中还没有分镜或素材"
          : "和 Agent 聊聊你的想法，或直接上传素材，开启创作"}
      </div>
      {!read && (
        <div className="ff-launch">
          <Entry icon={WorkflowIcon} onClick={browse}>
            数字人预设
          </Entry>
          <Entry icon={Upload} onClick={() => uploadFiles(false)}>
            上传文件
          </Entry>
          <Entry icon={FolderUp} onClick={() => uploadFiles(true)}>
            上传文件夹
          </Entry>
          <Entry icon={Sparkle} onClick={() => open("aiImage")}>
            生成素材
          </Entry>
          <Entry icon={LibraryBig} onClick={() => open("assets")}>
            从资产库导入
          </Entry>
        </div>
      )}
    </div>
  );
}

function Timeline({
  scene,
  chosen,
  select,
  edit,
  replace,
  change,
  read,
  open,
  find,
  hide,
  add,
}) {
  const shots = scene.shots,
    shot = chosen || shots[0],
    index = shots.indexOf(shot);
  function move(from, to) {
    if (
      read ||
      !Number.isInteger(from) ||
      from >= shots.length ||
      from < 0 ||
      to < 0 ||
      to >= shots.length ||
      from === to
    )
      return;
    const next = [...shots];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    replace(next);
    select(item.id);
    sound("land");
  }
  return (
    <div className="ff-timeline">
      <div className="ff-strip">
        <strong>剪辑 · {shots.reduce((n, s) => n + s.duration, 0)} 秒</strong>
        <B
          icon={Play}
          size={13}
          disabled={!shots.length}
          onClick={() => open("preview")}
        >
          播放
        </B>
        <div className="spacer" />
        {shot && !read && (
          <>
            <B
              label="镜头前移"
              icon={ChevronLeft}
              size={15}
              disabled={index === 0}
              onClick={() => move(index, index - 1)}
            />
            <B
              label="镜头后移"
              icon={ChevronRight}
              size={15}
              disabled={index === shots.length - 1}
              onClick={() => move(index, index + 1)}
            />
            <input
              key={shot.id + "-" + shot.duration}
              type="number"
              min="1"
              max="600"
              step="0.1"
              aria-label="剪辑时长"
              defaultValue={shot.duration}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.target.blur();
              }}
              onBlur={(e) => {
                const time = +e.target.value;
                if (time >= 1 && time <= 600 && time !== shot.duration)
                  change(shot.id, { duration: time });
                else e.target.value = shot.duration;
              }}
            />{" "}
            秒
          </>
        )}
        <B icon={X} label="关闭剪辑" size={15} onClick={hide} />
      </div>
      <div className="ff-track">
        {shots.map((s, i) => (
          <B
            key={s.id}
            className={s === shot ? "on" : ""}
            style={{ width: clamp(s.duration * 28, 84, 260) }}
            draggable={!read}
            onDragStart={(e) =>
              e.dataTransfer.setData("frame-index", String(i))
            }
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const f = e.dataTransfer.getData("frame-index");
              if (f !== "") move(Number(f), i);
            }}
            onClick={() => select(s.id)}
            onDoubleClick={() => edit(s.id)}
          >
            <Media a={find(s.asset)} />
            <span>
              {i + 1} · {s.duration}s
            </span>
          </B>
        ))}
        {!read && <B icon={Plus} label="剪辑添加分镜" onClick={() => add()} />}
      </div>
    </div>
  );
}

function Files({ ctx, mode, zoom, filter, assets, query, inspect, reference }) {
  const {
    scene,
    selected,
    select,
    read,
    edit,
    find,
    open,
    apply,
    add,
    moveAfter,
    upload,
  } = ctx;
  const fits = (name) =>
    name.toLowerCase().includes(query.trim().toLowerCase());
  const shots = scene.shots.filter(
    (s) =>
      ["全部", "分镜"].includes(filter) && fits(s.title + " " + s.description),
  );
  const media = assets.filter(
    (a) =>
      (filter === "全部" ||
        a.mime.startsWith(
          { 图片: "image", 视频: "video", 音频: "audio" }[filter] || "none",
        )) &&
      fits(a.name),
  );
  const pick = useMarquee(
    [...shots, ...media].map((o) => o.id),
    JSON.stringify([scene.id, mode, filter, query]),
  );
  return (
    <>
      <div
        {...pick.files}
        className={"ff-browser " + mode}
        style={{ "--card": zoom * 2.8 + "px", "--preview": zoom * 1.52 + "px" }}
      >
        <div className="ff-group">
          <B onClick={() => open("scenes")}>
            <Clapperboard size={15} />
            <strong>{scene.title}</strong>
            <ChevronDown size={13} />
          </B>
          <div className="spacer" />
          {!read && (
            <>
              <B
                label="添加场次"
                icon={Plus}
                size={14}
                onClick={() => open("newScene")}
              />
              <B
                label="添加分镜"
                icon={FilePlus2}
                size={14}
                onClick={() => add()}
              >
                分镜
              </B>
            </>
          )}
        </div>
        <div className="ff-set">
          {shots.map((s) => {
            const i = scene.shots.indexOf(s);
            return (
              <div
                className={
                  "ff-file " +
                  (!pick.picked.size && selected === s.id ? "picked" : "")
                }
                data-pick={s.id}
                data-marked={pick.picked.has(s.id) || undefined}
                key={s.id}
                data-row={s.id}
                onClick={() => select(s.id)}
                onDoubleClick={() => edit(s.id)}
                draggable={!read}
                onDragStart={(e) => e.dataTransfer.setData("shot", s.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  if (read) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const from = e.dataTransfer.getData("shot"),
                    asset = e.dataTransfer.getData("asset");
                  if (asset) apply(asset, s.id);
                  else if (
                    from &&
                    from !== s.id &&
                    scene.shots.some((o) => o.id === from)
                  )
                    moveAfter(from, s.id);
                  else if (e.dataTransfer.files.length)
                    upload(e.dataTransfer.files, s.id).catch(() => {});
                }}
              >
                <PickMark pick={pick} id={s.id} name={s.title} />
                {mode === "list" && !read && <GripVertical size={13} />}
                <B
                  className="ff-mini"
                  label={"查看" + s.title}
                  onClick={(e) => {
                    e.stopPropagation();
                    select(s.id);
                    find(s.asset) ? inspect(find(s.asset)) : edit(s.id);
                  }}
                >
                  <Media a={find(s.asset)} />
                  <time>{s.duration}s</time>
                </B>
                <div className="ff-description">
                  <strong>
                    {String(i + 1).padStart(2, "0")}　{s.title}
                  </strong>
                  <small>
                    {s.kind}　{s.description}
                  </small>
                </div>
                <div className="ff-rowtools">
                  <B
                    icon={MessagesSquare}
                    label={"引用" + s.title}
                    size={14}
                    onClick={() => reference(s.title)}
                  />
                  <B
                    icon={Pencil}
                    label={"编辑" + s.title}
                    size={14}
                    onClick={() => edit(s.id)}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {!!media.length && (
          <>
            <div className="ff-group">
              <B icon={FileImage} size={15} onClick={() => open("assets")}>
                素材库 · {media.length}
              </B>
            </div>
            <div className="ff-set">
              {media.map((a) => (
                <div
                  key={a.id}
                  className="ff-file"
                  data-pick={a.id}
                  data-marked={pick.picked.has(a.id) || undefined}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("asset", a.id)}
                >
                  <PickMark pick={pick} id={a.id} name={a.name} />
                  <B
                    label={"查看素材" + a.name}
                    className="ff-mini"
                    onClick={() => inspect(a)}
                  >
                    <Media a={a} />
                  </B>
                  <div className="ff-description">
                    <strong>{a.name}</strong>
                    <small>{a.mime}</small>
                  </div>
                  <div className="ff-rowtools">
                    <B
                      icon={MessagesSquare}
                      label={"引用" + a.name}
                      size={14}
                      onClick={() => reference(a.name)}
                    />
                    {!read && (
                      <B
                        label={"用" + a.name + "添加分镜"}
                        icon={Plus}
                        size={15}
                        onClick={() => apply(a.id, "new")}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {!media.length && !shots.length && (
          <div className="ff-quiet">没有匹配的项目文件</div>
        )}
        {pick.rectangle}
      </div>
      <PickBar
        pick={pick}
        read={read}
        shots={shots.filter((s) => pick.picked.has(s.id))}
        media={media.filter((a) => pick.picked.has(a.id))}
        onVideo={
          ctx.me.local
            ? (items) =>
                items.length > 60
                  ? ctx.toast("一次最多分配 60 镜")
                  : ctx.open("doubao", {
                      kind: "video",
                      ids: items.map((a) => a.id),
                    })
            : null
        }
        batch={ctx.batch}
        reference={reference}
      />
    </>
  );
}

export default function Workspace(ctx) {
  const {
    doc,
    list,
    project,
    status,
    selected,
    read,
    scene,
    me,
    open,
    add,
    undo,
    redo,
    canUndo,
    canRedo,
    toast,
    switchProject,
    replay,
    jump,
    upload,
    all,
    action,
    apply,
  } = ctx;
  const assets = all.filter((a) => !a.id.startsWith("demo"));
  const pref = "ff:layout:" + project.id;
  const params = new URLSearchParams(location.search);
  const initial = () => {
    try {
      return JSON.parse(localStorage.getItem(pref)) || {};
    } catch {
      return {};
    }
  };
  const [saved] = useState(initial),
    [mode, view] = useState(
      () =>
        modes.find((m) => m[0] === (params.get("view") || saved.mode))?.[0] ||
        "list",
    ),
    [flowChat, toggleFlowChat] = useState(false),
    [flowProjects, toggleFlowProjects] = useState(false),
    [banner, showBanner] = useState(() => localStorage.ffBanner !== "off"),
    [projects, showProjects] = useState(saved.projects ?? true),
    [chat, showChat] = useState(saved.chat ?? true),
    [reverse, swap] = useState(saved.reverse ?? false),
    [files, show] = useState(true),
    [navigation, tree] = useState(false),
    [search, searching] = useState(false),
    [query, Q] = useState(""),
    [filter, F] = useState("全部"),
    [timeline, cut] = useState(false),
    [zoom, scale] = useState(70),
    [menu, popup] = useState(""),
    [preview, inspect] = useState(null),
    [sending, progress] = useState(""),
    [attach, referenceTo] = useState(null),
    [mobile, narrow] = useState(() => innerWidth <= 850),
    [overlay, drawer] = useState(""),
    [chatWidth, width] = useState(saved.chatWidth || 348);
  const input = useRef(),
    folder = useRef(),
    pending = useRef(false),
    busy = useRef(false),
    root = useRef();
  const [renaming, rename] = useState(null),
    [dropTarget, dropOn] = useState(null);
  const anchor = useRef(null);
  const pool = me.local && !read;
  const showTree = () => {
    show(true);
    tree(!navigation);
    searching(false);
    Q("");
    drawer("");
  };
  const [library, setLibrary] = useState(() =>
    !read && params.get("presets") === "1" ? { type: "people" } : null,
  );
  function browse() {
    changeView("flow");
    setLibrary({ type: "people" });
  }
  function presets(value) {
    if (!value && params.has("presets")) {
      const url = new URL(location.href);
      url.searchParams.delete("presets");
      history.replaceState(null, "", url);
    }
    setLibrary(value);
  }
  const changeView = (id) => {
    show(true);
    view(id);
    drawer("");
    if (id === "flow") tree(false);
    if (id === "canvas" || id === "flow") {
      F("全部");
      searching(false);
      Q("");
    }
    if (mode !== id || !files) sound("switch");
  };
  function handleChat() {
    if (!mobile && mode === "flow") return toggleFlowChat(!flowChat);
    if (mobile) drawer(overlay === "chat" ? "" : "chat");
    else {
      if (chat) show(true);
      showChat(!chat);
    }
  }
  function handleProjects() {
    if (!mobile && mode === "flow") return toggleFlowProjects(!flowProjects);
    if (mobile) drawer(overlay === "projects" ? "" : "projects");
    else showProjects(!projects);
  }
  function reference(name) {
    showChat(true);
    if (mobile) drawer("chat");
    referenceTo({ name });
  }
  function showFiles() {
    show(true);
    drawer("");
    if (mode === "canvas" && !scene.shots.length) view("list");
    Q("");
    F("全部");
  }
  function toggle(id) {
    popup(menu === id ? "" : id);
  }
  useEffect(() => {
    try {
      localStorage.setItem(
        pref,
        JSON.stringify({ mode, projects, chat, reverse, chatWidth }),
      );
    } catch {}
  }, [mode, projects, chat, reverse, chatWidth]);
  useEffect(() => {
    const size = () => narrow(innerWidth <= 850);
    const outside = (e) => {
      if (!e.target.closest(".ff-dropdown")) popup("");
    };
    const keys = (e) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape" && !e.defaultPrevented) {
        popup("");
        drawer("");
        tree(false);
        searching(false);
        Q("");
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "z" &&
        !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) &&
        mode !== "canvas"
      ) {
        e.preventDefault();
        if (!read && !document.querySelector(".wf-run"))
          (e.shiftKey ? redo : undo)();
      }
    };
    window.addEventListener("resize", size);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", keys);
    return () => {
      window.removeEventListener("resize", size);
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", keys);
    };
  }, [mode, undo, redo, read]);
  function uploadFiles(dir, ref = false) {
    pending.current = ref;
    (dir ? folder : input).current.click();
  }
  async function receive(raw, ref = false) {
    if (read || busy.current) return;
    const items = Array.from(raw).filter(
      (f) =>
        accept.split(",").includes(f.type) ||
        /\.(png|jpe?g|webp|gif|mov|mp4|webm|mp3|wav|ogg|m4a)$/i.test(f.name),
    );
    if (!items.length) return toast("请选择图片、视频或音频文件");
    busy.current = true;
    let count = 0,
      failed = 0;
    const names = [];
    try {
      for (const f of items) {
        progress("上传中 " + (count + failed + 1) + " / " + items.length);
        try {
          const [a] = await upload([f], undefined, undefined, { quiet: true });
          if (a) {
            count++;
            names.push(a.name);
          }
        } catch {
          failed++;
        }
      }
      if (count) {
        sound(failed ? "set" : "ready");
        showFiles();
        view("list");
        if (ref) reference(names.join(" @"));
      }
      toast(
        "已上传 " +
          count +
          " 项" +
          (failed ? "，失败 " + failed + " 项" : "") +
          (items.length < raw.length ? "，跳过不支持的文件" : ""),
      );
    } finally {
      busy.current = false;
      progress("");
    }
  }
  function go(s, shot) {
    jump(s, shot);
    Q("");
    F("全部");
    tree(false);
    drawer("");
    show(true);
    requestAnimationFrame(() => {
      if (shot) {
        if (mode === "canvas" || mode === "flow") action.current.focus?.(shot);
        else
          root.current
            .querySelector('[data-row="' + shot.id + '"]')
            ?.scrollIntoView({ block: "nearest" });
      }
    });
  }
  function choose(fn) {
    popup("");
    fn();
  }
  const empty =
    !scene.shots.length &&
    !assets.length &&
    !query &&
    filter === "全部" &&
    doc.board.length === 1;
  const activeChat = mobile
    ? overlay === "chat"
    : mode === "flow"
      ? flowChat
      : chat || !files;
  const activeProjects = mobile
    ? overlay === "projects"
    : mode === "flow"
      ? flowProjects
      : projects;
  const title = doc.title;
  return (
    <div ref={root} className="ff-work">
      {banner && mode !== "flow" && (
        <Banner
          pool={pool}
          launch={() => open(pool ? "doubao" : "help")}
          close={() => {
            showBanner(false);
            localStorage.ffBanner = "off";
          }}
        />
      )}
      <div className="ff-head">
        <B label="重播开场动画" className="ff-mark" onClick={replay}>
          <i />
        </B>
        <B className="ff-name" onClick={() => open("projects")}>
          <strong>{title}</strong>
        </B>
        {(!activeProjects || mobile) && (
          <B
            label="我的项目"
            icon={PanelLeft}
            size={16}
            onClick={handleProjects}
          />
        )}
        <div className="spacer" />
        <div className="ff-views">
          <B
            label="交换对话与文件位置"
            icon={ArrowLeftRight}
            size={14}
            onClick={() => swap(!reverse)}
          />
          <B
            className={activeChat ? "on" : ""}
            label="对话"
            icon={MessagesSquare}
            size={14}
            onClick={handleChat}
          >
            <span>对话</span>
          </B>
          <div className="ff-grouped">
            {modes.map(([id, label, Icon]) => (
              <B
                key={id}
                label={label}
                className={mode === id && files ? "on" : ""}
                icon={Icon}
                size={14}
                onClick={() => changeView(id)}
              >
                <span>{label}</span>
              </B>
            ))}
          </div>
          <B
            icon={Scissors}
            size={14}
            label="剪辑"
            className={timeline ? "on" : ""}
            onClick={() => {
              show(true);
              drawer("");
              cut(!timeline);
            }}
          >
            <span>剪辑</span>
          </B>
          <B
            icon={FolderTree}
            size={14}
            label="导航栏"
            className={navigation ? "on" : ""}
            onClick={showTree}
          >
            <span>导航栏</span>
          </B>
        </div>
        <div className="ff-divider" />
        <B
          icon={Upload}
          size={14}
          className="ff-export"
          label="导出"
          onClick={() => open("save")}
        >
          <span>导出</span>
        </B>
        <div className="ff-divider" />
        <div className="ff-user">
          <B
            label={read ? "只读" : status}
            icon={
              status === "已保存"
                ? CloudCheck
                : status === "保存中"
                  ? CloudUpload
                  : CloudAlert
            }
            size={15}
            onClick={() => open("save")}
          >
            <span>{read ? "只读" : status}</span>
          </B>
          {pool && (mode !== "flow" || !files) && (
            <B
              label="豆包"
              className="ff-pool"
              icon={Layers3}
              size={14}
              onClick={() => open("doubao")}
            >
              豆包 <small>账号池</small>
            </B>
          )}
          <SoundButton />
          <B
            label="分享"
            icon={Share2}
            size={14}
            onClick={() => open("share")}
          />
        </div>
        <B label="账号" className="ff-face" onClick={() => open("settings")}>
          <img src="/avatar.webp" alt="" />
        </B>
      </div>
      <div
        className={
          "ff-columns " +
          (reverse ? "reverse " : "") +
          (!files && !mobile ? "chat-only" : "")
        }
        style={{ "--chat-width": chatWidth + "px" }}
      >
        {mobile && overlay && (
          <div className="ff-veil" onClick={() => drawer("")} />
        )}
        {activeProjects && (
          <div className="ff-panel ff-projects">
            <div className="ff-strip">
              <strong>我的项目</strong>
              <div className="spacer" />
              <B
                label="新建项目"
                className="ff-extra"
                icon={Plus}
                size={15}
                onClick={() => open("newProject")}
              />
              <B
                label="收起项目栏"
                icon={PanelRight}
                size={15}
                onClick={handleProjects}
              />
            </div>
            <div className="ff-items">
              {list.map((p) => (
                <B
                  label={"切换到" + (p.id === project.id ? title : p.title)}
                  key={p.id}
                  className={p.id === project.id ? "on" : ""}
                  onClick={() => {
                    drawer("");
                    if (p.id !== project.id) switchProject(p.id);
                    else open("projects");
                  }}
                >
                  <i className="ff-tiny" />
                  <strong>{p.id === project.id ? title : p.title}</strong>
                </B>
              ))}
              <B
                className="ff-extra"
                icon={Plus}
                size={15}
                onClick={() => open("newProject")}
              >
                新建
              </B>
            </div>
          </div>
        )}
        <div className="ff-chat-wrap" hidden={!activeChat}>
          <Conversation
            {...ctx}
            hide={handleChat}
            uploadFiles={uploadFiles}
            showFiles={showFiles}
            attach={attach}
          />
          <div
            className="ff-resize"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                width((v) =>
                  clamp(
                    v + e.movementX * (reverse ? -1 : 1),
                    290,
                    Math.min(innerWidth * 0.46, 650),
                  ),
                );
            }}
          />
        </div>
        {(files || mobile) && (
          <div
            className={
              "ff-panel ff-files" + (mode === "flow" ? " ff-flow-mode" : "")
            }
          >
            <div className="ff-filezone">
              <div className="ff-strip">
                <strong>{sending || "项目文件"}</strong>
                <div className="spacer" />
                {scene.shots.length > 0 && (
                  <B
                    icon={Play}
                    size={13}
                    label="预览"
                    onClick={() => open("preview")}
                  >
                    预览
                  </B>
                )}
                <div className="ff-dropdown">
                  <B
                    icon={Ellipsis}
                    label="项目操作"
                    size={16}
                    onClick={() => toggle("options")}
                  />
                  {menu === "options" && (
                    <div className="ff-pop">
                      {[
                        ["scenes", "项目场次", Clapperboard],
                        ["assets", "素材", ImageIcon],
                        ["ai", pool ? "豆包创作" : "AI 创作", Sparkles],
                        ...(pool ? [["doubao", "豆包账号池", Layers3]] : []),
                        ["share", "分享项目", Share2],
                        ["settings", "设置", Settings],
                        ["help", "帮助", CircleHelp],
                      ].map(([id, label, I]) => (
                        <Entry
                          key={id}
                          icon={I}
                          onClick={() => choose(() => open(id))}
                        >
                          {label}
                        </Entry>
                      ))}
                    </div>
                  )}
                </div>
                <div className="ff-dropdown">
                  <B
                    label="筛选项目文件"
                    icon={ListFilter}
                    size={15}
                    className={filter === "全部" ? "" : "on"}
                    onClick={() => toggle("filter")}
                  />
                  {menu === "filter" && (
                    <div className="ff-pop">
                      {["全部", "分镜", "图片", "视频", "音频"].map((f) => (
                        <B
                          key={f}
                          onClick={() =>
                            choose(() => {
                              if (mode === "canvas") view("list");
                              F(f);
                            })
                          }
                        >
                          {f}
                          {filter === f && <Check size={14} />}
                        </B>
                      ))}
                    </div>
                  )}
                </div>
                {!read && (
                  <div className="ff-dropdown">
                    <B
                      icon={Plus}
                      size={16}
                      label="添加项目文件"
                      onClick={() => toggle("add")}
                    />
                    {menu === "add" && (
                      <div className="ff-pop">
                        {[
                          [WorkflowIcon, "数字人预设", browse],
                          [FilePlus2, "新建分镜", () => add()],
                          [Clapperboard, "新增场次", () => open("newScene")],
                          [Upload, "上传文件", () => uploadFiles(false)],
                          [FolderUp, "上传文件夹", () => uploadFiles(true)],
                          [Sparkle, "生成素材", () => open("aiImage")],
                          [LibraryBig, "从资产库导入", () => open("assets")],
                        ].map(([icon, label, fn]) => (
                          <Entry
                            key={label}
                            icon={icon}
                            onClick={() => choose(fn)}
                          >
                            {label}
                          </Entry>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {!mobile && (
                  <B
                    icon={X}
                    label="收起项目文件"
                    size={16}
                    onClick={() => {
                      show(false);
                      showChat(true);
                    }}
                  />
                )}
              </div>
              {search && (
                <div className="ff-search">
                  <Search size={15} />
                  <input
                    type="search"
                    placeholder="搜索项目文件"
                    autoFocus
                    value={query}
                    onChange={(e) => Q(e.target.value)}
                  />
                  <B
                    label="关闭搜索"
                    icon={X}
                    size={15}
                    onClick={() => {
                      searching(false);
                      Q("");
                    }}
                  />
                </div>
              )}
              <div
                className="ff-page"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  if (mode === "canvas" || mode === "flow") return;
                  e.preventDefault();
                  if (e.dataTransfer.files.length)
                    receive(e.dataTransfer.files);
                  else if (e.dataTransfer.getData("asset") && !read)
                    apply(e.dataTransfer.getData("asset"), "new");
                }}
              >
                {mode === "flow" ? (
                  <React.Suspense
                    fallback={<div role="status">正在载入工作流…</div>}
                  >
                    <Workflow
                      key={scene.id}
                      {...ctx}
                      library={library}
                      setLibrary={presets}
                    />
                  </React.Suspense>
                ) : mode === "canvas" ? (
                  <Canvas {...ctx} />
                ) : (
                  <>
                    {empty ? (
                      <Start
                        {...ctx}
                        browse={browse}
                        uploadFiles={uploadFiles}
                        zoom={zoom}
                      />
                    ) : (
                      <Files
                        ctx={ctx}
                        mode={mode}
                        filter={filter}
                        query={query}
                        zoom={zoom}
                        assets={assets}
                        inspect={inspect}
                        reference={reference}
                      />
                    )}
                    <div className="ff-bottom">
                      <div>
                        <B
                          label="缩小"
                          icon={Minus}
                          size={12}
                          disabled={zoom <= 40}
                          onClick={() => scale(zoom - 10)}
                        />
                        <B label="重设缩放" onClick={() => scale(70)}>
                          {zoom}%
                        </B>
                        <B
                          label="放大"
                          icon={Plus}
                          size={12}
                          disabled={zoom >= 140}
                          onClick={() => scale(zoom + 10)}
                        />
                      </div>
                      <div>
                        <B
                          label="撤销"
                          icon={Undo2}
                          size={15}
                          disabled={!canUndo}
                          onClick={undo}
                        />
                        <B
                          label="重做"
                          icon={Redo2}
                          size={15}
                          disabled={!canRedo}
                          onClick={redo}
                        />
                      </div>
                    </div>
                  </>
                )}
                <ViewTransition mode={mode} timeline={timeline} scene={scene} />
              </div>
              {timeline && <Timeline {...ctx} hide={() => cut(false)} />}
              {navigation && (
                <div className="ff-tree">
                  <div className="ff-strip">
                    <strong>导航栏</strong>
                    <div className="spacer" />
                    <B
                      label="关闭导航栏"
                      icon={X}
                      onClick={() => tree(false)}
                    />
                  </div>
                  {doc.board.map((s) => (
                    <React.Fragment key={s.id}>
                      <Entry icon={FolderOpen} onClick={() => go(s)}>
                        <strong>{s.title}</strong>
                      </Entry>
                      {s.shots.map((item, i) => {
                        const current = scene.id === s.id;
                        if (renaming === item.id && current && !read)
                          return (
                            <input
                              key={item.id}
                              className="ff-title"
                              aria-label="重命名分镜"
                              maxLength={80}
                              autoFocus
                              defaultValue={item.title}
                              onFocus={(e) => e.target.select()}
                              onKeyDown={(e) => {
                                if (
                                  e.key === "Enter" &&
                                  !e.nativeEvent.isComposing
                                )
                                  e.target.blur();
                                if (e.key === "Escape") {
                                  e.target.value = item.title;
                                  e.target.blur();
                                }
                              }}
                              onBlur={(e) => {
                                const title = e.target.value.trim();
                                if (title && title !== item.title)
                                  ctx.change(item.id, { title });
                                rename(null);
                              }}
                            />
                          );
                        return (
                          <Entry
                            key={item.id}
                            className="ff-indent"
                            icon={Clapperboard}
                            data-current={selected === item.id || undefined}
                            data-drop={dropTarget === item.id || undefined}
                            title={
                              current && !read
                                ? "双击改名，拖动调整镜头次序"
                                : item.title
                            }
                            draggable={current && !read}
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                "application/x-frameflow-shot",
                                item.id,
                              );
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            onDragOver={(e) => {
                              if (
                                current &&
                                !read &&
                                e.dataTransfer.types.includes(
                                  "application/x-frameflow-shot",
                                )
                              ) {
                                e.preventDefault();
                                dropOn(item.id);
                              }
                            }}
                            onDragLeave={() => dropOn(null)}
                            onDragEnd={() => dropOn(null)}
                            onDrop={(e) => {
                              const id = e.dataTransfer.getData(
                                "application/x-frameflow-shot",
                              );
                              if (
                                read ||
                                !current ||
                                !id ||
                                id === item.id ||
                                !s.shots.some((a) => a.id === id)
                              )
                                return;
                              e.preventDefault();
                              e.stopPropagation();
                              dropOn(null);
                              const next = s.shots.filter((a) => a.id !== id);
                              next.splice(
                                i,
                                0,
                                s.shots.find((a) => a.id === id),
                              );
                              ctx.replace(next);
                              sound("land");
                            }}
                            onDoubleClick={() => {
                              if (current && !read) rename(item.id);
                            }}
                            onClick={(e) => {
                              if (!current || mode !== "canvas")
                                return go(s, item);
                              const from = s.shots.findIndex(
                                (a) => a.id === anchor.current,
                              );
                              if (e.shiftKey && from !== -1) {
                                action.current.choose?.(
                                  s.shots
                                    .slice(
                                      Math.min(i, from),
                                      Math.max(i, from) + 1,
                                    )
                                    .map((a) => a.id),
                                );
                                return;
                              }
                              if (e.ctrlKey || e.metaKey) {
                                action.current.toggle?.(item.id);
                                return;
                              }
                              anchor.current = item.id;
                              action.current.clear?.();
                              ctx.select(item.id);
                              action.current.focus?.(item);
                            }}
                          >
                            <strong>{item.title}</strong>
                          </Entry>
                        );
                      })}
                    </React.Fragment>
                  ))}
                  <Entry
                    icon={LibraryBig}
                    onClick={() => {
                      tree(false);
                      open("assets");
                    }}
                  >
                    素材库
                  </Entry>
                </div>
              )}
            </div>
            <div className="ff-rail">
              <B
                icon={FolderTree}
                size={16}
                label="项目目录"
                onClick={showTree}
              />
              <B
                icon={Search}
                size={16}
                label="搜索"
                onClick={() => {
                  if (mode === "canvas") view("list");
                  tree(false);
                  searching(!search);
                  Q("");
                }}
              />
            </div>
          </div>
        )}
      </div>
      {[false, true].map((dir) => (
        <input
          hidden
          key={String(dir)}
          type="file"
          aria-label={dir ? "文件夹选择" : "文件选择"}
          accept={accept}
          multiple
          ref={dir ? folder : input}
          {...(dir ? { webkitdirectory: "" } : {})}
          onChange={(e) => {
            receive(e.target.files, pending.current);
            e.target.value = "";
          }}
        />
      ))}
      {preview && (
        <Modal title={preview.name} close={() => inspect(null)} wide>
          <div className="ff-inspect">
            <Media a={preview} controls />
          </div>
          {!read && (
            <div className="row foot">
              <B
                onClick={() => {
                  inspect(null);
                  reference(preview.name);
                }}
              >
                引用到对话
              </B>
              <B
                className="primary"
                onClick={() => {
                  inspect(null);
                  apply(preview.id, "new");
                }}
              >
                添加为分镜
              </B>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
