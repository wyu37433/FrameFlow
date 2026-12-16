import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Plus, Check, Pencil, Download } from "lucide-react";
import Workspace from "./Workspace";
import { LeWitt } from "./LeWitt";
import {
  api,
  Auth,
  Modal,
  Button as B,
  blank,
  uid,
  layout,
  demo,
  download,
} from "./shared";
import { Doubao } from "./Doubao";

import { Assets, AI, Editor, SharePanel, Preview, Help } from "./panels";
import "./style.css";
import "./workspace.css";
import { sound, hush } from "./sound/audio";
import { SoundPanel } from "./sound/Controls";
import Splash, { shouldPlay } from "./intro/Splash";
import { installMagneticButtons } from "./magnetic";
import { installFeedback } from "./sound/interactions";

const key = "ffProject";
function App({ opening, play }) {
  const [state, set] = useState({}),
    [error, err] = useState(""),
    [auth, mode] = useState(""),
    [destination, transition] = useState(null);
  const { me, project } = state;
  const endTransition = React.useCallback(() => {
    transition((current) =>
      current?.pending ? { ...current, animate: false } : null,
    );
  }, []);
  async function load(id, title) {
    err("");
    if (id && project && id !== project.id) {
      const name =
        title || state.list.find((p) => p.id === id)?.title || "新项目";
      transition({
        id,
        title: name,
        pending: true,
        animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
      sound("switch");
    }
    try {
      let me = await api("/me");
      const firstVisit = !me.user && me.local && !sessionStorage.signedOut;
      if (firstVisit) {
        await api("/auth/guest", {});
        me = await api("/me");
      }
      if (!me.user) {
        set({ me });
        mode("login");
        return;
      }
      let message = "";
      if (location.hash.startsWith("#join=")) {
        try {
          id = (await api("/join", { token: location.hash.slice(6) })).id;
        } catch (e) {
          message = e.message;
        }
        history.replaceState(null, "", location.pathname);
      }
      let list = await api("/projects");
      const params = new URLSearchParams(location.search);
      // Keep existing work intact. A new local creator starts with a blank project alongside the example.
      if (
        me.local &&
        !id &&
        !message &&
        !params.has("doubao") &&
        (params.get("workspace") === "start" ||
          (firstVisit && !params.has("view")))
      ) {
        id = list.find(
          (p) => p.title === "无标题" && p.permission === "owner",
        )?.id;
        if (!id) {
          id = (await api("/projects", { title: "无标题" })).id;
          list = await api("/projects");
        }
        if (params.has("workspace"))
          window.history.replaceState(null, "", location.pathname);
      }
      const current =
        list.find((p) => p.id === (id || localStorage[key])) || list[0];
      const project = await api("/projects/" + current.id);
      localStorage[key] = current.id;
      set({ me, list, project, message, nonce: uid() });
      mode("");
    } catch (e) {
      err(e.message);
    } finally {
      transition((current) =>
        current?.pending && current.id === id && current.animate
          ? { ...current, pending: false }
          : null,
      );
    }
  }
  useEffect(() => {
    load();
    window.onhashchange = () => {
      if (location.hash) location.reload();
    };
  }, []);
  if (error)
    return (
      <div className="center">
        <p>{error}</p>
        <B className="primary" onClick={() => location.reload()}>
          重试
        </B>
      </div>
    );
  if (!project)
    return (
      <div className="center">
        <h1>
          <img src="/logo.png" /> 帧序
        </h1>
        {!opening && auth && (
          <Auth
            me={me}
            mode={auth}
            close={() => {}}
            done={() => {
              sessionStorage.removeItem("signedOut");
              load();
            }}
          />
        )}
      </div>
    );
  return (
    <>
      {destination?.pending ? (
        <div role="status" className="center">
          正在打开「{destination.title}」
        </div>
      ) : (
        <Studio play={play} key={state.nonce} {...state} load={load} />
      )}
      {destination?.animate && (
        <LeWitt
          key={destination.id}
          title={destination.title}
          caption="PROJECT"
          pending={destination.pending}
          full
          onDone={endTransition}
        />
      )}
    </>
  );
}
function Studio({ play, me, list, project, load, message }) {
  const base = "/projects/" + project.id;
  const read = project.permission === "viewer";
  const initial = { title: project.title, board: project.board };
  const [doc, setDoc] = useState(initial),
    [sid, sceneId] = useState(doc.board[0].id),
    [selected, select] = useState(doc.board[0].shots[1]?.id),
    [request, setRequest] = useState(() =>
      new URLSearchParams(location.search).get("create") === "1"
        ? { tab: "create" }
        : null,
    ),
    [modal, M] = useState(() =>
      me.local &&
      !read &&
      new URLSearchParams(location.search).get("doubao") === "1"
        ? "doubao"
        : "",
    ),
    [status, S] = useState("已保存"),
    [notice, notify] = useState(message),
    [assets, A] = useState(project.assets),
    [revise, R] = useState(null);
  const scene = doc.board.find((s) => s.id === sid) || doc.board[0],
    shots = scene.shots,
    chosen = shots.find((s) => s.id === selected);
  const undo = useRef([]),
    redo = useRef([]),
    action = useRef({}),
    timer = useRef(),
    save = useRef({ latest: initial, sent: initial, rev: project.revision });
  const all = React.useMemo(
      () => [
        ...assets.map((a) => ({
          ...a,
          url: "/api" + base + "/assets/" + a.id,
        })),
        ...demo,
      ],
      [assets, base],
    ),
    find = (id) => all.find((a) => a.id === id);
  function toast(text) {
    clearTimeout(timer.current);
    notify(text);
    timer.current = setTimeout(() => notify(""), 3600);
  }
  useEffect(() => {
    if (modal === "doubao") {
      const url = new URL(location.href);
      url.searchParams.delete("doubao");
      url.searchParams.delete("gateway");
      url.searchParams.delete("create");
      window.history.replaceState(null, "", url);
    }
    const warn = (e) => {
      const s = save.current;
      if (s.latest !== s.sent) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const flush = () => {
      if (document.hidden) sync();
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", flush);
    if (message) toast(message);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", flush);
      clearTimeout(save.current.timer);
    };
  }, []);
  async function sync() {
    const s = save.current;
    clearTimeout(s.timer);
    if (s.running) return s.running;
    if (s.sent === s.latest) {
      S("已保存");
      return true;
    }
    s.running = (async () => {
      try {
        while (s.sent !== s.latest) {
          const next = s.latest;
          const result = await api(base, { ...next, revision: s.rev }, "PUT");
          s.rev = result.revision;
          s.sent = next;
        }
        S("已保存");
        return true;
      } catch (e) {
        S(e.status === 409 ? "版本冲突" : "保存失败");
        s.error = e.message;
        toast(e.message);
        return false;
      } finally {
        s.running = null;
      }
    })();
    return s.running;
  }
  function commit(next, dir = "") {
    if (read) return;
    const s = save.current;
    const stack = dir === "undo" ? redo.current : undo.current;
    stack.push(s.latest);
    if (stack.length > 60) stack.shift();
    if (!dir) redo.current = [];
    setDoc(next);
    s.latest = next;
    S("保存中");
    clearTimeout(s.timer);
    s.timer = setTimeout(sync, 380);
  }
  function history(dir) {
    const prev = (dir === "undo" ? undo : redo).current.pop();
    if (prev) {
      const scene = prev.board.find((s) => s.id === sid) || prev.board[0];
      sceneId(scene.id);
      commit(prev, dir);
      sound(dir);
      requestAnimationFrame(() => action.current.fit?.());
    }
  }
  function replace(items) {
    const d = save.current.latest;
    commit({
      ...d,
      board: d.board.map((a) =>
        a.id === scene.id ? { ...a, shots: items } : a,
      ),
    });
  }
  // Resolve delayed uploads and voice jobs against the most recent project revision.
  function transform(fn) {
    const current = save.current.latest;
    const board = fn(current.board);
    if (board !== current.board) commit({ ...current, board });
  }
  const change = (id, patch) =>
    transform((board) =>
      board.map((a) =>
        a.id !== scene.id
          ? a
          : {
              ...a,
              shots: a.shots.map((s) =>
                s.id === id
                  ? {
                      ...s,
                      ...(typeof patch === "function" ? patch(s) : patch),
                    }
                  : s,
              ),
            },
      ),
    );
  const cast = doc.board[0].cast || [],
    lead = doc.board[0].lead;
  const actor = (s) => cast.find((c) => c.id === (s.roleId ?? lead));

  function arrange(items) {
    const cols = innerWidth < 650 ? 1 : 3;
    let nodeIndex = 0;
    const next = items.map((s, i) => ({
      ...s,
      ...layout(i, cols),
      videoNode: s.videoNode && {
        ...s.videoNode,
        x: Math.min(items.length, cols) * 470,
        y: nodeIndex++ * 595,
      },
    }));
    replace(next);
    if (next.length) action.current.fit?.(next, true);
  }
  function moveAfter(id, after) {
    const items = shots.filter((s) => s.id !== id);
    items.splice(
      items.findIndex((s) => s.id === after) + 1,
      0,
      shots.find((s) => s.id === id),
    );
    replace(items);
  }
  function batch(kind, items) {
    if (read || !items.length) return false;
    if (kind === "delete") {
      if (
        !confirm(
          "从当前场次删除选中的 " +
            items.length +
            " 个分镜？素材仍会保留，可撤销。",
        )
      )
        return false;
      const remove = new Set(items.map((s) => s.id));
      replace(shots.filter((s) => !remove.has(s.id)));
      if (remove.has(selected)) select(null);
      sound("remove");
      return true;
    }
    if (shots.length + items.length > 1000) {
      toast("每场最多 1000 个分镜，请减少选择数量");
      return false;
    }
    const bottom = shots.length ? Math.max(...shots.map((s) => s.y)) + 350 : 0;
    const next = items.map((item, i) => {
      const pos = layout(i, innerWidth < 650 ? 1 : 3);
      const data =
        kind === "assets"
          ? {
              title: item.name.slice(0, 80),
              [item.mime.startsWith("audio") ? "audio" : "asset"]: item.id,
            }
          : {
              ...item,
              videoNode: undefined,
              flow: undefined,
              dub: item.dub && { ...item.dub, pos: undefined },
            };
      return blank(i, { ...data, x: pos.x, y: pos.y + bottom });
    });
    const combined = [...shots, ...next];
    replace(combined);
    select(next[0].id);
    if (modal === "assets") close();
    requestAnimationFrame(() => action.current.fit?.(combined, true));
    sound("add");
    toast("已追加 " + next.length + " 个分镜");
    return true;
  }
  function edit(id) {
    sound("open");
    select(id);
    R(shots.find((s) => s.id === id));
    M("editor");
  }
  function add(pos, data = {}) {
    const s = blank(shots.length, {
      ...(innerWidth < 650 ? layout(shots.length, 1) : {}),
      ...data,
      ...(pos ? { x: pos.x - 200, y: pos.y - 129 } : {}),
    });
    if (!pos)
      while (
        shots.some(
          (v) => Math.abs(v.x - s.x) < 390 && Math.abs(v.y - s.y) < 246,
        )
      )
        s.y += 350;
    sound("open");
    R(s);
    M("editor");
  }
  function close() {
    setRequest(null);
    M("");
  }
  function dismiss() {
    if (modal !== "preview") sound("shut");
    close();
  }
  function open(name, draft = null) {
    if (
      me.local &&
      !read &&
      ["ai", "aiImage"].includes(name) &&
      (!draft?.model || draft.model === "doubao-web")
    ) {
      setRequest({
        ...draft,
        tab: "create",
        creation:
          name === "aiImage" ? "image" : draft?.creation || "storyboard",
      });
      sound("open");
      M("doubao");
      return;
    }
    setRequest(draft);
    if (name === "layout") {
      arrange(shots);
      if (shots.length) sound("spread");
    } else {
      if (name === "preview") hush();
      else sound("open");
      M(name);
    }
  }
  async function guarded(fn) {
    try {
      if (await sync()) await fn();
      else M("save");
    } catch (e) {
      toast(e.message);
    }
  }
  async function restore(file) {
    if (!file || file.size > 5242880)
      return toast("请选择 5 MB 以内的分镜清单");
    try {
      const input = JSON.parse(await file.text());
      if (input.projectId !== project.id)
        throw Error("请选择本项目导出的分镜清单");
      const next = await api(base + "/validate", {
        ...input,
        revision: save.current.rev,
      });
      let missing = 0;
      for (const r of next.board[0].cast || [])
        if (r.portrait && !find(r.portrait)) {
          r.portrait = "";
          missing++;
        }
      for (const s of next.board.flatMap((a) => a.shots))
        for (const field of ["asset", "audio"]) {
          if (s[field] && !find(s[field])) {
            missing++;
            s[field] = "";
          }
        }
      if (
        !confirm(
          (missing ? "将跳过 " + missing + " 个失效素材引用。" : "") +
            "以清单替换当前项目内容并保存？此操作可以撤销。",
        )
      )
        return;
      commit(next);
      sceneId(next.board[0].id);
      select(null);
      close();
      requestAnimationFrame(() => action.current.fit?.());
    } catch (e) {
      toast(e instanceof SyntaxError ? "无效的 JSON 文件" : e.message);
    }
  }
  function apply(id, target = selected, pos) {
    const asset = find(id);
    if (!asset) return;
    const patch = asset.mime.startsWith("audio")
      ? { audio: id }
      : { asset: id };
    if (target && shots.some((s) => s.id === target)) {
      change(target, patch);
      sound("set");
      select(target);
    } else add(pos, { ...patch, title: asset.name.slice(0, 80) });
    if (target && target !== "new" && shots.some((s) => s.id === target))
      close();
  }
  async function upload(files, target, pos, { quiet = false } = {}) {
    const added = [];
    for (const file of Array.from(files)) {
      try {
        const data = new FormData();
        data.append("file", file);
        if (file.size > 80 * 1024 * 1024) throw Error("单个文件不能超过 80 MB");
        const a = await api(base + "/assets", data);
        A((old) => [a, ...old]);
        added.push(a);
      } catch (e) {
        toast(e.message);
        throw e;
      }
    }
    if (target && added.length) {
      const a = added[0],
        patch = a.mime.startsWith("audio") ? { audio: a.id } : { asset: a.id };
      if (target === "new") add(pos, { ...patch, title: a.name.slice(0, 80) });
      else {
        const current = save.current.latest.board.find(
          (s) => s.id === scene.id,
        );
        if (current)
          replace(
            current.shots.map((s) =>
              s.id === target ? { ...s, ...patch } : s,
            ),
          );
      }
    }
    if (!quiet && added.length && target !== "new") sound("set");
    return added;
  }
  const role = { owner: "所有者", viewer: "只读", editor: "可编辑" };
  const ctx = {
    close: dismiss,
    base,
    me,
    cast,
    lead,
    actor,
    transform,
    all,
    find,
    read,
    toast,
    scene,
    chosen,
    batch,
    apply,
    upload,
    A,
    sync,
    edit,
  };
  const textModal = {
    newScene: "添加场次",
    renameScene: "重命名场次",
    newProject: "新建项目",
    rename: "重命名项目",
  };
  return (
    <div className="studio">
      <Workspace
        activeModal={modal}
        {...ctx}
        doc={doc}
        list={list}
        project={project}
        status={status}
        selected={selected}
        select={select}
        change={change}
        add={add}
        open={open}
        moveAfter={moveAfter}
        action={action}
        undo={() => history("undo")}
        redo={() => history("redo")}
        canUndo={!!undo.current.length}
        canRedo={!!redo.current.length}
        switchProject={(id) => guarded(() => load(id))}
        replay={() => {
          hush();
          play("replay");
        }}
        jump={(area, shot) => {
          sceneId(area.id);
          select(shot?.id);
        }}
        append={(rows) => {
          const next = rows.map((s, i) => blank(shots.length + i, s));
          arrange([...shots, ...next]);
          select(next[0].id);
          sound("spread");
        }}
        replace={replace}
      />
      {modal === "doubao" && me.local && !read && (
        <Doubao
          board={doc.board}
          draft={request}
          {...ctx}
          onAppend={(rows) => {
            const y = shots.length
              ? Math.max(...shots.map((s) => s.y)) + 350
              : 0;
            const next = rows.map((s, i) => {
              const pos = layout(i, innerWidth < 650 ? 1 : 3);
              return blank(i, { ...s, x: pos.x, y: pos.y + y });
            });
            replace([...shots, ...next]);
            select(next[0].id);
            requestAnimationFrame(() =>
              action.current.fit?.([...shots, ...next], true),
            );
            sound("spread");
            toast("已追加 " + next.length + " 镜，确认后再生成画面");
            return next;
          }}
          onApply={(items) => {
            const map = new Map(items.map((r) => [r.shot, r.asset]));
            replace(
              shots.map((s) =>
                map.has(s.id) ? { ...s, asset: map.get(s.id).id } : s,
              ),
            );
            sound("set");
            toast("已应用 " + items.length + " 个分镜，可撤销");
          }}
        />
      )}
      {notice && (
        <div
          role="status"
          className="toast"
          popover="manual"
          ref={(el) => {
            if (el?.showPopover && !el.matches(":popover-open"))
              el.showPopover();
          }}
        >
          {notice}
        </div>
      )}
      {modal === "editor" && (
        <Editor
          {...ctx}
          value={revise}
          onAI={(s) => {
            select(s.id);
            open("aiImage", { target: s.id, prompt: s.description || s.title });
          }}
          onDelete={() => {
            sound("remove");
            replace(shots.filter((s) => s.id !== revise.id));
            select(null);
            close();
          }}
          submit={(s, index) => {
            sound(shots.some((o) => o.id === s.id) ? "set" : "add");
            const items = shots.filter((o) => o.id !== s.id);
            items.splice(index, 0, s);
            replace(items);
            select(s.id);
            close();
            if (!shots.some((o) => o.id === s.id)) {
              if (innerWidth < 650) action.current.focus?.(s);
              else action.current.fit?.(items, true);
            }
          }}
        />
      )}
      {modal === "assets" && (
        <Assets
          {...ctx}
          onRemove={(id) => {
            for (const h of [undo, redo])
              h.current = h.current.filter(
                (d) =>
                  !d.board[0].cast?.some((r) => r.portrait === id) &&
                  !d.board.some((a) =>
                    a.shots.some(
                      (s) =>
                        [
                          s.asset,
                          s.audio,
                          s.stage?.live?.video,
                          s.stage?.live?.audio,
                          s.stage?.result?.video,
                          s.stage?.result?.audio,
                        ].includes(id) ||
                        s.stage?.lines.some((c) => c.audio === id),
                    ),
                  ),
              );
            select(null);
          }}
        />
      )}
      {["ai", "aiImage"].includes(modal) && (
        <AI
          {...ctx}
          draft={request}
          image={modal === "aiImage"}
          append={(newShots) => {
            sound("spread");
            arrange([...shots, ...newShots]);
            select(newShots[0].id);
            close();
          }}
          attach={(a) => {
            sound("add");
            A((old) => [a, ...old]);
            if (chosen) change(chosen.id, { asset: a.id });
            M(chosen ? "" : "assets");
          }}
        />
      )}
      {modal === "preview" && <Preview {...ctx} />}
      {modal === "share" && (
        <SharePanel {...ctx} owner={project.permission === "owner"} />
      )}
      {modal === "help" && <Help close={dismiss} />}
      {modal === "projects" && (
        <Modal title="我的项目" close={dismiss}>
          {list.map((p) => (
            <B
              className="entry"
              key={p.id}
              onClick={() => guarded(() => load(p.id))}
            >
              {p.id === project.id && <Check size={16} />}
              <strong>{p.id === project.id ? doc.title : p.title}</strong>
              <small>{role[p.permission]}</small>
            </B>
          ))}
          <div className="row foot">
            {!read && (
              <B icon={Pencil} size={16} onClick={() => M("rename")}>
                重命名
              </B>
            )}
            <B className="primary" icon={Plus} onClick={() => M("newProject")}>
              新建项目
            </B>
          </div>
        </Modal>
      )}
      {modal === "scenes" && (
        <Modal title="项目场次" close={dismiss}>
          {doc.board.map((a, i) => (
            <B
              key={a.id}
              className="entry"
              onClick={() => {
                if (a.id !== sid) sound("next");
                sceneId(a.id);
                select(a.shots[0]?.id);
                close();
              }}
            >
              {a === scene && <Check size={16} />}
              <strong>{a.title}</strong>
              <small>{a.shots.length} 镜</small>
            </B>
          ))}
          {!read && (
            <div className="row foot">
              <B onClick={() => M("renameScene")}>重命名</B>
              {doc.board.length > 1 && (
                <B
                  className="error"
                  onClick={() => {
                    if (confirm("删除本幕及全部分镜？")) {
                      commit({
                        ...doc,
                        board: doc.board
                          .filter((a) => a !== scene)
                          .map((a, i) => (i === 0 ? { ...a, cast, lead } : a)),
                      });
                      close();
                    }
                  }}
                >
                  删除本幕
                </B>
              )}
              <B className="primary" onClick={() => M("newScene")}>
                添加场次
              </B>
            </div>
          )}
        </Modal>
      )}
      {textModal[modal] && (
        <Modal title={textModal[modal]} close={dismiss}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const title = e.target.elements.title.value.trim();
              if (!title) return;
              if (modal === "newProject")
                return guarded(async () =>
                  load((await api("/projects", { title })).id, title),
                );
              if (modal === "rename") commit({ ...doc, title });
              if (modal === "renameScene")
                commit({
                  ...doc,
                  board: doc.board.map((a) =>
                    a === scene ? { ...a, title } : a,
                  ),
                });
              if (modal === "newScene") {
                const id = uid();
                commit({
                  ...doc,
                  board: [...doc.board, { title, id, shots: [] }],
                });
                sound("add");
                sceneId(id);
                select(null);
              }
              close();
            }}
          >
            <input
              name="title"
              autoFocus
              required
              maxLength={80}
              defaultValue={
                modal === "rename"
                  ? doc.title
                  : modal === "renameScene"
                    ? scene.title
                    : ""
              }
              placeholder="输入名称"
            />
            <div className="foot row">
              <B onClick={close}>取消</B>
              <button className="primary">确定</button>
            </div>
          </form>
        </Modal>
      )}
      {modal === "save" && (
        <Modal title={read ? "只读项目" : status} close={dismiss}>
          <p>
            {(status !== "已保存" && save.current.error) ||
              "每次编辑后自动保存至 MySQL。分镜清单包含文字、布局和素材引用，不含媒体文件。"}
          </p>
          {!read && (
            <label>
              从本项目清单恢复
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  restore(e.target.files[0]);
                  e.target.value = "";
                }}
              />
            </label>
          )}
          <div className="row foot">
            <B
              icon={Download}
              onClick={() =>
                download(doc.title, {
                  ...doc,
                  projectId: project.id,
                  assets: all,
                })
              }
            >
              导出分镜清单
            </B>
            <B
              onClick={() => {
                if (
                  status === "已保存" ||
                  confirm("放弃本地未保存修改，载入最新版本？")
                ) {
                  save.current.latest = save.current.sent;
                  load(project.id);
                }
              }}
            >
              重新载入
            </B>
            {!read && (
              <B className="primary" onClick={() => guarded(close)}>
                保存
              </B>
            )}
          </div>
        </Modal>
      )}
      {modal === "settings" && (
        <Modal title="账号与设置" close={dismiss}>
          <h3>{me.user.login || "本机临时账号"}</h3>
          <p>
            {me.user.login
              ? "当前项目权限 · " + role[project.permission]
              : "临时账号通过浏览器 Cookie 识别，有效期 30 天。请注册保存访问权，清除 Cookie 或切换账号后无法找回未绑定项目。"}
          </p>
          <SoundPanel />
          {me.local && !read && (
            <B className="entry" onClick={() => open("ai")}>
              豆包创作 <small>网页账号池</small>
            </B>
          )}
          <B
            className="entry"
            onClick={() =>
              open("ai", { model: me.models.find((m) => m.type === "text").id })
            }
          >
            其他模型与密钥 <small>按次使用</small>
          </B>
          <B className="entry" onClick={() => M("save")}>
            保存与导出 <small>{status}</small>
          </B>
          <div className="foot row">
            {me.user.login ? (
              <B
                onClick={() =>
                  guarded(async () => {
                    await api("/auth/logout", {});
                    sessionStorage.signedOut = "1";
                    location.reload();
                  })
                }
              >
                退出登录
              </B>
            ) : (
              <>
                <B
                  onClick={() => {
                    if (
                      confirm("登录其他账号将失去临时账号的项目访问权。继续？")
                    )
                      guarded(() => M("login"));
                  }}
                >
                  登录其他账号
                </B>
                <B
                  className="primary"
                  onClick={() => guarded(() => M("register"))}
                >
                  注册并保留项目
                </B>
              </>
            )}
          </div>
        </Modal>
      )}
      {["login", "register"].includes(modal) && (
        <Auth me={me} mode={modal} close={dismiss} done={() => load()} />
      )}
    </div>
  );
}

function Site() {
  useEffect(installMagneticButtons, []);
  useEffect(installFeedback, []);
  const [opening, play] = useState(shouldPlay);
  return (
    <>
      <div inert={!!opening}>
        <App opening={opening} play={play} />
      </div>
      {opening && <Splash done={play} replay={opening === "replay"} />}
    </>
  );
}
createRoot(document.getElementById("root")).render(<Site />);
