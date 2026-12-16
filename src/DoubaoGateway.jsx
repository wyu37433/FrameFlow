import { sound } from "./sound/audio";
import React, { useEffect, useState, useRef } from "react";
import {
  Cable,
  RefreshCw,
  Check,
  ArrowRight,
  Clapperboard,
  WandSparkles,
  MessagesSquare,
} from "lucide-react";
import { Button as B, api } from "./shared";
import "./gateway.css";

const actions = [
  [
    "storyboard",
    "剧本拆镜",
    Clapperboard,
    "把故事或剧本粘贴到这里，生成可预览的分镜草稿。",
    "生成分镜草稿",
  ],
  [
    "polish",
    "润色提示词",
    WandSparkles,
    "输入希望完善的构图、光线和人物动作。",
    "生成润色稿",
  ],
  [
    "chat",
    "创作问答",
    MessagesSquare,
    "输入当前的创作问题，例如如何让最后一镜更有悬念。",
    "发送问题",
  ],
];
export default function DoubaoGateway({
  base,
  scene,
  initial = "",
  append,
  editPrompt,
  onReply,
  onBusy,
}) {
  const url = base + "/doubao/gateway";
  const [info, config] = useState(null),
    [key, secret] = useState(""),
    [models, options] = useState([]),
    [model, pick] = useState(""),
    [busy, wait] = useState(""),
    [error, warn] = useState(""),
    [result, save] = useState(null),
    [mode, choose] = useState("storyboard"),
    [shotId, select] = useState(""),
    [drafts, set] = useState({
      storyboard: initial,
      chat: initial,
      polish: "",
    });
  const live = useRef(true),
    scroll = useRef();
  const prompt = drafts[mode];
  const active = actions.find((a) => a[0] === mode);
  const shot = scene.shots.find((s) => s.id === shotId);
  useEffect(() => {
    live.current = true;
    api(url)
      .then((r) => {
        if (live.current) config(r);
      })
      .catch((e) => {
        if (live.current) warn(e.message);
      });
    return () => {
      live.current = false;
    };
  }, [url]);
  function reset() {
    warn("");
    save(null);
  }
  function update(value) {
    set((prev) => ({ ...prev, [mode]: value }));
    reset();
  }
  function change(id) {
    if (id !== mode) {
      choose(id);
      reset();
    }
  }
  async function run(action) {
    if (busy) return;
    warn("");
    wait(action);
    onBusy?.(true);
    try {
      if (action !== "models") save(null);
      const data = await api(url, {
        action,
        key,
        ...(action === "models" ? {} : { model, prompt }),
      });
      if (!live.current) return;
      if (action === "models") {
        options(data.models);
        const next = data.models.includes(model)
          ? model
          : data.models.includes("doubao-fast")
            ? "doubao-fast"
            : data.models[0];
        if (model !== next) save(null);
        pick(next);
      } else {
        save(data);
        sound("ready");
        requestAnimationFrame(() =>
          scroll.current?.scrollIntoView({ block: "nearest" }),
        );
      }
    } catch (e) {
      if (!live.current) return;
      if (
        action === "models" ||
        e.status === 401 ||
        e.message.includes("模型已不在")
      ) {
        options([]);
        pick("");
      }
      warn(e.message);
    } finally {
      if (live.current) {
        wait("");
        onBusy?.(false);
      }
    }
  }
  return (
    <div className="gw">
      <div className="gw-title">
        <Cable size={18} />
        <strong>doubao2api</strong>
        <span>{info?.address || "本机文字网关"}</span>
      </div>
      <fieldset disabled={!!busy}>
        <div className="gw-box">
          <div className="gw-flex">
            <input
              aria-label="网关 API Key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={
                info?.configured
                  ? "已设置服务端密钥，可临时替换"
                  : "网关 API Key · 仅本次使用"
              }
              value={key}
              maxLength={512}
              onChange={(e) => {
                secret(e.target.value);
                options([]);
                pick("");
                reset();
              }}
            />
            <B
              icon={RefreshCw}
              size={14}
              className="soft"
              onClick={() => run("models")}
            >
              {busy === "models" ? "连接中…" : "测试连接"}
            </B>
          </div>
          {models.length > 0 ? (
            <div className="gw-flex">
              <select
                aria-label="豆包网关模型"
                value={model}
                onChange={(e) => {
                  pick(e.target.value);
                  reset();
                }}
              >
                {models.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              <span className="gw-ok">
                <Check size={14} />
                {models.length} 个模型
              </span>
            </div>
          ) : (
            <small>
              {info && !info.address
                ? "网关端口配置无效，请检查服务端设置。"
                : "请先启动本机网关，测试连接会读取模型列表。请勿输入网页账号密码或 Cookie。"}
            </small>
          )}
        </div>
        <div className="gw-types">
          {actions
            .filter((a) => a[0] !== "polish" || editPrompt)
            .map(([id, name, Icon]) => (
              <B
                icon={Icon}
                size={14}
                key={id}
                aria-pressed={mode === id}
                onClick={() => change(id)}
              >
                {name}
              </B>
            ))}
        </div>
        {mode === "polish" && (
          <select
            aria-label="待润色镜头"
            value={shotId}
            onChange={(e) => {
              const id = e.target.value;
              select(id);
              update(editPrompt.get(id) || "");
            }}
          >
            <option value="">选择待润色镜头</option>
            {scene.shots.map((s, i) => (
              <option key={s.id} value={s.id} disabled={editPrompt.blocked(s)}>
                {i + 1} · {s.title}
              </option>
            ))}
          </select>
        )}
        <textarea
          aria-label="网关创作内容"
          rows={5}
          maxLength={8000}
          placeholder={active[3]}
          value={prompt}
          onChange={(e) => update(e.target.value)}
        />
        <div className="gw-flex gw-submit">
          <small>
            仅发送本次文字，可能使用豆包额度。出图仍在网页账号池完成。
          </small>
          <B
            className="primary"
            disabled={
              !model ||
              !prompt.trim() ||
              (mode === "polish" && (!shot || editPrompt.blocked(shot)))
            }
            onClick={() => run(mode)}
          >
            {busy && busy !== "models" ? "等待网关回复…" : active[4]}
            <ArrowRight size={14} />
          </B>
        </div>
      </fieldset>
      {error && (
        <div className="gw-error" role="alert">
          {error}
        </div>
      )}
      {result && (
        <div className="gw-result" ref={scroll}>
          {result.shots ? (
            <>
              <strong>分镜草稿 · {result.shots.length} 镜</strong>
              <ol>
                {result.shots.map((s, i) => (
                  <li key={i}>
                    <b>{s.title}</b>　{s.kind} · {s.duration} 秒
                    <div>{s.description}</div>
                    {s.dialogue && <small>“{s.dialogue}”</small>}
                  </li>
                ))}
              </ol>
              {scene.shots.length + result.shots.length > 1000 ? (
                <small>当前场次镜头数量已达上限，请切换场次。</small>
              ) : (
                <B
                  className="primary"
                  disabled={!!busy}
                  onClick={() => {
                    append(result.shots);
                    save(null);
                    set((p) => ({ ...p, storyboard: "" }));
                  }}
                >
                  追加 {result.shots.length} 镜到当前场次
                </B>
              )}
            </>
          ) : (
            <>
              <div className="gw-text">{result.text}</div>
              {mode === "polish" ? (
                <B
                  className="primary"
                  disabled={!!busy || !shot || editPrompt.blocked(shot)}
                  onClick={() => {
                    editPrompt.apply(shot.id, result.text);
                    update(result.text);
                  }}
                >
                  应用到该镜提示词
                </B>
              ) : (
                <div className="gw-flex">
                  <B
                    className="soft"
                    onClick={() => {
                      set((p) => ({
                        ...p,
                        storyboard: result.text.slice(0, 8000),
                      }));
                      change("storyboard");
                    }}
                    disabled={result.text.length > 8000 || !!busy}
                  >
                    用回复拆镜
                  </B>
                  {onReply && (
                    <B
                      className="primary"
                      disabled={!!busy}
                      onClick={() => onReply(result.text)}
                    >
                      加入对话
                    </B>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
