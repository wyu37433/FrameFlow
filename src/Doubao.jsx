import { directions } from "../server/performance.js";
import { places } from "../server/presets.js";
import React, { useEffect, useState, useRef } from "react";
import {
  Plus,
  ExternalLink,
  Trash2,
  X,
  Layers3,
  ArrowRight,
  Shuffle,
  ImagePlus,
  Check,
  Square,
  RefreshCw,
} from "lucide-react";
import { Button as B, api, Media } from "./shared";
import { useMarquee } from "./Marquee";
import { sound } from "./sound/audio";
import "./doubao.css";
import { AccountPreview, useAccountVideos } from "./AccountPreview";
import DoubaoCreate, { creationName } from "./DoubaoCreate";
import DoubaoGateway from "./DoubaoGateway";
import { plan } from "../server/balance.js";
const states = {
  review: "待核对",
  duplicate: "疑似重复",
  closed: "未连接",
  loading: "连接中",
  login: "待登录",
  ready: "已就绪",
  verify: "待验证",
  queued: "排队中",
  running: "准备中",
  sent: "生成中",
  done: "已完成",
  failed: "未完成",
  cancelled: "已停止",
};
const busy = (j) => ["queued", "running", "sent"].includes(j?.status);
const promptFor = (s) =>
  [s.kind, s.title, s.description].filter(Boolean).join("，");
