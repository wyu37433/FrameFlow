import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Crown,
  Plus,
  Trash2,
  AudioLines,
  Upload,
  UserRound,
  Clapperboard,
  Play,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { Button as B, api, uid } from "./shared";
import { sound } from "./sound/audio";
import ShotPlayer, { Audition } from "./ShotPlayer";
import { SpeakerPicker, Talk } from "./DoubaoSpeech";
import { motionPrompt } from "./VideoNode";

function Source({
  label,
  value,
  onChange,
  items,
  accept,
  upload,
  read,
  toast,
}) {
  const file = useRef();
  const [busy, set] = useState(false);
  return (
    <div className="wf-pair">
      <select
        aria-label={label}
        disabled={busy || read}
        value={value || ""}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">未选择</option>
        {items.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      {!read && (
        <>
          <B
            className="wf-soft"
            label={"上传" + label}
            disabled={busy}
            icon={Upload}
            size={15}
            onClick={() => file.current.click()}
          >
            {busy ? "上传中" : "上传"}
          </B>
          <input
            ref={file}
            hidden
            type="file"
            aria-label={"选择" + label + "文件"}
            accept={accept}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (
                !accept
                  .split(",")
                  .some((t) => f.type.startsWith(t.replace("*", "")))
              )
                return toast("文件类型不符合要求");
              set(true);
              try {
                const [a] = await upload([f]);
                if (
                  accept
                    .split(",")
                    .some((t) => a.mime.startsWith(t.replace("*", "")))
                )
                  onChange(a.id);
                else toast("素材格式不匹配");
              } catch {
              } finally {
                set(false);
              }
            }}
          />
        </>
      )}
    </div>
  );
}
function Voices({ voices, value, change, inherit }) {
  if (!voices?.length) return <small>此设备可上传录音或选择素材库配音</small>;
  return (
    <select
      aria-label="配音音色"
      value={value || ""}
      onChange={(e) => change(e.target.value)}
    >
      <option value="">{inherit || "系统默认音色"}</option>
      {voices.map((v) => (
        <option value={v.id} key={v.id}>
          {v.label || v.id.replace(/\s*\(.+\)/, "")} ·{" "}
          {{ zh_CN: "普通话", zh_HK: "粤语", zh_TW: "台湾国语", en_US: "英语" }[
            v.locale
          ] || v.locale}
        </option>
      ))}
    </select>
  );
}

