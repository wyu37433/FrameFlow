import React, { useState, useEffect } from "react";
import {
  Video,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  LoaderCircle,
} from "lucide-react";
import { api, Button as B } from "./shared";

// Fetch only when the pool or its results change. Ordinary status polls must
// not reset playback or keep transferring the entire project history.
export function useAccountVideos(endpoint, accounts, jobs) {
  const [clips, set] = useState(null),
    [failed, fail] = useState(false),
    [revision, bump] = useState(0);
  const slots = accounts.map((a) => a.id + ":" + a.pending).join(",");
  const results = jobs
    .filter((j) => j.kind === "video" && j.asset)
    .map((j) => j.asset.id)
    .join(",");
  useEffect(() => {
    if (!slots) return;
    let disposed = false;
    api(endpoint + "/account-videos")
      .then((rows) => {
        if (disposed) return;
        const map = new Map();
        for (const video of rows) {
          if (!map.has(video.account)) map.set(video.account, []);
          map.get(video.account).push(video);
        }
        set(map);
        fail(false);
      })
      .catch(() => {
        if (!disposed) fail(true);
      });
    return () => {
      disposed = true;
    };
  }, [endpoint, slots, results, revision]);
  return { clips, failed, refresh: () => bump((n) => n + 1) };
}

function Player({ src, label, reload }) {
  const [failed, set] = useState(false);
  if (failed)
    return (
      <B
        className="db-film-empty"
        icon={RefreshCw}
        size={17}
        onClick={() => {
          set(false);
          reload();
        }}
      >
        加载失败，重试
      </B>
    );
  return (
    <video
      aria-label={label}
      controls
      playsInline
      preload="metadata"
      src={src}
      onError={() => set(true)}
    />
  );
}
export function AccountPreview({ account, base, board, jobs, previews }) {
  const { id, label } = account;
  const videos = previews.clips?.get(id) || [];
  const [chosen, choose] = useState(null),
    [playing, play] = useState(null);
  const index = Math.max(
    0,
    videos.findIndex((v) => v.asset === (chosen || playing)),
  );
  const item = videos[index];
  const scene = item && board.find((s) => s.id === item.scene);
  const shot = scene?.shots.find((s) => s.id === item.shot);
  const title = shot?.title || "创作视频";
  const note = scene && board.length > 1 ? scene.title + " · " + title : title;
  const latest = jobs.find((j) => j.account === id && j.kind === "video");
  const pending = jobs.find(
    (j) =>
      j.account === id &&
      j.kind === "video" &&
      ["queued", "running", "sent", "review"].includes(j.status),
  );
  const state = {
    queued: "视频排队中",
    running: "准备生成",
    sent: "视频生成中",
    review: "视频待核对",
  }[pending?.status];
  const empty =
    state ||
    (!previews.clips
      ? "读取视频中"
      : latest?.status === "failed"
        ? "视频未完成"
        : "暂无视频");
  const select = (next) => {
    play(null);
    choose(next === 0 ? null : videos[next].asset);
  };
  // Pin a playing video until it pauses. Manual history selections stay put.
  useEffect(() => {
    if (chosen && !videos.some((v) => v.asset === chosen)) choose(null);
  }, [chosen, videos]);
  return (
    <div
      className="db-film"
      role="group"
      aria-label={label + " 的视频预览"}
      onPlayCapture={() => play(item.asset)}
      onPauseCapture={() => play(null)}
    >
      {item ? (
        <Player
          key={item.asset}
          src={"/api" + base + "/assets/" + item.asset}
          label={label + " · " + note}
          reload={previews.refresh}
        />
      ) : previews.failed ? (
        <B
          className="db-film-empty"
          icon={RefreshCw}
          size={17}
          onClick={previews.refresh}
        >
          重新读取视频
        </B>
      ) : (
        <div className="db-film-empty" role="status">
          {state ? <LoaderCircle size={18} /> : <Video size={19} />} {empty}
        </div>
      )}
      {item && (
        <div className="db-film-caption">
          <span title={note}>{note}</span>
          {videos.length > 1 && (
            <>
              <B
                icon={ChevronLeft}
                size={15}
                label={label + " 上一条视频"}
                disabled={!index}
                onClick={() => select(index - 1)}
              />
              <small>
                {index + 1} / {videos.length}
              </small>
              <B
                icon={ChevronRight}
                size={15}
                label={label + " 下一条视频"}
                disabled={index === videos.length - 1}
                onClick={() => select(index + 1)}
              />
            </>
          )}
        </div>
      )}
      {item && state && <small className="db-film-state">{state}</small>}
    </div>
  );
}
