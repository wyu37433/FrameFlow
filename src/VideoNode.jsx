import React, { useEffect, useState } from "react";
import {
  Video,
  GripVertical,
  X,
  ArrowUpRight,
  Check,
  ChevronRight,
} from "lucide-react";
import { Button as B, api, Media } from "./shared";

import "./nodes.css";
import ShotPlayer from "./ShotPlayer";

export const nodeWidth = 368,
  nodeHeight = 556;
export function motionPrompt(s) {
  return [s.kind, s.title, s.description]
    .filter(Boolean)
    .join("，")
    .slice(0, 2000);
}
const states = {
  queued: "排队中",
  running: "准备中",
  sent: "正在生成",
  review: "待核对",
  done: "已完成",
  failed: "未完成",
  cancelled: "已停止",
};
export function useClips(base, scene, enabled, modal) {
  const [clips, set] = useState({});
  useEffect(() => {
    if (!enabled || modal) return;
    let disposed = false,
      timer;
    async function refresh() {
      try {
        const rows = await api(base + "/doubao/videos?scene=" + scene);
        if (disposed) return;
        const next = {};
        for (const row of rows) next[row.shot] ??= row;
        set(next);
        if (
          Object.values(next).some((j) =>
            ["queued", "running", "sent"].includes(j.status),
          )
        )
          timer = setTimeout(refresh, 2800);
      } catch {
        if (!disposed) timer = setTimeout(refresh, 12000);
      }
    }
    refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [base, scene, enabled, modal]);
  return clips;
}

export default function VideoNode({
  shot: s,
  index,
  clip,
  base,
  open,
  read,
  change,
  find,
  paused,
  applyClip,
  start,
  focus,
}) {
  const node = s.videoNode;
  const media = clip?.asset
    ? {
        id: clip.asset,
        mime: clip.mime,
        url: "/api" + base + "/assets/" + clip.asset,
      }
    : find(s.asset);

  const [prompt, set] = useState(node.prompt);
  useEffect(() => set(node.prompt), [node.prompt]);
  const patch = (fields) =>
    change(s.id, { videoNode: { ...node, prompt, ...fields } });
  const locked =
    clip && ["queued", "running", "sent", "review"].includes(clip.status);
  const history = () =>
    open("doubao", { kind: "video", ids: [s.id], tab: "jobs" });
  const request = () =>
    open("doubao", { kind: "video", ids: [s.id], ratio: node.ratio, prompt });
  const applied = clip?.asset && clip.asset === s.asset;
  return (
    <div
      className="ff-generator"
      data-generator={s.id}
      style={{
        left: node.x,
        top: node.y,
        width: nodeWidth,
        height: nodeHeight,
      }}
    >
      <i className="ff-inlet" title="拖入其他分镜的输出连线，可更换来源" />
      <div
        className="ff-generator-head"
        onPointerDown={(e) => start(e, s)}
        onDoubleClick={focus}
      >
        <GripVertical size={16} />
        <Video size={18} />
        <strong>豆包 · 视频生成</strong>
        <span className="spacer" />
        {!read && (
          <B
            icon={X}
            size={16}
            label="移除视频节点"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => change(s.id, { videoNode: undefined })}
          />
        )}
      </div>
      <div className="ff-generator-body">
        <div className="ff-source">
          <div>
            <Media a={find(s.asset)} />
          </div>
          <strong>
            {String(index + 1).padStart(2, "0")}　{s.title}
          </strong>
          <span>{s.duration} 秒</span>
        </div>
        <textarea
          aria-label="视频动作提示词"
          placeholder="描述主体动作、镜头运动和氛围…"
          value={prompt}
          maxLength={2000}
          readOnly={read}
          onChange={(e) => set(e.target.value)}
          onBlur={() => {
            if (prompt !== node.prompt) patch({});
          }}
        />

        <div className="ff-generator-row">
          <select
            aria-label="视频画幅"
            disabled={read}
            value={node.ratio}
            onChange={(e) => patch({ ratio: e.target.value })}
          >
            {["16:9", "9:16", "1:1"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <span className="spacer" />
          {clip ? (
            <B onClick={history} title={clip.detail}>
              {clip.label} · {states[clip.status]} <ChevronRight size={14} />
            </B>
          ) : (
            <span>账号池自动均分</span>
          )}
        </div>
        {!read && (
          <div className="ff-generator-row">
            {clip?.asset && (
              <B
                className="ff-apply"
                icon={Check}
                size={16}
                disabled={!!applied}
                onClick={() => applyClip(clip)}
              >
                {applied ? "已应用" : "应用视频"}
              </B>
            )}
            <B className="ff-render" onClick={locked ? history : request}>
              {locked
                ? "查看任务"
                : clip?.asset
                  ? "再次生成"
                  : "分配账号并预览提示词"}
              <ArrowUpRight size={16} />
            </B>
          </div>
        )}
        <div className="wf-attached">
          <small>
            {media?.mime?.startsWith("video")
              ? "视频预览"
              : "静帧预览 · 待生成视频"}
          </small>
          <ShotPlayer
            paused={paused}
            asset={media}
            shot={s}
            audio={find(s.audio)}
          />
        </div>
      </div>
    </div>
  );
}