function Cast({ ctx, which, choose }) {
  const { cast, lead, transform, find, read, me } = ctx;
  const r = cast.find((a) => a.id === which);
  const modify = (fn) =>
    transform((board) => board.map((a, i) => (i ? a : { ...a, ...fn(a) })));
  const patch = (fields) =>
    modify((a) => ({
      cast: (a.cast || []).map((c) =>
        c.id === r.id ? { ...c, ...fields } : c,
      ),
    }));
  function add() {
    if (cast.length >= 60) return ctx.toast("每个项目最多 60 个角色");
    const id = uid();
    modify((a) => ({
      cast: [
        ...cast,
        {
          id,
          name: "角色 " + (cast.length + 1),
          portrait: "",
          bio: "",
          voice: "",
        },
      ],
      lead: a.lead || id,
    }));
    choose("role", id);
    sound("add");
  }
  function drop() {
    if (!confirm("删除「" + r.name + "」？已上传的人设图仍会保留。")) return;
    const rest = cast.filter((c) => c !== r);
    transform((board) =>
      board.map((a, i) => ({
        ...a,
        ...(!i ? { cast: rest, lead: r.id === lead ? undefined : lead } : {}),
        shots: a.shots.map((s) => ({
          ...s,
          ...(s.roleId === r.id ? { roleId: "" } : {}),
          stage: s.stage && {
            ...s.stage,
            lines: s.stage.lines.map((c) =>
              c.role === r.id
                ? {
                    ...c,
                    role: "",
                    audio: "",
                    source: "role",
                    recordedWith: undefined,
                  }
                : c,
            ),
          },
        })),
      })),
    );
    choose("role", rest[0]?.id);
    sound("remove");
  }
  return (
    <>
      <div className="wf-rolelist">
        {cast.map((c) => (
          <B
            key={c.id}
            className={r?.id === c.id ? "is-now" : ""}
            onClick={() => choose("role", c.id)}
          >
            {find(c.portrait) ? (
              <img src={find(c.portrait).url} />
            ) : (
              <UserRound size={14} />
            )}{" "}
            {c.name}
            {lead === c.id && <Crown size={14} />}
          </B>
        ))}
        {!read && (
          <B icon={Plus} size={14} onClick={add}>
            新建角色
          </B>
        )}
      </div>
      {!read && (
        <B
          className="wf-soft"
          icon={Sparkles}
          size={14}
          onClick={() => ctx.presets("people")}
        >
          从预设创建
        </B>
      )}
      {!r ? (
        <p>在这里建立项目角色，上传人设图并指定主角。各场次共用这份角色表。</p>
      ) : (
        <>
          <div className="wf-portrait">
            {find(r.portrait) ? (
              <img src={find(r.portrait).url} alt={r.name + "人设图"} />
            ) : (
              <div>
                <UserRound size={38} />
                <br />
                选择或上传人设图
              </div>
            )}
            {lead === r.id && (
              <span>
                <Crown size={14} /> 主角
              </span>
            )}
          </div>
          <Source
            {...ctx}
            label="人设图"
            items={ctx.all.filter((a) => a.mime.startsWith("image/"))}
            value={r.portrait}
            onChange={(portrait) => patch({ portrait })}
            accept="image/*"
          />
          <fieldset disabled={read}>
            <Field
              label="角色名称"
              value={r.name}
              max={50}
              save={(name) => patch({ name })}
            />
            <Field
              label="角色设定"
              multi
              value={r.bio}
              max={800}
              save={(bio) => patch({ bio })}
              placeholder="外貌、服饰、性格、身份与人物关系…"
            />
            <B
              className="wf-soft"
              icon={AudioLines}
              size={14}
              onClick={() => ctx.presets("voices", r.id)}
            >
              声音预设
            </B>
            {me.local && (
              <SpeakerPicker
                ctx={ctx}
                value={r.speaker}
                change={(speaker) => patch({ speaker })}
              />
            )}
            {!r.speaker && (
              <label>
                本机默认音色
                <Voices
                  voices={me.voices}
                  value={r.voice}
                  change={(voice) => patch({ voice })}
                />
              </label>
            )}
            <div className="wf-pair">
              <B
                className="wf-primary"
                icon={Crown}
                size={15}
                disabled={lead === r.id}
                onClick={() => modify(() => ({ lead: r.id }))}
              >
                {lead === r.id ? "当前主角" : "设为主角"}
              </B>
              <B label="删除角色" size={16} icon={Trash2} onClick={drop} />
            </div>
          </fieldset>
          <small>
            未单独指定人物的镜头自动跟随主角。豆包分配镜头时会带入角色设定，人设图需另行勾选上传。
          </small>
        </>
      )}
    </>
  );
}
function Field({ label, multi, value, save, max, placeholder }) {
  const [text, set] = useState(value);
  useEffect(() => set(value), [value]);
  const Input = multi ? "textarea" : "input";
  return (
    <label>
      {label}
      <Input
        aria-label={label}
        value={text}
        rows={3}
        placeholder={placeholder}
        maxLength={max}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (!multi && e.key === "Enter" && !e.nativeEvent.isComposing)
            e.target.blur();
        }}
        onBlur={() => {
          const next = text.trim();
          if (!multi && !next) set(value);
          else if (next !== value) save(next);
        }}
      />
    </label>
  );
}
function Voice({ ctx, s, choose }) {
  const { actor, me, change, read, base, A, toast, all, find } = ctx;
  const [busy, set] = useState(false),
    [duration, measure] = useState(0);
  const role = actor(s),
    dub = s.dub || {};
  const patch = (fields) =>
    change(s.id, (now) => ({ dub: { ...now.dub, ...fields } }));
  const useAudio = (audio) => {
    measure(0);
    change(s.id, (now) => ({ audio, dub: now.dub || {} }));
  };
  const speaker = role ? role.speaker : dub.speaker;
  const voice = dub.voice || role?.voice || me.voices?.[0]?.id;
  const model = me.voices?.find((v) => v.id === voice);
  const rate = dub.rate || model?.rate || 180;
  const source = find(s.audio);
  async function synthesize() {
    set(true);
    try {
      const asset = await api(base + "/voice", {
        text: s.dialogue,
        voice,
        rate,
      });
      A((old) => [asset, ...old]);
      change(s.id, (now) =>
        now.dialogue === s.dialogue && now.audio === s.audio
          ? { audio: asset.id, dub: now.dub || {} }
          : {},
      );
      toast("配音已保存至素材库");
      sound("ready");
    } catch (e) {
      toast(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <>
      <div className="wf-relation">
        <AudioLines size={16} />
        {role?.name || "旁白"}
        <ChevronRight size={14} />
        {s.title}
      </div>
      <fieldset disabled={read || busy}>
        <label>
          配音台词
          <textarea
            aria-label="配音台词"
            value={s.dialogue}
            rows={4}
            maxLength={2000}
            placeholder="输入此镜台词或旁白…"
            onChange={(e) => change(s.id, { dialogue: e.target.value })}
          />
        </label>
        {me.local && (
          <Talk ctx={ctx} s={s} role={role} choose={choose} patch={patch} />
        )}
        {!speaker && (
          <>
            <label>
              本机音色
              <Voices
                voices={me.voices}
                value={dub.voice}
                inherit={
                  "跟随角色 · " +
                  (me.voices?.find((v) => v.id === role?.voice)?.label ||
                    role?.voice ||
                    me.voices?.[0]?.id ||
                    "默认")
                }
                change={(voice) => patch({ voice })}
              />
            </label>
            {me.voices?.length > 0 && (
              <>
                <label>
                  语速 · {rate}
                  <input
                    type="range"
                    aria-label="语速"
                    min={90}
                    max={300}
                    step={1}
                    value={rate}
                    onChange={(e) => patch({ rate: +e.target.value })}
                  />
                </label>
                <B
                  className="wf-primary"
                  icon={AudioLines}
                  size={16}
                  disabled={
                    busy ||
                    !model ||
                    !s.dialogue.trim() ||
                    s.dialogue.trim().length > 1000
                  }
                  onClick={synthesize}
                >
                  {busy ? "正在合成…" : "生成配音"}
                </B>
                <small>
                  {!model
                    ? "本机缺少此音色，请更换音色或上传录音"
                    : s.dialogue.trim().length > 1000
                      ? "请将台词缩短至 1000 字以内"
                      : "使用 Mac 本机音色，生成后自动绑定到本镜。"}
                </small>
              </>
            )}
          </>
        )}
      </fieldset>
      <h4>配音文件</h4>
      <Source
        {...ctx}
        label="配音"
        value={s.audio}
        onChange={useAudio}
        items={all.filter((a) => a.mime.startsWith("audio/"))}
        accept="audio/*"
      />
      {source && (
        <>
          <Audition
            disabled={!!ctx.activeModal}
            controls
            key={source.id}
            src={source.url}
            onLoadedMetadata={(e) => measure(e.target.duration)}
          />
          {duration > s.duration &&
            Number.isFinite(duration) &&
            duration <= 600 && (
              <B
                className="wf-soft"
                disabled={read}
                onClick={() => change(s.id, { duration: Math.ceil(duration) })}
              >
                将镜头延长至 {Math.ceil(duration)} 秒
              </B>
            )}
          <fieldset disabled={read}>
            {[
              ["gain", "配音音量", 1],
              ["original", "视频原声", 0],
            ].map(([key, label, value]) => (
              <label key={key}>
                {label} · {Math.round((dub[key] ?? value) * 100)}%
                <input
                  type="range"
                  aria-label={label}
                  min={0}
                  max={1}
                  step={0.05}
                  value={dub[key] ?? value}
                  onChange={(e) => patch({ [key]: +e.target.value })}
                />
              </label>
            ))}
          </fieldset>
        </>
      )}
      <B className="wf-soft" onClick={() => choose("shot", s.id)}>
        返回视频配置
      </B>
      {!read && (
        <B
          className="wf-danger"
          onClick={() => {
            change(s.id, { dub: undefined, audio: "" });
            choose("shot", s.id);
          }}
        >
          移除配音节点
        </B>
      )}
    </>
  );
}
export default function Inspector({
  ctx,
  panel,
  choose,
  addVoice,
  play,
  clip,
  adopt,
  addShot,
}) {
  const { scene, cast, lead, actor, change, read, find, open, me } = ctx;
  const s = scene.shots.find((a) => a.id === panel.id);
  const title = {
    role: "角色设定",
    shot: "视频配置",
    voice: "台词配音",
    sequence: "播放顺序",
  }[panel.type];
  return (
    <div className="wf-inspect">
      <div className="wf-heading">
        <strong>{title}</strong>
        <B icon={X} label="关闭配置" size={16} onClick={() => choose()} />
      </div>
      <div className="wf-form" key={panel.type + panel.id}>
        {panel.type === "role" ? (
          <Cast ctx={ctx} which={panel.id} choose={choose} />
        ) : panel.type === "sequence" ? (
          <>
            <small>
              沿主线按序播放。拖动视频节点的输出端到另一镜输入端，将目标镜头接在当前镜头后。
            </small>
            {scene.shots.map((item, i) => (
              <B
                key={item.id}
                className="wf-order"
                icon={Clapperboard}
                size={14}
                onClick={() => choose("shot", item.id)}
              >
                {i + 1}　{item.title}
                <span>{item.duration}s</span>
              </B>
            ))}
            {!read && (
              <B className="wf-soft" onClick={() => addShot()}>
                添加视频
              </B>
            )}
          </>
        ) : s && panel.type === "voice" ? (
          <Voice ctx={ctx} s={s} choose={choose} />
        ) : (
          s && (
            <>
              <div className="wf-relation">
                第 {scene.shots.indexOf(s) + 1} 镜 · {s.kind} · {s.duration} 秒
              </div>
              <fieldset disabled={read}>
                <Field
                  label="镜头名称"
                  max={80}
                  value={s.title}
                  save={(title) => change(s.id, { title })}
                />
                <Field
                  label="画面与运镜"
                  multi
                  max={4000}
                  value={s.description}
                  save={(description) => change(s.id, { description })}
                />
                <label>
                  出镜角色
                  <select
                    value={s.roleId ?? "default"}
                    onChange={(e) =>
                      change(s.id, {
                        roleId:
                          e.target.value === "default"
                            ? undefined
                            : e.target.value,
                      })
                    }
                  >
                    <option value="default">
                      跟随主角 ·{" "}
                      {cast.find((a) => a.id === lead)?.name || "未设定"}
                    </option>
                    <option value="">无角色 / 旁白</option>
                    {cast.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              </fieldset>
              <B
                className="wf-soft"
                icon={UserRound}
                size={15}
                onClick={() =>
                  choose("role", actor(s)?.id || lead || cast[0]?.id)
                }
              >
                角色设定
              </B>
              {me.local && !read && (
                <B
                  className="wf-soft"
                  icon={Sparkles}
                  size={15}
                  onClick={() => ctx.stage(s)}
                >
                  角色表演{s.stage ? " · " + s.stage.lines.length + " 段" : ""}
                </B>
              )}
              <h4>画面来源</h4>
              {!read && (
                <B
                  className="wf-soft"
                  icon={Sparkles}
                  size={14}
                  onClick={() => ctx.presets("places", s.id)}
                >
                  选择背景预设
                </B>
              )}
              <Source
                {...ctx}
                label="镜头画面"
                value={s.asset}
                onChange={(asset) => change(s.id, { asset })}
                items={ctx.all.filter((a) => !a.mime.startsWith("audio"))}
                accept="video/*,image/*"
              />
              {clip?.asset && clip.asset !== s.asset && !read && (
                <>
                  <h4>最新豆包结果</h4>
                  <ShotPlayer
                    shot={s}
                    paused={!!ctx.activeModal}
                    asset={{
                      id: clip.asset,
                      mime: clip.mime,
                      url: "/api" + ctx.base + "/assets/" + clip.asset,
                    }}
                    audio={find(s.audio)}
                  />
                  <B className="wf-soft" onClick={() => adopt(s, clip)}>
                    应用豆包视频
                  </B>
                </>
              )}
              {me.local && !read && (
                <B
                  icon={Sparkles}
                  size={15}
                  className="wf-primary"
                  onClick={() =>
                    open("doubao", {
                      kind: "video",
                      ids: [s.id],
                      prompt: s.videoNode?.prompt || motionPrompt(s),
                      ratio: s.videoNode?.ratio,
                    })
                  }
                >
                  豆包生成视频
                </B>
              )}
              <h4>声音与时长</h4>
              <B
                className="wf-soft"
                icon={AudioLines}
                size={15}
                onClick={() => addVoice(s)}
              >
                {find(s.audio)?.name || "配置配音"}
              </B>
              <label>
                镜头时长（秒）
                <input
                  type="number"
                  disabled={read}
                  min="1"
                  max="600"
                  step="0.1"
                  defaultValue={s.duration}
                  key={s.duration}
                  onBlur={(e) => {
                    const n = Math.min(
                      600,
                      Math.max(1, +e.target.value || s.duration),
                    );
                    e.target.value = n;
                    if (n !== s.duration) change(s.id, { duration: n });
                  }}
                />
              </label>
              <B
                icon={Play}
                size={15}
                className="wf-soft"
                onClick={() => play(s.id)}
              >
                单镜试运行
              </B>
              {!read && (
                <B
                  className="wf-danger"
                  onClick={() => {
                    if (confirm("删除这个视频分镜？素材仍会保留。")) {
                      ctx.replace(scene.shots.filter((a) => a.id !== s.id));
                      choose();
                    }
                  }}
                >
                  删除分镜
                </B>
              )}
            </>
          )
        )}
      </div>
    </div>
  );
}
