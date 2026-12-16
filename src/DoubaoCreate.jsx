import React, { useEffect, useState, useRef } from "react";
import {
  Clapperboard,
  MessagesSquare,
  WandSparkles,
  Image,
  Video,
  ArrowUpRight,
  Copy,
  Check,
  Plus,
  Square,
  ArrowRight,
  Layers3,
} from "lucide-react";
import { api, Button as B, Media } from "./shared";
import { plan } from "../server/balance";
import "./creator.css";

const tools = {
  storyboard: [
    "剧本拆镜",
    Clapperboard,
    "故事梗概或剧本",
    "输入故事或剧本，豆包将拆成包含景别、时长、画面和台词的分镜…",
  ],
  chat: [
    "创作问答",
    MessagesSquare,
    "创作问题",
    "人物为什么回来？如何让最后一句台词更有张力？",
  ],
  polish: [
    "提示词润色",
    WandSparkles,
    "原始描述",
    "写下人物、场景和镜头动作，豆包会补充构图、光线和细节…",
  ],
  image: ["生成图片", Image, "画面描述", "描述构图、人物、场景与光线…"],
  video: ["生成视频", Video, "视频描述", "描述镜头运动、人物动作、时长与画幅…"],
};
export const creationName = (k) => tools[k]?.[0] || "豆包创作";

