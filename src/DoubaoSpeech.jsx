import { stageKey } from "../server/performance.js";
import React, { useEffect, useRef, useState } from "react";
import { AudioLines, RefreshCw, Users, LockKeyhole } from "lucide-react";
import { Button as B, api } from "./shared";
import { sound } from "./sound/audio";
import { Audition } from "./ShotPlayer";
const states = {
  queued: "排队中",
  running: "核对音色",
  sent: "等待朗读",
  review: "待核对",
  done: "已生成",
  failed: "未完成",
  cancelled: "已停止",
};
const pending = (j) => ["queued", "running", "sent"].includes(j?.status);
const fits = (j, s, role) =>
  j &&
  j.roleId === (role?.id || "") &&
  j.prompt === s.dialogue.trim() &&
  j.speakerKey === (role ? role.speaker : s.dub?.speaker)?.key;

export function useSpeech(ctx, show) {
  const { base, scene, me, read, activeModal } = ctx;
  const endpoint = base + "/doubao/voices";
  const storeKey = endpoint + "/" + scene.id;
  const [refreshKey, trigger] = useState(0);
  const [data, set] = useState({ accounts: [], jobs: [] }),
    [busy, work] = useState(false),
    [notice, note] = useState("");
  const revision = useRef(0),
    ref = useRef(ctx),
    mounted = useRef(false);
  ref.current = ctx;
  const auto = useRef(
    new Set(JSON.parse(sessionStorage.getItem(storeKey) || "[]")),
  );
  const remember = () =>
    sessionStorage.setItem(storeKey, JSON.stringify([...auto.current]));
  const voices = new Map();
  for (const a of data.accounts)
    if (a.state === "ready")
      for (const v of a.voices) {
        const match = voices.get(v.key) || { ...v, labels: [], current: false };
        match.labels.push(a.label);
        match.current ||= v.selected;
        voices.set(v.key, match);
      }
  function apply(list, automatic) {
    const { transform, A } = ref.current;
    const files = list.map((j) => ({
      id: j.asset,
      name: j.name,
      mime: j.mime,
      size: j.size,
    }));
    A((old) => [
      ...files.filter((a) => !old.some((o) => o.id === a.id)),
      ...old,
    ]);
    let count = 0;
    transform((board) => {
      const next = board.map((a) =>
        a.id !== scene.id
          ? a
          : {
              ...a,
              shots: a.shots.map((s) => {
                const j = list.find((t) => t.shot === s.id);
                const r = board[0].cast?.find(
                  (c) => c.id === (s.roleId ?? board[0].lead),
                );
                if (
                  !fits(j, s, r) ||
                  s.audio === j.asset ||
                  (automatic && s.audio !== j.previous)
                )
                  return s;
                count++;
                return {
                  ...s,
                  audio: j.asset,
                  dub: {
                    ...s.dub,
                    record: {
                      asset: j.asset,
                      key: j.speakerKey,
                      roleId: j.roleId,
                      text: j.prompt,
                    },
                  },
                };
              }),
            },
      );
      return count ? next : board;
    });
    if (count) {
      sound("ready");
      ref.current.toast("已绑定 " + count + " 段豆包配音");
    } else ref.current.toast("镜头设置已变，配音已留在素材库");
  }
  async function refresh() {
    const rev = ++revision.current;
    const result = await api(endpoint + "?scene=" + scene.id);
    if (rev !== revision.current || !mounted.current) return;
    set(result);
    const settled = result.jobs.filter(
      (j) => auto.current.has(j.id) && !pending(j),
    );
    for (const j of settled) auto.current.delete(j.id);
    if (settled.length) remember();
    const done = settled.filter((j) => j.status === "done" && j.asset);
    if (done.length) apply(done, true);
    const err = settled.find((j) => j.status !== "done");
    if (err) ref.current.toast(err.detail || states[err.status]);
  }
  useEffect(() => {
    mounted.current = true;
    if (!me.local || read) return;
    let timer,
      disposed = false;
    async function poll() {
      try {
        await refresh();
      } catch (e) {
        if (!disposed) note(e.message);
      }
      if (!disposed && (auto.current.size || show))
        timer = setTimeout(poll, auto.current.size ? 1250 : 6000);
    }
    if (!activeModal) poll();
    return () => {
      disposed = true;
      mounted.current = false;
      clearTimeout(timer);
      revision.current++;
    };
  }, [storeKey, show, activeModal, read, me.local, refreshKey]);
  async function run(fn) {
    if (busy) return;
    work(true);
    note("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      note(e.message);
    } finally {
      work(false);
    }
  }
  function scan() {
    run(async () => {
      const { results } = await api(endpoint + "/sync", {});
      note(
        results
          .map((r) => r.label + " · " + (r.error || r.count + " 个音色"))
          .join("，"),
      );
    });
  }
  function submit(shots) {
    const tasks = shots.map((s) => {
      const r = ctx.actor(s);
      return {
        kind: "voice",
        shot: s.id,
        roleId: r?.id || "",
        speaker: r ? r.speaker : s.dub?.speaker,
        previous: s.audio,
        prompt: s.dialogue.trim(),
      };
    });
    if (!tasks.length || tasks.length > 60)
      return note("每批可提交 1 到 60 段台词");
    if (tasks.some((t) => !t.prompt || t.prompt.length > 1000))
      return note("每段台词需要 1 到 1000 字");
    if (
      !confirm(
        "将 " +
          tasks.length +
          " 段台词发送至豆包账号池朗读，可能消耗额度。任务会临时切换到「" +
          tasks[0].speaker.name +
          "」，完成后恢复原音色。新配音将绑定到对应镜头，旧音频保留在素材库。继续吗？",
      )
    )
      return;
    run(async () => {
      if (!(await ctx.sync())) throw Error("请先保存项目");
      const { ids } = await api(base + "/doubao/jobs", {
        scene: scene.id,
        tasks,
      });
      for (const id of ids) auto.current.add(id);
      remember();
      trigger((n) => n + 1);
      ctx.toast("已加入豆包配音队列");
    });
  }
  return {
    voices,
    scan,
    busy,
    notice,
    submit,
    jobs: data.jobs.filter((j) => !j.cue),
    cueJobs: data.jobs.filter((j) => j.cue),
    submitCue(s, c) {
      const speaker = ctx.cast.find((r) => r.id === c.role)?.speaker;
      if (
        !speaker ||
        !c.text.trim() ||
        !confirm(
          "发送这一句至豆包账号池？将临时切换为「" +
            speaker.name +
            "」，结束后恢复原音色。可能消耗额度并留下对话。",
        )
      )
        return;
      run(async () => {
        if (!(await ctx.sync())) throw Error("请先保存项目");
        await api(base + "/doubao/jobs", {
          scene: scene.id,
          tasks: [
            {
              kind: "voice",
              shot: s.id,
              cue: c.id,
              roleId: c.role,
              prompt: c.text.trim(),
              previous: c.audio,
              speaker,
            },
          ],
        });
        trigger((n) => n + 1);
      });
    },
    apply,
    accounts: data.accounts,
  };
}
export function SpeakerPicker({ ctx, value, change }) {
  const { voices, busy, notice, scan, accounts } = ctx.speech;
  const match = voices.get(value?.key);
  return (
    <div className="sp-picker">
      <div className="sp-title">
        <AudioLines size={16} />
        豆包音色
        <span>
          {accounts.filter((a) => a.state === "ready").length} 个账号就绪
        </span>
      </div>
      <select
        aria-label="豆包音色"
        disabled={ctx.read || busy}
        value={value?.key || ""}
        onChange={(e) => {
          const v = voices.get(e.target.value);
          change(v ? { key: v.key, name: v.name } : undefined);
        }}
      >
        <option value="">未绑定豆包音色</option>
        {value && !match && (
          <option value={value.key}>{value.name} · 待同步</option>
        )}
        {[...voices.values()].map((v) => (
          <option key={v.key} value={v.key}>
            {v.name} · {v.tags}
            {v.current ? " · 当前" : ""}
          </option>
        ))}
      </select>
      {!ctx.read && (
        <div className="sp-tools">
          <B icon={RefreshCw} size={13} disabled={busy} onClick={scan}>
            {busy ? "处理中…" : "同步音色"}
          </B>
          <B
            icon={Users}
            size={14}
            onClick={() => ctx.open("doubao", { tab: "jobs" })}
          >
            账号池
          </B>
        </div>
      )}
      <small>
        {match
          ? "已锁定 · " + match.name + "，可用账号 " + match.labels.join("、")
          : value
            ? "音色未匹配，请先登录并同步。不会自动换声。"
            : "登录后同步豆包音色，选择后同一角色跨场次共用。"}
      </small>
      {notice && <small role="status">{notice}</small>}
    </div>
  );
}
export function outdated(s, role, cast) {
  const record = s.dub?.record;
  if (!s.audio) return false;
  if (s.stage?.live?.audio === s.audio)
    return stageKey(s.stage, cast) !== s.stage.live.voiceKey;
  if (s.stage?.result?.audio === s.audio)
    return stageKey(s.stage, cast) !== s.stage.result.key;
  const key = (role ? role.speaker : s.dub?.speaker)?.key;
  if (record?.asset !== s.audio) return !!key;
  return (
    record.key !== key ||
    record.roleId !== (role?.id || "") ||
    record.text !== s.dialogue.trim()
  );
}
export function Talk({ ctx, s, role, choose, patch }) {
  const { voices, jobs, busy, notice, submit, scan, apply } = ctx.speech;
  const speaker = role ? role.speaker : s.dub?.speaker;
  const job = jobs.find((j) => j.shot === s.id);
  const locked = pending(job) || job?.status === "review";
  const audio = job?.asset && s.audio !== job.asset && fits(job, s, role);
  const ready = voices.has(speaker?.key);
  const group = role
    ? ctx.scene.shots.filter(
        (x) => !x.stage && ctx.actor(x)?.id === role.id && x.dialogue.trim(),
      )
    : [];
  return (
    <>
      {role ? (
        <div className="sp-picker">
          <div className="sp-title">
            <LockKeyhole size={14} />
            {role.name} · {speaker?.name || "未绑定豆包音色"}
          </div>
          <div className="sp-tools">
            <B size={14} icon={Users} onClick={() => choose("role", role.id)}>
              角色音色
            </B>
            <B icon={RefreshCw} size={13} disabled={busy} onClick={scan}>
              同步音色
            </B>
          </div>
          {speaker && !ready && (
            <small>没有匹配此音色的就绪账号，请登录并同步。</small>
          )}
          {notice && <small role="status">{notice}</small>}
        </div>
      ) : (
        <SpeakerPicker
          ctx={ctx}
          value={speaker}
          change={(speaker) => patch({ speaker })}
        />
      )}
      {outdated(s, role, ctx.cast) && (
        <small className="sp-warn">
          现有录音与当前角色、音色或台词不匹配，请重新生成。
        </small>
      )}
      {speaker && (
        <>
          <B
            className="wf-primary"
            icon={AudioLines}
            size={16}
            disabled={
              busy ||
              locked ||
              !ready ||
              !s.dialogue.trim() ||
              s.dialogue.trim().length > 1000
            }
            onClick={() => submit([s])}
          >
            豆包生成配音
          </B>
          {group.length > 1 && (
            <B
              className="wf-soft"
              disabled={busy || !ready || locked}
              onClick={() => submit(group)}
            >
              本场同角色配音 · {group.length} 镜
            </B>
          )}
          <small>
            按账号负载均分，单段最多 1000 字。仅保存当前任务页朗读的声音。
          </small>
        </>
      )}
      {job && (
        <>
          <small>
            {states[job.status]} · {job.label} · {job.speakerName}
            <br />
            {job.detail}
          </small>
          {audio && (
            <>
              <Audition
                controls
                disabled={!!ctx.activeModal}
                src={"/api" + ctx.base + "/assets/" + job.asset}
              />
              <B
                className="wf-soft"
                disabled={locked}
                onClick={() => apply([job], false)}
              >
                应用这段豆包配音
              </B>
            </>
          )}
        </>
      )}
      <B
        className="wf-soft"
        onClick={() => ctx.open("doubao", { tab: "jobs" })}
      >
        账号池与任务记录
      </B>
    </>
  );
}
