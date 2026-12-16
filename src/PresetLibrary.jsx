import React, { useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Check,
  Users,
  AudioLines,
  Image as Landscape,
  Play,
  Pause,
  Plus,
  Clapperboard,
  LibraryBig,
} from "lucide-react";
import { people, places, ages } from "../server/presets.js";
import { samples } from "./samples";
import { uid, blank, Button as B } from "./shared";
import { Audition } from "./ShotPlayer";
import { sound } from "./sound/audio";
import "./presets.css";

const tabs = [
  ["people", "数字人", Users],
  ["voices", "声音", AudioLines],
  ["places", "背景", Landscape],
];
const jpg = (p) => "/presets/" + p.id + ".jpg";
const wav = (p, online) =>
  "/presets/" + p.id + (online ? "-doubao" : "") + ".wav";
const locations = [...new Set(places.map((p) => p.group))];

async function asset(ctx, src, name) {
  const r = await fetch(src);
  if (!r.ok) throw Error("预设文件暂时不可用");
  const blob = await r.blob();
  const file = new File([blob], name, { type: blob.type });
  const candidate = ctx.all.find(
    (a) => a.name === name && a.size === file.size,
  );
  if (candidate) {
    const old = await fetch(candidate.url);
    if (old.ok) {
      const a = new Uint8Array(await old.arrayBuffer()),
        b = new Uint8Array(await file.arrayBuffer());
      if (a.length === b.length && a.every((x, i) => x === b[i]))
        return candidate.id;
    }
  }
  return (await ctx.upload([file], undefined, undefined, { quiet: true }))[0]
    .id;
}
export default function PresetLibrary({ ctx, start, close, done }) {
  const { scene, cast, lead, speech, me } = ctx;
  const dialog = useRef(),
    grid = useRef(),
    audio = useRef();
  const [tab, switchTo] = useState(start.type),
    [group, filter] = useState("全部");
  const [pid, select] = useState("linxi"),
    [bg, place] = useState("cafe");
  const [role, setRole] = useState(
    start.type === "voices" ? start.target : lead || cast[0]?.id || "",
  );
  const [target, setTarget] = useState(
    start.type === "places" ? start.target : "",
  );
  const [provider, setProvider] = useState("local"),
    [playing, play] = useState("");
  const [busy, setBusy] = useState(false),
    [error, note] = useState("");
  const landscape = tab === "places",
    voice = tab === "voices";
  const items = (landscape ? places : people).filter(
    (i) => group === "全部" || i.group === group,
  );
  const person = people.find((p) => p.id === pid);
  const backdrop = places.find((p) => p.id === bg);
  const selected = landscape ? backdrop : person;
  const remote = provider === "doubao";
  const { key, clip } = samples[pid];
  const line = (remote && samples[pid].line) || person.line;
  const ready = speech.voices.has(key);
  const local = me.voices?.some((v) => v.id === person.voice);
  const speaker = remote ? { name: person.speaker, key } : undefined;
  const canPreview = !remote || clip;
  useEffect(() => {
    grid.current.querySelector(".picked")?.scrollIntoView({ block: "nearest" });
  }, [tab, group]);
  useEffect(() => {
    const d = dialog.current;
    d.showModal();
    return () => d.close();
  }, []);
  function stop() {
    audio.current?.pause();
    play("");
  }
  function pick(i) {
    stop();
    note("");
    if (i.description) place(i.id);
    else {
      select(i.id);
      place(i.place);
    }
  }
  function change(t, category = "全部") {
    stop();
    note("");
    switchTo(t);
    filter(category);
    if (category !== "全部" && selected.group !== category)
      pick(
        (t === "places" ? places : people).find((i) => i.group === category),
      );
    grid.current.scrollTop = 0;
  }
  function preview(i) {
    if (playing === i.id) {
      stop();
      return;
    }
    pick(i);
    const a = audio.current;
    a.src = wav(i, remote);
    play(i.id);
    a.play().catch((e) => {
      if (e.name !== "AbortError") {
        play("");
        note("暂时无法播放此试听");
      }
    });
  }
  async function apply(example = false) {
    if (ctx.read || busy) return;
    stop();
    note("");
    setBusy(true);
    try {
      if (voice) {
        if (!cast.some((c) => c.id === role)) throw Error("请先添加角色");
        ctx.transform((board) =>
          board.map((s, i) =>
            i
              ? s
              : {
                  ...s,
                  cast: s.cast.map((c) =>
                    c.id === role ? { ...c, voice: person.voice, speaker } : c,
                  ),
                },
          ),
        );
        ctx.toast("已更新角色音色，已有录音及单镜设置保留");
        done("role", role);
      } else {
        if (!landscape && cast.length >= 60)
          throw Error("每个项目最多 60 个角色");
        if ((example || (landscape && !target)) && scene.shots.length >= 1000)
          throw Error("当前场次镜头已满");
        const character = landscape
          ? null
          : {
              id: uid(),
              name: person.name,
              bio: person.age + " 岁，" + person.gender + "。" + person.bio,
              portrait: await asset(
                ctx,
                jpg(person),
                "预设人设 · " + person.name + ".jpg",
              ),
              voice: person.voice,
              speaker,
            };
        let shot;
        if (landscape || example) {
          const id = await asset(
            ctx,
            jpg(backdrop),
            "预设背景 · " + backdrop.name + ".jpg",
          );
          shot = blank(scene.shots.length, {
            title: backdrop.name,
            description: backdrop.description,
            asset: id,
          });
          if (example) {
            const audio = canPreview
              ? await asset(
                  ctx,
                  wav(person, remote),
                  "预设试听 · " +
                    person.name +
                    (remote ? " · 豆包" : " · 本机") +
                    ".wav",
                )
              : "";
            Object.assign(shot, {
              roleId: character.id,
              title: person.name + " · " + backdrop.name,
              dialogue: line,
              audio,
              duration: 5,
              dub:
                speaker && audio
                  ? {
                      record: {
                        asset: audio,
                        key,
                        roleId: character.id,
                        text: line,
                      },
                    }
                  : {},
            });
          }
        }
        const overwrite = landscape && target;
        ctx.transform((board) =>
          board.map((s, i) => {
            let next = s;
            if (character && !i)
              next = {
                ...s,
                cast: [...(s.cast || []), character],
                lead: s.lead || character.id,
              };
            if (shot && s.id === scene.id)
              next = overwrite
                ? {
                    ...next,
                    shots: s.shots.map((item) =>
                      item.id === target
                        ? { ...item, asset: shot.asset }
                        : item,
                    ),
                  }
                : { ...next, end: undefined, shots: [...s.shots, shot] };
            return next;
          }),
        );
        done(shot ? "shot" : "role", overwrite || shot?.id || character.id);
      }
      sound("add");
    } catch (e) {
      note(e.message);
      setBusy(false);
    }
  }
  return createPortal(
    <dialog
      className="presets"
      aria-label="预设库"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="pl-head">
        <b>
          <LibraryBig size={19} />
          预设库
        </b>
        <div className="pl-tabs">
          {tabs.map(([id, name, icon]) => (
            <B
              key={id}
              icon={icon}
              size={16}
              aria-pressed={tab === id}
              onClick={() => change(id)}
            >
              {name}
            </B>
          ))}
        </div>
        <B icon={X} label="关闭预设库" disabled={busy} onClick={close} />
      </div>
      <div className="pl-main" aria-busy={busy} inert={busy ? true : undefined}>
        <div className="pl-left">
          <div className="pl-filter">
            {["全部", ...(landscape ? locations : ages)].map((g) => (
              <B
                key={g}
                aria-pressed={group === g}
                onClick={() => change(tab, g)}
              >
                {g}
              </B>
            ))}
          </div>
          <div className={"pl-grid " + tab} ref={grid}>
            {items.map((i) => (
              <div
                key={i.id}
                className={"pl-tile" + (selected === i ? " picked" : "")}
              >
                <B
                  className="pl-pick"
                  label={"选择" + i.name}
                  aria-pressed={selected === i}
                  onClick={() => pick(i)}
                >
                  <img alt="" src={jpg(i)} />
                  <span>
                    <strong>{i.name}</strong>
                    {!landscape && !voice && <em>{i.age} 岁</em>}
                    <small>
                      {landscape
                        ? i.group
                        : voice && remote
                          ? i.speaker
                          : i.tone}
                    </small>
                  </span>
                  {selected === i && (
                    <i>
                      <Check size={14} />
                    </i>
                  )}
                </B>
                {!landscape && (!remote || samples[i.id].clip) && (
                  <B
                    className="pl-play"
                    icon={playing === i.id ? Pause : Play}
                    size={13}
                    label={(playing === i.id ? "暂停" : "试听") + i.name}
                    onClick={() => preview(i)}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="pl-info">
          <div className="pl-detail">
            <div className={"pl-hero" + (landscape ? " scene" : "")}>
              <img alt={backdrop.name} src={jpg(backdrop)} />
              {!landscape && <img alt={person.name} src={jpg(person)} />}
            </div>
            <h2>
              {selected.name}
              <small>
                {selected.group}
                {!landscape && " · " + person.age + " 岁 · " + person.gender}
              </small>
            </h2>
            <p>
              {landscape
                ? backdrop.description
                : voice
                  ? person.tone + "，建议用于" + person.group + "角色。"
                  : person.bio}
            </p>
            {!landscape && (
              <>
                {me.local && (
                  <div className="pl-source">
                    {[
                      ["local", "本机"],
                      ["doubao", "豆包"],
                    ].map(([id, title]) => (
                      <B
                        key={id}
                        aria-pressed={provider === id}
                        onClick={() => {
                          stop();
                          setProvider(id);
                          note("");
                        }}
                      >
                        {title}
                      </B>
                    ))}
                  </div>
                )}
                <div className="pl-track">
                  <b>{remote ? person.speaker : person.tone}</b>
                  <small>
                    {remote
                      ? ready
                        ? "已同步"
                        : "待同步"
                      : local
                        ? person.rate + " 字 / 分"
                        : "仅试听"}
                  </small>
                </div>
                {canPreview ? (
                  <B
                    className="pl-line"
                    label={playing === pid ? "暂停台词" : "试听台词"}
                    icon={playing === pid ? Pause : Play}
                    size={14}
                    onClick={() => preview(person)}
                  >
                    {line}
                  </B>
                ) : (
                  <p>此豆包音色暂无录音。新分镜仅带台词，配音需另行生成。</p>
                )}
                {remote && (
                  <small>
                    按音色风格推荐，年龄仅供参考。
                    {!ready && "生成前请在账号池同步同版本音色。"}
                  </small>
                )}
              </>
            )}
          </div>
          <div className="pl-actions">
            {landscape ? (
              <label>
                应用到
                <select
                  aria-label="应用到分镜"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  <option value="">新建分镜</option>
                  {scene.shots.map((s, i) => (
                    <option value={s.id} key={s.id}>
                      {i + 1} · {s.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : voice ? (
              cast.length ? (
                <>
                  <label>
                    应用到角色
                    <select
                      aria-label="应用到角色"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                    >
                      {cast.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>后续配音跟随角色，已有录音和单镜设置保留。</small>
                </>
              ) : (
                <small>还没有角色，先从数字人中选择一位。</small>
              )
            ) : (
              <label>
                示例背景
                <select
                  aria-label="示例背景"
                  value={bg}
                  onChange={(e) => place(e.target.value)}
                >
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {error && <div role="alert">{error}</div>}
            {!landscape && !voice && (
              <B
                className="pl-add"
                icon={Plus}
                size={16}
                onClick={() => apply()}
              >
                只加入角色
              </B>
            )}
            <B
              className="pl-primary"
              icon={landscape || !voice ? Clapperboard : AudioLines}
              size={16}
              disabled={busy}
              onClick={() =>
                voice && !cast.length
                  ? change("people")
                  : apply(!landscape && !voice)
              }
            >
              {busy
                ? "正在添加…"
                : landscape
                  ? target
                    ? "替换镜头画面"
                    : "用背景新建分镜"
                  : voice
                    ? cast.length
                      ? "设为角色音色"
                      : "去选数字人"
                    : "加入角色并新建示例分镜"}
            </B>
          </div>
        </div>
      </div>
      <Audition
        hidden
        player={audio}
        onEnded={() => play("")}
        onPause={(e) => {
          if (e.currentTarget.paused) play("");
        }}
      />
    </dialog>,
    document.body,
  );
}