export default function DoubaoCreate({
  base,
  draft,
  scene,
  data,
  endpoint,
  invoke,
  pending,
  append,
  apply,
  close,
  states,
  hidden,
  selectedJob,
  showJobs,
  toast,
}) {
  const [kind, mode] = useState(draft?.creation || "storyboard");
  const [prompt, write] = useState(draft?.prompt || "");
  const [account, assign] = useState("");
  const [target, bind] = useState(draft?.target || "");
  const [jobId, follow] = useState(null);
  const [answer, result] = useState(null);
  const [problem, report] = useState("");
  const [copied, copy] = useState(false);
  const [local, split] = useState(null);
  const [, Icon, label, hint] = tools[kind];
  const media = kind === "image" || kind === "video";
  const job = data.jobs.find((j) => j.id === jobId);
  const waiting = Boolean(
    jobId && (!job || ["queued", "running", "sent"].includes(job.status)),
  );
  const locked = pending || waiting;
  const [planned] = plan(data.accounts, [{ account }]);
  const predicted = data.accounts.find((a) => a.id === planned);
  const ready = data.accounts.some((a) => a.state === "ready");
  const selected = scene.shots.find((s) => s.id === target);
  const occupied =
    media && target && (!selected || data.locked?.includes(target));
  const rows = local || answer?.shots;
  const output = useRef();
  function reset() {
    follow(null);
    result(null);
    split(null);
    report("");
    copy(false);
  }
  useEffect(() => {
    if (!selectedJob) return;
    reset();
    mode(selectedJob.creation);
    write(selectedJob.prompt);
    bind(selectedJob.unbound ? "" : selectedJob.shot);
    assign("");
    follow(selectedJob.id);
  }, [selectedJob]);
  useEffect(() => {
    if (!job || job.status !== "done" || job.kind !== "text") return;
    let cancelled = false;
    api(endpoint + "/creations/" + job.id)
      .then((r) => {
        if (!cancelled) result(r);
      })
      .catch((e) => {
        if (!cancelled) report(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [job?.id, job?.status, endpoint]);
  useEffect(() => {
    if (!hidden && (job || local || answer || problem))
      output.current?.scrollIntoView({ block: "nearest" });
  }, [job?.id, job?.status, local, answer, problem, hidden]);
  function send() {
    reset();
    invoke(
      {
        scene: scene.id,
        creation: kind,
        prompt: prompt.trim(),
        account: account || undefined,
        target: media && target ? target : undefined,
      },
      follow,
    );
  }
  function paragraphs() {
    reset();
    const lines = prompt
      .split(/\n+/)
      .map((v) => v.trim())
      .filter(Boolean);
    if (lines.length > 30 || lines.some((line) => line.length > 4000))
      return report("每次最多拆分 30 行，每行最多 4000 字");
    split(lines.map((s) => ({ title: s.slice(0, 10), description: s })));
  }
  const canAppend = rows?.length && rows.length + scene.shots.length <= 1000;
  return (
    <div className="dc" hidden={hidden}>
      <div className="dc-scroll">
        <div className="dc-modes">
          {Object.entries(tools).map(([k, [title, Symbol]]) => (
            <B
              key={k}
              icon={Symbol}
              size={17}
              disabled={locked}
              aria-pressed={kind === k}
              onClick={() => {
                if (k !== kind) {
                  reset();
                  mode(k);
                }
              }}
            >
              {title}
            </B>
          ))}
        </div>
        <div className="dc-form">
          <div className="dc-line">
            <strong>
              <Icon size={17} />
              {label}
            </strong>
            <small>{prompt.length} / 8000</small>
          </div>
          <textarea
            aria-label={label}
            value={prompt}
            readOnly={locked}
            maxLength={8000}
            placeholder={hint}
            onChange={(e) => {
              reset();
              write(e.target.value);
            }}
          />
          <div className="dc-line dc-options">
            <label>
              {job && !waiting ? "下次使用" : "豆包账号"}
              <select
                aria-label="创作账号"
                disabled={locked}
                value={account}
                onChange={(e) => assign(e.target.value)}
              >
                <option value="">
                  自动均分
                  {!account && predicted && !job
                    ? " · 预计 " + predicted.label
                    : ""}
                </option>
                {account && !data.accounts.some((a) => a.id === account) && (
                  <option value={account} disabled>
                    账号已移除
                  </option>
                )}
                {data.accounts.map((a) => (
                  <option
                    value={a.id}
                    key={a.id}
                    disabled={a.state !== "ready"}
                  >
                    {a.label} · {states[a.state]}
                  </option>
                ))}
              </select>
            </label>
            {media && (
              <label>
                生成结果
                <select
                  aria-label="生成结果去向"
                  disabled={locked}
                  value={target}
                  onChange={(e) => {
                    reset();
                    bind(e.target.value);
                  }}
                >
                  <option value="">仅存入素材库</option>
                  {target && !selected && (
                    <option value={target} disabled>
                      分镜已删除
                    </option>
                  )}
                  {scene.shots.map((s, i) => (
                    <option key={s.id} value={s.id}>
                      {i + 1} · {s.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === "storyboard" && (
              <B
                className="soft"
                disabled={locked || !prompt.trim()}
                onClick={paragraphs}
              >
                本地按段拆分
              </B>
            )}
          </div>
        </div>
        {!ready && !waiting && (
          <div className="dc-tip">
            <Layers3 size={17} />
            <span>
              {data.accounts.length
                ? "请在网页账号池打开登录，完成扫码或手机号验证。"
                : "请先在网页账号池添加豆包账号并登录。"}
              无需填写密钥。
            </span>
          </div>
        )}
        {problem && (
          <p className="db-alert" role="alert">
            {problem}
          </p>
        )}
        {(job || local) && (
          <div className="dc-result" ref={output}>
            <div className="dc-line">
              <strong>
                {local ? "本地拆分" : job.label + " · " + states[job.status]}
              </strong>
              {job && (
                <B onClick={showJobs} size={14} icon={ArrowUpRight}>
                  查看任务记录
                </B>
              )}
            </div>
            {job && !answer && !job.asset && (
              <p>{job.detail || "任务已进入队列"}</p>
            )}
            {job?.asset && (
              <>
                <div className="dc-media">
                  <Media
                    a={{
                      ...job.asset,
                      url: "/api" + base + "/assets/" + job.asset.id,
                    }}
                    controls
                  />
                </div>
                <div className="dc-line">
                  <small>已存入项目素材库</small>
                  {!job.unbound && selected && (
                    <B
                      className="primary"
                      disabled={selected.asset === job.asset.id || occupied}
                      onClick={() => {
                        apply([job]);
                        close();
                      }}
                    >
                      {selected.asset === job.asset.id
                        ? "已应用"
                        : "应用到「" + selected.title + "」"}
                    </B>
                  )}
                </div>
              </>
            )}
            {rows ? (
              <>
                <div className="dc-results">
                  {rows.map((r, i) => (
                    <div key={i}>
                      <strong>
                        {String(i + 1).padStart(2, "0")}　{r.title}
                      </strong>{" "}
                      <small>
                        {r.kind} {r.duration ? r.duration + " 秒" : ""}
                      </small>
                      <p>{r.description}</p>
                      {r.dialogue && <p>「{r.dialogue}」</p>}
                    </div>
                  ))}
                </div>
                <B
                  className="primary"
                  icon={Plus}
                  size={16}
                  disabled={!canAppend}
                  onClick={() => {
                    append(rows);
                    draft?.onResult?.("已追加 " + rows.length + " 个分镜。");
                    close();
                  }}
                >
                  {canAppend
                    ? "追加 " + rows.length + " 镜"
                    : "本场超过 1000 镜，请切换场次"}
                </B>
              </>
            ) : (
              answer && (
                <>
                  {kind === "storyboard" && (
                    <p className="db-alert">
                      回复未包含完整分镜，原文已保留。可以复制后调整。
                    </p>
                  )}
                  <div className="dc-text">{answer.text}</div>
                  <div className="dc-line">
                    <B
                      icon={copied ? Check : Copy}
                      size={15}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(answer.text);
                          copy(true);
                        } catch {
                          toast("请选中回复后复制");
                        }
                      }}
                    >
                      {copied ? "已复制" : "复制回复"}
                    </B>
                    {kind === "polish" && answer.text.length <= 8000 && (
                      <B
                        className="soft"
                        onClick={() => {
                          write(answer.text);
                          mode("image");
                          reset();
                        }}
                      >
                        用于生成图片
                        <ArrowRight size={14} />
                      </B>
                    )}
                    {draft?.onResult && (
                      <B
                        className="primary"
                        onClick={() => {
                          draft.onResult(answer.text);
                          close();
                        }}
                      >
                        加入对话
                      </B>
                    )}
                  </div>
                </>
              )
            )}
          </div>
        )}
      </div>
      <div className="db-bottom">
        <small>
          {data.gatewayBusy
            ? "网关正在使用，结束后可提交"
            : occupied
              ? "镜头已删除或正被占用，请更换目标"
              : waiting
                ? "关闭面板后任务会继续，可在任务记录查看结果。"
                : "仅发送本次文字及创作指令，可能消耗豆包额度。"}
        </small>
        {waiting ? (
          <B className="soft" icon={Square} size={14} onClick={showJobs}>
            管理任务
          </B>
        ) : (
          <B
            className="primary"
            disabled={
              !data.creationEnabled ||
              !planned ||
              !prompt.trim() ||
              occupied ||
              data.gatewayBusy ||
              locked ||
              job?.status === "review"
            }
            onClick={send}
          >
            {pending ? "正在提交…" : job ? "再次创作" : "发送给豆包"}{" "}
            <ArrowUpRight size={16} />
          </B>
        )}
      </div>
    </div>
  );
}
