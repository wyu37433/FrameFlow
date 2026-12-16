import React, { useRef, useLayoutEffect, useState, useCallback } from "react";
import { init } from "./engine";
import "./splash.css";
import { sound, hush, getSound } from "../sound/audio";
import { Volume2, VolumeX } from "lucide-react";

export function shouldPlay() {
  return (
    !location.hash.startsWith("#join=") &&
    new URLSearchParams(location.search).get("doubao") !== "1" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function Splash({ done, replay }) {
  const [listen, setListen] = useState(
    () => replay && !getSound().muted && !getSound().focus,
  );
  const [zero, startClock] = useState(null);
  useLayoutEffect(() => {
    if (!listen || zero === null) return;
    sound("intro", {
      demo: true,
      offset: Math.max(0, (performance.now() - zero) / 1000),
    });
    return hush;
  }, [listen, zero]);
  const cover = useRef(),
    space = useRef(),
    flights = useRef();
  const [fallback, F] = useState(false);
  const finish = useCallback(() => done(false), [done]);
  useLayoutEffect(() => {
    const controller = new AbortController(),
      signal = controller.signal;
    let raf;
    const layer = cover.current;
    const failSafe = setTimeout(finish, 7200);
    const skip = (e) => {
      if (e.target.closest?.(".ff-intro-audio") && e.key !== "Escape") {
        e.stopImmediatePropagation();
        return;
      }
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        finish();
      }
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", skip, { capture: true, signal });
    const fail = () => {
      if (!signal.aborted) F(true);
    };
    space.current.addEventListener("webglcontextlost", fail, { signal });
    init(space.current, flights.current, signal)
      .then((draw) => {
        if (!draw || signal.aborted) return;
        let start;
        function loop(now) {
          if (signal.aborted) return;
          if (start === undefined) {
            start = now;
            startClock(now);
          }
          const t = (now - start) / 1000;
          if (t >= 4.42) {
            finish();
            return;
          }
          draw(t);
          layer.style.opacity = String(
            1 - Math.min(1, Math.max(0, (t - 4.01) / 0.39)) ** 1.6,
          );
          raf = requestAnimationFrame(loop);
        }
        raf = requestAnimationFrame(loop);
      })
      .catch((e) => {
        console.warn("开屏切换到视频模式", e.message);
        fail();
      });
    return () => {
      clearTimeout(failSafe);
      cancelAnimationFrame(raf);
      controller.abort();
    };
  }, [finish]);
  return (
    <div
      className="ff-opening"
      ref={cover}
      role="dialog"
      aria-label="帧序开场动画"
      aria-modal="true"
    >
      <canvas ref={space} aria-hidden="true" />
      <canvas ref={flights} aria-hidden="true" />
      {fallback && (
        <video
          autoPlay
          playsInline
          muted
          src={
            innerHeight > innerWidth
              ? "/intro/portrait.mp4"
              : "/intro/intro.mp4"
          }
          onError={finish}
          onEnded={finish}
          onPlaying={(e) => {
            startClock(performance.now() - e.currentTarget.currentTime * 1000);
            cover.current.style.opacity = 1;
            cover.current.animate(
              [
                { opacity: 1, offset: 0 },
                { opacity: 1, offset: 0.9 },
                { opacity: 0, offset: 1 },
              ],
              { duration: 4420, fill: "forwards" },
            );
          }}
        />
      )}
      {!getSound().muted && (
        <button
          type="button"
          className="ff-intro-audio"
          aria-pressed={listen}
          onClick={() => setListen((v) => !v)}
        >
          {listen ? <Volume2 size={15} /> : <VolumeX size={15} />}
          {listen ? "关闭开场音效" : "听开场"}
        </button>
      )}
      <button type="button" onClick={finish} aria-label="跳过开场动画">
        跳过{" "}
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          stroke="currentColor"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 3l5 5-5 5M12 3v10" />
        </svg>
      </button>
    </div>
  );
}
