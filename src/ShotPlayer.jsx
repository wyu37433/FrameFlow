import React, { useRef, useEffect, useLayoutEffect } from "react";
import { ImagePlus } from "lucide-react";

// A paired video and dub share one playback slot. Standalone audition controls
// use the same slot so a second voice cannot play over an earlier audition.
let owner;
function claimPreview(el, voice) {
  if (owner?.el !== el) {
    owner?.el.pause();
    owner?.voice?.pause();
  }
  owner = { el, voice };
}
export function Audition({ disabled, player, ...props }) {
  const fallback = useRef();
  const ref = player || fallback;
  useEffect(() => {
    const el = ref.current;
    return () => {
      el.pause();
      if (owner?.el === el) owner = null;
    };
  }, [props.src]);
  useLayoutEffect(() => {
    if (disabled) ref.current?.pause();
  }, [disabled]);
  return (
    <audio
      {...props}
      ref={ref}
      aria-disabled={disabled}
      onPlay={(e) =>
        disabled ? e.currentTarget.pause() : claimPreview(e.currentTarget)
      }
    />
  );
}

export default function ShotPlayer({
  shot,
  asset,
  audio,
  active = false,
  paused = false,
  onFailure,
}) {
  const movie = useRef(),
    voice = useRef();
  const hasVideo = asset?.mime?.startsWith("video/");
  const play = (el) =>
    el.play().catch((error) => {
      if (error.name !== "AbortError" && el.isConnected) onFailure?.();
    });
  function sync(e) {
    const v = movie.current,
      a = voice.current;
    if (!a || !v || (active && v.ended)) return;
    a.playbackRate = v.playbackRate;
    if (a.duration && v.currentTime >= a.duration) {
      a.pause();
      return;
    }
    if (e.type === "seeked" || Math.abs(a.currentTime - v.currentTime) > 0.14)
      a.currentTime = v.currentTime;
    if (!paused && !v.paused && !v.seeking && v.readyState >= 2 && a.paused)
      play(a);
  }
  useLayoutEffect(() => {
    if (voice.current) voice.current.volume = shot.dub?.gain ?? 1;
    if (movie.current)
      movie.current.volume = audio ? (shot.dub?.original ?? 0) : 1;
  }, [shot.dub?.gain, shot.dub?.original, audio?.id, asset?.id]);
  useLayoutEffect(() => {
    const v = movie.current,
      a = voice.current,
      el = v || a;
    if (!el) return;
    const claim = () => {
      if (paused) {
        el.pause();
        a?.pause();
      } else claimPreview(el, a);
    };
    el.addEventListener("play", claim);
    return () => {
      el.removeEventListener("play", claim);
      el.pause();
      a?.pause();
      if (owner?.el === el) owner = null;
    };
  }, [asset?.id, audio?.id, paused]);
  useLayoutEffect(() => {
    const v = movie.current,
      a = voice.current;
    if (paused) {
      v?.pause();
      a?.pause();
      return;
    }
    if (!active) return;
    if (v && !v.ended) play(v);
    else if (a && !a.ended) {
      claimPreview(v || a, a);
      play(a);
    }
  }, [active, paused, asset?.id, audio?.id]);
  return (
    <div
      className="wf-player nodrag nopan nowheel"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {hasVideo ? (
        <video
          ref={movie}
          aria-label={shot.title + "视频预览"}
          playsInline
          controls={!active}
          src={asset.url}
          preload="metadata"
          onPlaying={sync}
          onTimeUpdate={sync}
          onSeeked={sync}
          onRateChange={sync}
          onPause={(e) => {
            if (!active || !e.currentTarget.ended) voice.current?.pause();
          }}
          onWaiting={() => voice.current?.pause()}
          onSeeking={() => voice.current?.pause()}
          onError={() => onFailure?.()}
        />
      ) : asset ? (
        <img src={asset.url} alt={asset.name} draggable={false} />
      ) : (
        <div className="wf-nomedia">
          <ImagePlus size={24} />
          {shot.description || "等待添加画面"}
        </div>
      )}
      {audio && (
        <audio
          aria-label={shot.title + "配音预览"}
          ref={voice}
          src={audio.url}
          controls={!hasVideo && !active}
          preload="metadata"
          onError={() => onFailure?.()}
        />
      )}
    </div>
  );
}