export function Doubao({
  board,
  cast,
  actor,
  toast,
  draft,
  scene,
  base,
  close,
  sync,
  onApply,
  onAppend,
  find,
  upload,
  A,
}) {
  const [data, set] = useState({ accounts: [], jobs: [] }),
    [pending, P] = useState({}),
    [selectedJob, revisit] = useState(null),
    [expanded, expand] = useState(null),
    [name, N] = useState(""),
    [warn, W] = useState(""),
    [style, S] = useState("电影感，自然光影，统一角色造型与色调"),
    [ratio, R] = useState(draft?.ratio || "16:9"),
    [kind, mode] = useState(draft?.kind || "image"),
    [attach, consent] = useState(false),
    [useRole, referenceMode] = useState(false),
    [motion, write] = useState(
      draft?.prompt && draft?.ids?.length
        ? { [draft.ids[0]]: draft.prompt }
        : {},
    ),
    [edits, E] = useState({}),
    [routes, D] = useState({}),
    [gatewayOpen, visit] = useState(
      () => new URLSearchParams(location.search).get("gateway") === "1",
    ),
    [requesting, working] = useState(false),
    [tab, T] = useState(draft?.tab || (gatewayOpen ? "gateway" : "shots"));
  const dialog = useRef(),
    seq = useRef(0),
    activeJobs = useRef(new Set()),
    endpoint = base + "/doubao",
    { accounts, jobs } = data;
  const previews = useAccountVideos(endpoint, accounts, jobs);
  async function refresh() {
    const i = ++seq.current;
    const next = await api(endpoint + "?scene=" + scene.id);
    if (i !== seq.current) return;
    // Only announce a successful transition observed while this panel was open.
    const active = new Set(next.jobs.filter(busy).map((j) => j.id));
    if (
      !active.size &&
      next.jobs.some(
        (j) =>
          activeJobs.current.has(j.id) &&
          j.status === "done" &&
          (j.asset || j.kind === "text"),
      )
    )
      sound("ready");
    activeJobs.current = active;
    set(next);
    A((old) => {
      const ids = new Set(old.map((a) => a.id));
      const fresh = next.jobs
        .map((j) => j.asset)
        .filter((a) => a && !ids.has(a.id));
      return fresh.length ? [...fresh, ...old] : old;
    });
  }
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    if (draft?.ids?.length)
      el.querySelector(".db-checked")?.scrollIntoView({ block: "nearest" });
    let disposed = false,
      timer;
    async function poll() {
      try {
        await refresh();
      } catch (e) {
        if (!disposed) W(e.message);
      }
      if (!disposed) timer = setTimeout(poll, 1800);
    }
    poll();
    return () => {
      disposed = true;
      seq.current++;
      clearTimeout(timer);
      el.close();
    };
  }, []);
  async function run(key, fn) {
    if (pending[key]) return;
    W("");
    P((p) => ({ ...p, [key]: true }));
    try {
      await fn();
      await refresh();
    } catch (e) {
      W(e.message);
    } finally {
      P((p) => ({ ...p, [key]: false }));
    }
  }
  const action = (id, op) => api(endpoint + "/accounts/" + id + "/" + op, {});
  async function create(label) {
    const { id } = await api(endpoint + "/accounts", { label });
    N("");
    await refresh();
    await action(id, "open");
  }
  const ready = accounts.filter((a) => a.state === "ready");
  const compact =
    tab === "create" &&
    !(expanded ?? (!ready.length || accounts.some((a) => a.review)));
  const locked = new Set(data.locked || []);
  const blocked = (s, j) =>
    locked.has(s.id) || busy(j) || j?.status === "review";
  const last = new Map();
  for (const j of jobs)
    if (j.kind !== "voice" && !last.has(j.shot)) last.set(j.shot, j);
  const rows = scene.shots.map((s, i) => ({ s, i, j: last.get(s.id) }));
  const eligible = rows.filter(({ s, j }) => !blocked(s, j));
  const pick = useMarquee(
    eligible.map(({ s }) => s.id),
    scene.id,
    {
      initial: draft?.ids ?? 2,
      limit: 60,
      dragHandle: ".db-shot[data-pick] .db-thumb",
    },
  );
  const video = kind === "video";
  const textFor = (s) =>
    video
      ? (motion[s.id] ?? (s.videoNode?.prompt || promptFor(s)))
      : (edits[s.id] ?? promptFor(s));
  const picks = eligible.filter(({ s }) => pick.picked.has(s.id));
  const imageOf = (s) => (useRole ? actor(s)?.portrait : s.asset);
  const referencesOK = picks.every(({ s }) => {
    const a = find(imageOf(s));
    return (
      a &&
      ["image/png", "image/jpeg", "image/webp"].includes(a.mime) &&
      (!a.size || a.size <= 12 * 1024 * 1024)
    );
  });
  // Confirmation is scoped to exactly the images selected at click time.
  const fingerprint = JSON.stringify([
    useRole,
    picks.map(({ s }) => [s.id, imageOf(s)]),
  ]);
  const attached = video && attach === fingerprint;
  useEffect(() => {
    consent(false);
  }, [fingerprint]);
  const tasks = picks.map(({ s, i }) => ({
    shot: s.id,
    kind,
    reference: attached ? imageOf(s) : undefined,
    portrait: attached && useRole ? actor(s).id : undefined,
    index: i,
    account: routes[s.id] || undefined,
    prompt: [
      video
        ? "请生成一段" +
          ratio +
          "、约" +
          s.duration +
          "秒的短剧视频。" +
          (attached
            ? useRole
              ? "参考附图中的人物造型，保持角色外观一致。"
              : "以附图为首帧参考，保持角色和构图一致。"
            : "") +
          "镜头运动自然连贯，不加字幕。"
        : "请直接生成一张" +
          ratio +
          "短剧分镜画面，不要拼图、字幕、边框或文字。",
      style.trim(),
      actor(s) &&
        ["角色", actor(s).name, actor(s).bio].filter(Boolean).join(" · "),
      ...places
        .filter(
          (place) =>
            find(s.asset)?.name === "预设背景 · " + place.name + ".jpg" &&
            !textFor(s).includes(place.description),
        )
        .map((place) => "背景参考 · " + place.description),
      textFor(s).trim(),
      video &&
        s.stage &&
        "按顺序演绎，动作、眼神和说话人物保持一致。\n" +
          directions(s.stage, cast),
    ]
      .filter(Boolean)
      .join("\n"),
  }));
  const planned = plan(accounts, tasks);
  const preview = new Map(tasks.map((t, i) => [t.shot, planned[i]]));
  const allowed =
    (!video || (data.videoEnabled && (!attached || referencesOK))) &&
    !data.gatewayBusy &&
    tasks.length &&
    tasks.length <= 60 &&
    tasks.every((t) => t.prompt.length <= 4500) &&
    planned.every(Boolean) &&
    picks.every(({ s }) => textFor(s).trim());
  const available = rows
    .filter(({ s, j }) => !blocked(s, j) && j?.asset && s.asset !== j.asset.id)
    .map(({ j }) => j);
  const queue = jobs.filter(busy).length;
  function dispatch() {
    run("send", async () => {
      if (!(await sync())) throw Error("请先保存项目");
      await api(endpoint + "/jobs", { scene: scene.id, tasks });
      sound("spread");
      consent(false);
      pick.clear();
      T("jobs");
    });
  }
  function dismiss() {
    if (
      !requesting ||
      confirm(
        "网关仍在处理。关闭会丢失本次回复，已经发送的任务可能继续。确定关闭？",
      )
    )
      close();
  }
  function apply(items) {
    onApply(items);
    T("shots");
  }
  return (
    <dialog
      ref={dialog}
      className="db-panel"
      onPlayCapture={(e) => {
        for (const media of e.currentTarget.querySelectorAll("audio,video")) {
          if (media !== e.target && !media.paused) media.pause();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <div className="db-top">
        <Layers3 size={23} />
        <h2>{tab === "create" ? "豆包创作" : "豆包分镜台"}</h2>
        <span>{scene.title}</span>
        <div className="spacer" />
        <B label="关闭" icon={X} onClick={dismiss} />
      </div>
      <div className="db-body">
        <div className={"db-side" + (compact ? " dc-compact" : "")}>
          <div className="row">
            <strong>网页账号池</strong>
            <div className="spacer" />
            <small>
              {ready.length} / {accounts.length} 就绪
            </small>
            {tab === "create" && (
              <B
                className="dc-toggle"
                aria-expanded={!compact}
                onClick={() => expand(compact)}
              >
                {compact ? "展开账号" : "收起账号"}
              </B>
            )}
          </div>
          <p>
            每个窗口登录一个不同的豆包账号。请在 Chrome 中扫码或用手机号登录。
          </p>
          {accounts.map((a, i) => (
            <div className="db-account" key={a.id}>
              <div className="db-profile">
                <div className="row">
                  <b>{String(i + 1).padStart(2, "0")}</b>
                  <strong>{a.label}</strong>
                  <div className="spacer" />
                  <small className={"db-" + a.state}>{states[a.state]}</small>
                </div>
                <div className="db-load">
                  <span>
                    执行 {a.running} · 排队 {a.pending - a.running}
                  </span>
                  {tab === "shots" && a.state === "ready" && (
                    <span>
                      预计 +{planned.filter((id) => id === a.id).length}
                    </span>
                  )}
                </div>
                {a.review && (
                  <B
                    className="db-review"
                    disabled={pending[a.id]}
                    onClick={() =>
                      confirm(
                        "已在豆包确认「" +
                          a.label +
                          "」的上次任务结束？确认后将解除账号与镜头占用，不会自动重发。",
                      ) &&
                      run(a.id, () =>
                        api(endpoint + "/accounts/" + a.id + "/resolve", {
                          job: a.review,
                        }),
                      )
                    }
                  >
                    确认上次任务已结束
                  </B>
                )}
                <div className="row db-controls">
                  <B
                    icon={ExternalLink}
                    size={13}
                    disabled={pending[a.id]}
                    onClick={() => run(a.id, () => action(a.id, "open"))}
                  >
                    {pending[a.id]
                      ? "打开中…"
                      : a.state === "ready" || a.review
                        ? "查看账号"
                        : "打开登录"}
                  </B>
                  <div className="spacer" />
                  {a.state !== "closed" && (
                    <B
                      label={"断开" + a.label}
                      disabled={!!a.pending || !!a.review || pending[a.id]}
                      onClick={() => run(a.id, () => action(a.id, "close"))}
                    >
                      断开
                    </B>
                  )}
                  <B
                    icon={Trash2}
                    size={15}
                    disabled={!!a.pending || !!a.review || pending[a.id]}
                    label={"移除" + a.label}
                    onClick={() =>
                      confirm(
                        "移除「" +
                          a.label +
                          "」并清除专属 Chrome 目录及登录状态？已保存的素材会保留。",
                      ) &&
                      run(a.id, async () => {
                        await action(a.id, "remove");
                        D((r) =>
                          Object.fromEntries(
                            Object.entries(r).map(([shot, id]) => [
                              shot,
                              id === a.id ? "removed" : id,
                            ]),
                          ),
                        );
                      })
                    }
                  />
                </div>
              </div>
              <AccountPreview
                account={a}
                base={base}
                board={board}
                jobs={jobs}
                previews={previews}
              />
            </div>
          ))}
          {!accounts.length && (
            <B
              className="primary db-two"
              disabled={pending.pair}
              onClick={() =>
                run("pair", async () => {
                  const results = await Promise.allSettled(
                    ["豆包 A", "豆包 B"].map(create),
                  );
                  const error = results.find((r) => r.status === "rejected");
                  if (error) throw error.reason;
                })
              }
              icon={Layers3}
              size={16}
            >
              打开两个登录窗口
            </B>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) run("create", () => create(name.trim()));
            }}
            className="row"
          >
            <input
              placeholder="账号备注"
              maxLength={30}
              value={name}
              onChange={(e) => N(e.target.value)}
            />
            <button
              className="soft"
              disabled={!name.trim() || pending.create || accounts.length >= 8}
              aria-label="添加账号"
            >
              <Plus size={18} />
            </button>
          </form>
          <p>
            创作与分镜任务统一排队。每个账号一次处理一项，不同账号可并行。请保持账号窗口开启。
          </p>
        </div>
        <div className="db-main">
          <div className="db-tabs">
            <B
              disabled={requesting}
              className={tab === "create" ? "db-on" : ""}
              onClick={() => T("create")}
            >
              创作
            </B>
            <B
              disabled={requesting}
              className={tab === "shots" ? "db-on" : ""}
              onClick={() => T("shots")}
            >
              分配镜头
            </B>
            <B
              disabled={requesting}
              className={tab === "jobs" ? "db-on" : ""}
              onClick={() => T("jobs")}
            >
              任务记录{queue ? " · " + queue : ""}
            </B>
            <B
              className={tab === "gateway" ? "db-on" : ""}
              onClick={() => {
                visit(true);
                T("gateway");
              }}
            >
              豆包 API
            </B>
            <div className="spacer" />
            <B
              label="刷新账号和任务"
              icon={RefreshCw}
              size={16}
              onClick={() => {
                previews.refresh();
                run("reload", async () => {});
              }}
            />
          </div>
          {gatewayOpen && (
            <div className="gw-area" hidden={tab !== "gateway"}>
              <DoubaoGateway
                base={base}
                scene={scene}
                onBusy={working}
                append={(rows) => {
                  const next = onAppend(rows);
                  pick.choose(next.map((s) => s.id));
                  T("shots");
                }}
                editPrompt={{
                  get: (id) => {
                    const s = scene.shots.find((s) => s.id === id);
                    return s ? (edits[id] ?? promptFor(s)) : "";
                  },
                  blocked: (s) => blocked(s, last.get(s.id)),
                  apply: (id, text) => {
                    mode("image");
                    E((prev) => ({ ...prev, [id]: text }));
                    pick.choose([id]);
                    T("shots");
                  },
                }}
              />
            </div>
          )}
          <DoubaoCreate
            draft={draft?.tab === "create" ? draft : null}
            base={base}
            scene={scene}
            data={data}
            endpoint={endpoint}
            pending={!!pending.compose}
            selectedJob={selectedJob}
            states={states}
            toast={toast}
            hidden={tab !== "create"}
            append={onAppend}
            apply={onApply}
            close={close}
            showJobs={() => T("jobs")}
            invoke={(payload, follow) =>
              run("compose", async () => {
                if (!(await sync())) throw Error("请先保存项目");
                const { ids } = await api(endpoint + "/jobs", payload);
                follow(ids[0]);
                sound("spread");
              })
            }
          />
          {tab === "create" && warn && (
            <div className="db-alert" role="alert">
              {warn}
            </div>
          )}
          {tab !== "gateway" && tab !== "create" && (
            <>
              {data.gatewayBusy && tab === "shots" && (
                <div className="db-alert">
                  网关正在生成文字，结束后可提交网页任务。
                </div>
              )}
              {tab === "shots" && (
                <>
                  <div className="db-style">
                    <div className="db-switch">
                      {[
                        ["image", "图片"],
                        ["video", "视频"],
                      ].map(([k, t]) => (
                        <B
                          key={k}
                          aria-pressed={kind === k}
                          onClick={() => {
                            mode(k);
                            consent(false);
                          }}
                        >
                          {t}
                        </B>
                      ))}
                    </div>
                    <input
                      aria-label="统一画面风格"
                      value={style}
                      maxLength={240}
                      placeholder="统一画面风格、角色与场景"
                      onChange={(e) => S(e.target.value)}
                    />
                    <select
                      aria-label="画幅"
                      value={ratio}
                      onChange={(e) => R(e.target.value)}
                    >
                      {["16:9", "9:16", "1:1", "4:3"].map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  {video && (
                    <div className="db-reference">
                      {(useRole || picks.some(({ s }) => actor(s))) && (
                        <select
                          aria-label="参考图来源"
                          value={useRole ? "role" : "shot"}
                          onChange={(e) =>
                            referenceMode(e.target.value === "role")
                          }
                        >
                          <option value="shot">分镜画面</option>
                          <option value="role">角色人设图</option>
                        </select>
                      )}
                      <label
                        style={{
                          margin: 0,
                          flexDirection: "row",
                          alignItems: "center",
                          fontSize: 12,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={attached}
                          disabled={!picks.length || !referencesOK}
                          onChange={(e) =>
                            consent(e.target.checked ? fingerprint : false)
                          }
                        />
                        {useRole
                          ? "同时上传所选角色人设图至豆包"
                          : "同时上传所选分镜图片至豆包"}
                      </label>
                      <small>
                        {!referencesOK
                          ? "需每镜都有 12 MB 内的 JPG、PNG 或 WebP"
                          : "时长和画幅以豆包返回为准"}
                      </small>
                    </div>
                  )}
                  <div className="db-tools row">
                    <B onClick={picks.length ? pick.clear : pick.all}>
                      {picks.length ? "清空选择" : "全选前 60 镜"}
                    </B>
                    <small>
                      已选 {picks.length} 镜{" "}
                      {accounts.length > 0 && tasks.length > 0
                        ? " · " +
                          new Set(planned.filter(Boolean)).size +
                          " 个账号"
                        : ""}
                    </small>
                    <div className="spacer" />
                    <B
                      icon={Shuffle}
                      size={14}
                      onClick={() => {
                        D((r) => ({
                          ...r,
                          ...Object.fromEntries(
                            picks.map(({ s }) => [s.id, ""]),
                          ),
                        }));
                        sound("touch");
                      }}
                    >
                      均分账号
                    </B>
                  </div>
                </>
              )}
              <div
                className="db-scroll"
                {...(tab === "shots"
                  ? {
                      ref: pick.zone,
                      onPointerDown: pick.begin,
                      ...pick.events,
                    }
                  : {})}
              >
                {tab === "shots" && pick.rectangle}
                {tab === "shots"
                  ? rows.map(({ s, i, j }) => {
                      const sel = pick.picked.has(s.id) && !blocked(s, j);
                      const assigned = routes[s.id] || "";
                      const auto = accounts.find(
                        (a) => a.id === preview.get(s.id),
                      );
                      return (
                        <div
                          data-pick={blocked(s, j) ? undefined : s.id}
                          className={"db-shot" + (sel ? " db-checked" : "")}
                          key={s.id}
                        >
                          <input
                            aria-label={"选择" + s.title}
                            type="checkbox"
                            checked={sel}
                            disabled={
                              blocked(s, j) || (!sel && picks.length >= 60)
                            }
                            onChange={() => pick.toggle(s.id)}
                          />
                          <div
                            className="db-thumb"
                            title={
                              blocked(s, j)
                                ? undefined
                                : "点击勾选，沿缩略图上下拖动可框选"
                            }
                          >
                            <Media
                              a={find(video && useRole ? imageOf(s) : s.asset)}
                            />
                          </div>
                          <div className="db-prompt">
                            <strong>
                              {String(i + 1).padStart(2, "0")}　{s.title}
                              {actor(s) && " · " + actor(s).name}
                              {video && " · " + s.duration + " 秒"}
                            </strong>
                            {actor(s) && (
                              <details className="db-person">
                                <summary>随提示词发送角色设定</summary>
                                <p>
                                  {actor(s).name}　{actor(s).bio}
                                </p>
                              </details>
                            )}
                            {video && s.stage && (
                              <details className="db-person">
                                <summary>
                                  随视频发送表演指令 · {s.stage.lines.length} 段
                                </summary>
                                <p style={{ whiteSpace: "pre-line" }}>
                                  {directions(s.stage, cast)}
                                </p>
                              </details>
                            )}
                            <textarea
                              aria-label={s.title + "提示词"}
                              rows="2"
                              maxLength={4110}
                              value={textFor(s)}
                              onChange={(e) =>
                                video
                                  ? write({ ...motion, [s.id]: e.target.value })
                                  : E({ ...edits, [s.id]: e.target.value })
                              }
                            />
                          </div>
                          <div className="db-pick">
                            {blocked(s, j) ? (
                              <small>
                                {busy(j) || j?.status === "review"
                                  ? j.label + " · " + states[j.status]
                                  : "任务占用中"}
                              </small>
                            ) : (
                              <select
                                disabled={!sel && picks.length >= 60}
                                aria-label={s.title + "账号"}
                                data-assigned={preview.get(s.id) || ""}
                                data-last-account={j?.account || ""}
                                value={assigned}
                                onChange={(e) => {
                                  D({ ...routes, [s.id]: e.target.value });
                                  if (!sel) pick.toggle(s.id);
                                }}
                              >
                                {assigned &&
                                  !accounts.some((a) => a.id === assigned) && (
                                    <option
                                      data-assigned={preview.get(s.id) || ""}
                                      data-last-account={j?.account || ""}
                                      value={assigned}
                                      disabled
                                    >
                                      请重新分配
                                    </option>
                                  )}
                                <option value="">
                                  {auto ? "自动 · " + auto.label : "自动均分"}
                                </option>
                                {accounts.map((a) => (
                                  <option
                                    value={a.id}
                                    key={a.id}
                                    disabled={a.state !== "ready"}
                                  >
                                    {a.label}
                                    {a.state === "ready" ? "" : " · 未就绪"}
                                  </option>
                                ))}
                              </select>
                            )}
                            {!blocked(s, j) &&
                              j?.asset &&
                              j.asset.id !== s.asset && (
                                <B
                                  onClick={() => apply([j])}
                                  size={14}
                                  icon={Check}
                                >
                                  {j.kind === "video" ? "应用视频" : "应用新图"}
                                </B>
                              )}
                            {j?.status === "failed" && (
                              <small className="db-failed">上次未完成</small>
                            )}
                          </div>
                        </div>
                      );
                    })
                  : jobs.map((j) => {
                      const s = scene.shots.find((s) => s.id === j.shot),
                        a = j.asset;
                      return (
                        <div key={j.id} className="db-job">
                          {a?.mime.startsWith("audio/") ? (
                            <audio
                              controls
                              preload="metadata"
                              src={"/api" + base + "/assets/" + a.id}
                            />
                          ) : a?.mime.startsWith("video/") ? (
                            <video
                              controls
                              playsInline
                              preload="metadata"
                              src={"/api" + base + "/assets/" + a.id}
                            />
                          ) : a ? (
                            <a
                              href={
                                base.startsWith("/")
                                  ? "/api" + base + "/assets/" + a.id
                                  : "#"
                              }
                              target="_blank"
                              rel="noreferrer"
                            >
                              <img src={"/api" + base + "/assets/" + a.id} />
                            </a>
                          ) : (
                            <div className="db-blank">
                              <ImagePlus />
                            </div>
                          )}
                          <div className="db-info">
                            <strong>
                              {j.creation
                                ? creationName(j.creation) +
                                  (s ? " · " + s.title : "")
                                : s?.title || "镜头已删除"}{" "}
                              · {j.label}
                              {j.kind === "voice"
                                ? " · 配音 · " + j.speakerName
                                : j.kind === "video"
                                  ? " · 视频"
                                  : ""}
                            </strong>
                            <small className={"db-" + j.status}>
                              {states[j.status]}　{j.detail}
                            </small>
                            <details>
                              <summary>提示词</summary>
                              {j.prompt}
                            </details>
                          </div>
                          <div className="db-actions">
                            {j.creation && (
                              <B
                                className="soft"
                                onClick={() => {
                                  revisit({ ...j });
                                  T("create");
                                }}
                              >
                                {j.status === "done"
                                  ? "查看创作结果"
                                  : "查看创作"}
                              </B>
                            )}
                            {busy(j) && (
                              <B
                                icon={Square}
                                size={12}
                                onClick={() =>
                                  run(j.id, () =>
                                    api(
                                      endpoint + "/jobs/" + j.id + "/stop",
                                      {},
                                    ),
                                  )
                                }
                              >
                                停止
                              </B>
                            )}
                            {a && s && j.kind !== "voice" && (
                              <B
                                className="soft"
                                disabled={a.id === s.asset || locked.has(s.id)}
                                onClick={() => apply([j])}
                              >
                                {a.id === s.asset
                                  ? "已应用"
                                  : j.kind === "video"
                                    ? "应用视频"
                                    : "应用此图"}
                              </B>
                            )}
                            {accounts.some((acc) => acc.id === j.account) &&
                              j.status !== "queued" && (
                                <B
                                  onClick={() =>
                                    run(j.id, () =>
                                      api(
                                        endpoint +
                                          "/accounts/" +
                                          j.account +
                                          "/task",
                                        { job: j.id },
                                      ),
                                    )
                                  }
                                >
                                  查看窗口
                                </B>
                              )}
                            {s && j.kind !== "voice" && !blocked(s, j) && (
                              <label className="db-manual">
                                {j.kind === "video" ? "手动收视频" : "手动收图"}
                                <input
                                  type="file"
                                  hidden
                                  accept={
                                    j.kind === "video"
                                      ? "video/mp4,video/webm,video/quicktime"
                                      : "image/png,image/jpeg,image/webp"
                                  }
                                  onChange={(e) => {
                                    const files = e.target.files;
                                    if (files?.length)
                                      run(j.id, async () => {
                                        if (
                                          !files[0].type.startsWith(
                                            j.kind === "video"
                                              ? "video/"
                                              : "image/",
                                          )
                                        )
                                          throw Error("文件类型与任务不符");
                                        const [asset] = await upload(files);
                                        apply([{ shot: j.shot, asset }]);
                                      });
                                  }}
                                />
                              </label>
                            )}
                            {j.kind !== "voice" &&
                              !j.creation &&
                              !a &&
                              s &&
                              !blocked(s, j) && (
                                <B
                                  onClick={() => {
                                    mode(j.kind || "image");
                                    consent(false);
                                    pick.choose([j.shot]);
                                    D((r) => ({ ...r, [j.shot]: "" }));
                                    T("shots");
                                  }}
                                >
                                  重新分配
                                </B>
                              )}
                          </div>
                        </div>
                      );
                    })}
                {!(tab === "shots" ? rows : jobs).length && (
                  <p className="db-empty">
                    {tab === "shots"
                      ? "请先在画布中添加分镜。"
                      : "提交后可在这里查看各账号的生成进度。"}
                  </p>
                )}
              </div>
              {tab === "shots" && tasks.some((t) => t.prompt.length > 4500) && (
                <div className="db-alert">
                  完整提示词超过 4500 字，请缩短画面描述
                </div>
              )}
              {warn && (
                <div className="db-alert" role="alert">
                  {warn}
                </div>
              )}
              {tab === "shots" &&
                accounts.length > 0 &&
                planned.some((id) => !id) && (
                  <div className="db-alert">
                    {ready.length
                      ? "指定账号不可用。点「均分账号」可将选中镜头改为自动分配。"
                      : "暂无可派单账号，请检查登录状态或核对上次任务。"}
                  </div>
                )}
              <div className="db-bottom">
                <small>
                  {tab === "shots"
                    ? "自动分配以提交时的负载为准。生成会发送提示词并使用豆包额度。"
                    : "文字回复可在创作中查看，图片和视频先入素材库。"}
                </small>
                {tab === "shots" ? (
                  <B
                    className="primary"
                    disabled={!allowed || pending.send}
                    onClick={dispatch}
                  >
                    生成 {tasks.length} {video ? "段视频" : "镜"}{" "}
                    <ArrowRight size={16} />
                  </B>
                ) : (
                  <B
                    className="primary"
                    disabled={!available.length}
                    onClick={() => apply(available)}
                  >
                    应用 {available.length}{" "}
                    {available.some((j) => j.kind === "video")
                      ? "项结果"
                      : "张新图"}
                  </B>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
