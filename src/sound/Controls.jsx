import React, { useSyncExternalStore } from "react";
import { Volume2, VolumeX, AudioLines, Check, Play } from "lucide-react";
import { Button as B } from "../shared";
import { subscribe, getSound, configure, sound } from "./audio";
import "./sound.css";
export const useSound = () => useSyncExternalStore(subscribe, getSound);
export function SoundButton() {
  const { muted } = useSound();
  return (
    <B
      label={muted ? "开启交互音效" : "静音交互音效"}
      className="ff-speaker"
      icon={muted ? VolumeX : Volume2}
      onClick={() => {
        configure({ muted: !muted });
        if (muted) sound("set", { demo: true });
      }}
    />
  );
}
export function SoundPanel() {
  const { muted, volume, focus, pack, movement, trail } = useSound();
  const test = () => sound("link", { demo: true });
  return (
    <fieldset className="ff-audio">
      <div className="row">
        <SoundButton />
        <strong>交互音效</strong>
        <div className="spacer" />
        <B
          className="ff-listen"
          size={16}
          disabled={muted}
          onClick={test}
          icon={AudioLines}
        >
          试听
        </B>
      </div>
      <div className="row ff-motion-row">
        <label htmlFor="ff-main-level">整体音量</label>
        <input
          id="ff-main-level"
          type="range"
          min="0"
          max="100"
          aria-label="交互音量"
          value={muted ? 0 : volume}
          onChange={(e) => {
            const n = +e.target.value;
            configure(n ? { volume: n, muted: false } : { muted: true });
          }}
          onPointerUp={test}
          onKeyUp={(e) => {
            if (e.key.startsWith("Arrow")) test();
          }}
        />
        <output>{muted ? "静音" : volume + "%"}</output>
      </div>
      <div className="row ff-motion-row">
        <label htmlFor="ff-motion-level">移动音量</label>
        <input
          id="ff-motion-level"
          type="range"
          min="0"
          max="100"
          value={movement}
          disabled={muted || focus}
          onChange={(e) => configure({ movement: +e.target.value })}
          onPointerUp={() => sound("glide")}
          onKeyUp={(e) => {
            if (e.key.startsWith("Arrow")) sound("glide");
          }}
        />
        <output>{movement}%</output>
      </div>
      <div className="ff-modes" role="group" aria-label="音色">
        {[
          ["foley", "Freesound 拟音"],
          ["studio", "经典音色"],
        ].map(([id, label]) => (
          <B
            key={id}
            aria-pressed={pack === id}
            onClick={() => {
              configure({ pack: id });
              test();
            }}
          >
            {label}
          </B>
        ))}
      </div>
      <div className="ff-samples" role="group" aria-label="分项试听">
        {[
          ["hover", "悬停"],
          ["click", "点按"],
          ["glide", "滑动"],
          ["drag", "拖动"],
          ["zoomIn", "缩放"],
          ["step", "刻度"],
          ["land", "落位"],
          ["link", "连线"],
          ["add", "新增"],
          ["ready", "完成"],
        ].map(([id, label]) => (
          <B
            key={id}
            data-demo-click={id === "click" ? "" : undefined}
            icon={Play}
            size={12}
            label={"试听" + label}
            disabled={muted}
            onClick={() => sound(id, { demo: true })}
          >
            {label}
          </B>
        ))}
      </div>
      <div className="ff-modes" role="group" aria-label="反馈模式">
        {["细腻反馈", "专注模式"].map((label, i) => (
          <B
            key={label}
            icon={focus === !!i ? Check : null}
            size={15}
            aria-pressed={focus === !!i}
            onClick={() => {
              configure({ focus: !!i });
              test();
            }}
          >
            {label}
          </B>
        ))}
      </div>
      <B
        className="ff-light"
        aria-pressed={trail}
        disabled={focus}
        icon={trail ? Check : null}
        size={14}
        onClick={() => configure({ trail: !trail })}
      >
        鼠标微光与点击粒子 · {trail && !focus ? "开" : "关"}
      </B>
      <small>
        {focus
          ? "只提示连线、增删、编排和任务完成等关键操作。"
          : "移入按钮轻响一次，点击时再确认。移动音量调至 0 仍保留这两声。"}
        预览时自动静音，不影响素材原声。
      </small>
    </fieldset>
  );
}
