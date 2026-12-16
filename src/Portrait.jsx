import React, { useEffect, useState } from "react";
import {
  Clapperboard,
  Download,
  Film,
  Users,
  Check,
  AudioLines,
  LoaderCircle,
} from "lucide-react";
import { Button as B, api } from "./shared";
import { portraitKey, stageKey } from "../server/performance.js";
import { sound } from "./sound/audio";

export default function Portrait({
  ctx,
  shot,
  stage,
  close,
  busy,
  work,
  note,
  notice,
}) {
  const { cast, scene, find } = ctx;
  const people = [
    ...new Set(stage.lines.map((x) => x.role).filter(Boolean)),
  ].map((id) => cast.find((r) => r.id === id));
  const key = portraitKey({ ...shot, stage }, cast);
  const [draft, setDraft] = useState(null),
    [result, setResult] = useState(null),
    [version, refresh] = useState(0),
    [source, choose] = useState(""),
    [local, setLocal] = useState(null);
  const pack = draft?.key === key ? draft : null;
  const job = result?.job,
    waiting =
      job && ["sent", "queued", "running", "review"].includes(job.status);
  const current = local?.signature === key ? local : job;
  const endpoint = ctx.base + "/stage/portrait";
  const media = (id) => "/api" + ctx.base + "/assets/" + id;
  const ready = ctx.speech.accounts.filter((a) => a.state === "ready").length;
  function add(assets) {
    ctx.A((old) => {
      const fresh = assets.filter((a) => !old.some((x) => x.id === a.id));
      return fresh.length ? [...fresh, ...old] : old;
    });
  }
  useEffect(() => {
    let active = true,
      timer;
    async function poll() {
      try {
        const snapshot = await api(
          endpoint + "?scene=" + scene.id + "&shot=" + shot.id,
        );
        if (!active) return;
        setResult(snapshot);
        if (snapshot.assets) add(snapshot.assets);
        if (
          snapshot.job &&
          ["queued", "sent", "running"].includes(snapshot.job.status)
        )
          timer = setTimeout(poll, 2600);
      } catch (e) {
        if (active) {
          note(e.message);
          timer = setTimeout(poll, 6500);
        }
      }
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [endpoint, scene.id, shot.id, version]);
  async function task(status, fn) {
    if (busy) return;
    work(status);
    note("");
    try {
      if (!shot.stage) ctx.change(shot.id, { stage });
      if (!(await ctx.sync())) throw Error("请先保存项目");
      await fn();
    } catch (e) {
      note(e.message);
    } finally {
      work("");
    }
  }
  function prepare() {
    task("正在合成对白…", async () => {
      const p = await api(endpoint, { scene: scene.id, shot: shot.id, key });
      add([p.audio]);
      setDraft(p);
      sound("ready");
    });
  }
  function send() {
    if (
      !pack ||
      !confirm(
        "将 " +
          pack.plan.people.map((a) => a.name).join("、") +
          " 的角色图与下方表演指令发送到豆包，生成 1 条 " +
          pack.plan.duration +
          " 秒的视频，可能消耗额度并留下对话。原音轨留在本机。确认已获素材授权并继续？",
      )
    )
      return;
    task("正在加入账号池…", async () => {
      await api(ctx.base + "/doubao/jobs", {
        scene: scene.id,
        tasks: [
          { kind: "video", shot: shot.id, pack: pack.id, prompt: pack.prompt },
        ],
      });
      setDraft(null);
      setLocal(null);
      refresh((v) => v + 1);
      sound("add");
    });
  }
  function align() {
    task("正在本机校正口型…", async () => {
      const asset = await api(endpoint + "/align", {
        pack: pack.id,
        video: source,
      });
      add([asset]);
      setLocal({
        asset: asset.id,
        dialogue: pack.audio.id,
        seconds: pack.plan.seconds,
        signature: key,
      });
      sound("ready");
    });
  }
  function apply() {
    const dialogue = stage.lines
      .map(
        (c) =>
          (cast.find((r) => r.id === c.role)?.name || "旁白") + "：" + c.text,
      )
      .join("\n");
    ctx.change(shot.id, {
      asset: current.asset,
      audio: current.dialogue,
      duration: Math.max(1, Math.ceil(current.seconds)),
      dub: { ...shot.dub, record: undefined, original: 0, gain: 1 },
      stage: {
        ...stage,
        live: {
          video: current.asset,
          audio: current.dialogue,
          key,
          voiceKey: stageKey(stage, cast),
        },
      },
      ...(dialogue.length <= 2000 ? { dialogue } : {}),
    });
    note("已应用角色成片和原配音");
  }
  const issue = !people.length
    ? "请先为台词选择角色"
    : people.length > 2
      ? "每镜支持一到两个人物，请拆镜"
      : people.some((r) => !r?.portrait)
        ? "请先在角色设定中添加人设图"
        : null;
  const movie = current?.asset && find(current.asset);
  return (
    <section className="pf-real">
      <div className="pf-row">
        <strong>角色视频</strong>
        <small>16:9 · 豆包</small>
        <div className="spacer" />
        <B
          icon={Users}
          size={14}
          disabled={!!busy}
          onClick={() => {
            close();
            ctx.open("doubao", {
              kind: "video",
              tab: waiting ? "jobs" : "shots",
            });
          }}
        >
          账号池 · {ready}
        </B>
      </div>
      <div className="pf-people">
        {people.slice(0, 2).map((r, i) => (
          <div key={r?.id || i}>
            {find(r?.portrait) ? (
              <img src={find(r.portrait).url} alt={r.name} />
            ) : (
              <Users size={19} />
            )}
            <span>
              {r?.name}
              <small>
                {people.length === 1 ? "居中" : i ? "画面右侧" : "画面左侧"}
              </small>
            </span>
          </div>
        ))}
      </div>
      {movie && (
        <>
          <video key={movie.id} controls playsInline src={movie.url} />
          <div className="pf-row">
            <B
              icon={Check}
              size={14}
              disabled={
                !!busy || current.signature !== key || !find(current.dialogue)
              }
              onClick={apply}
            >
              应用角色成片
            </B>
            <a href={movie.url} download={movie.name}>
              <Download size={14} />
              MP4
            </a>
            <a href={media(current.dialogue)} download="角色对白.wav">
              WAV
            </a>
          </div>
          {current.signature !== key && (
            <small>节点已更新，请重新生成并核对口型</small>
          )}
        </>
      )}
      {job && (
        <div className="pf-live-status">
          <b>{job.label}</b>　{job.detail || "已排队"}
          {job.account && ["sent", "review"].includes(job.status) && (
            <B
              size={14}
              onClick={async () => {
                try {
                  await api(
                    ctx.base + "/doubao/accounts/" + job.account + "/task",
                    { job: job.id },
                  );
                } catch (e) {
                  note(e.message);
                }
              }}
            >
              查看豆包窗口
            </B>
          )}
          {job.raw_video && find(job.raw_video) && (
            <a href={media(job.raw_video)} download="豆包原片.mp4">
              原片
            </a>
          )}
        </div>
      )}
      {notice && <div role="status">{notice}</div>}
      {issue ? (
        <small>{issue}</small>
      ) : (
        !waiting && (
          <>
            {pack ? (
              <>
                <audio src={media(pack.audio.id)} controls />
                <details>
                  <summary>
                    核对指令与时间点 · {pack.plan.seconds.toFixed(2)} 秒对白
                  </summary>
                  <p>{pack.prompt}</p>
                </details>
                <B
                  className="pf-run"
                  icon={busy ? LoaderCircle : Film}
                  disabled={!!busy || !ready}
                  onClick={send}
                  size={16}
                >
                  {busy || "确认生成 · " + pack.plan.duration + " 秒"}
                </B>
                {!ready && (
                  <small>
                    先在账号池打开并登录豆包，或用下方已有视频在本机处理。
                  </small>
                )}
                <details>
                  <summary>已有视频，仅校正口型</summary>
                  <select
                    aria-label="原始视频"
                    disabled={!!busy}
                    value={source}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">选择素材库视频</option>
                    {ctx.all
                      .filter((a) => a.mime.startsWith("video/"))
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                  <B
                    icon={AudioLines}
                    size={14}
                    disabled={!source || !!busy}
                    onClick={align}
                  >
                    本机校正口型
                  </B>
                </details>
              </>
            ) : (
              <B
                className="pf-run"
                icon={busy ? LoaderCircle : Clapperboard}
                size={16}
                disabled={!!busy}
                onClick={prepare}
              >
                {busy || "准备对白与角色图"}
              </B>
            )}
          </>
        )
      )}
      <small>
        {result?.ready === false
          ? "尚未安装口型模型，请运行 npm run lips:install。"
          : "按配音时长编排动作和神态。确认后只上传角色图和指令，视频返回后在本机校正口型。请核对站位与表演。"}
      </small>
    </section>
  );
}
