import { useMarquee, PickMark, PickBar } from "./Marquee";
import { sound } from "./sound/audio";
import React, { useState, useRef, useEffect } from "react";
import { Button as B, Media, Modal, blank, api } from "./shared";
import DoubaoGateway from "./DoubaoGateway";
import {
  X,
  Copy,
  Trash2,
  Upload,
  Plus,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Sparkles,
  Check,
  Music2,
} from "lucide-react";
function Options({ list }) {
  return list.map((a) => (
    <option key={a.id} value={a.id}>
      {a.name}
    </option>
  ));
}
export function Editor({
  me,
  value,
  scene,
  all,
  upload,
  read,
  find,
  submit,
  close,
  onDelete,
  onAI,
}) {
  const [s, set] = useState(value),
    [busy, wait] = useState(false),
    [error, err] = useState("");
  const index = scene.shots.findIndex((o) => o.id === s.id),
    isNew = index < 0;
  const field = (k) => ({
    value: s[k],
    onChange: (e) => set({ ...s, [k]: e.target.value }),
  });
  const file = useRef();
  return (
    <Modal
      title={isNew ? "添加分镜" : read ? "查看分镜" : "编辑分镜"}
      close={close}
      wide
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (s.title.trim() && !read)
            submit(
              { ...s, title: s.title.trim(), duration: Number(s.duration) },
              Number(e.target.elements.order.value) - 1,
            );
        }}
      >
        <fieldset disabled={read || busy}>
          <div className="columns">
            <div>
              <div className="media">
                <Media a={find(s.asset)} controls />
              </div>
              <label>
                画面素材
                <select {...field("asset")}>
                  <option value="">无画面</option>
                  <Options
                    list={all.filter((a) => !a.mime.startsWith("audio"))}
                  />
                </select>
              </label>
              <label>
                声音素材
                <select {...field("audio")}>
                  <option value="">无配音</option>
                  <Options
                    list={all.filter((a) => a.mime.startsWith("audio"))}
                  />
                </select>
              </label>
              {s.audio && <Media a={find(s.audio)} controls />}
              <input
                hidden
                type="file"
                ref={file}
                accept="image/*,video/*,audio/*"
                onChange={async (e) => {
                  if (!e.target.files.length) return;
                  wait(true);
                  try {
                    const [a] = await upload(e.target.files);
                    set({
                      ...s,
                      [a.mime.startsWith("audio") ? "audio" : "asset"]: a.id,
                    });
                    err("");
                  } catch (e) {
                    err(e.message);
                  } finally {
                    wait(false);
                  }
                }}
              />
              {!read && (
                <div className="row">
                  <B
                    className="soft"
                    icon={Upload}
                    size={16}
                    onClick={() => file.current.click()}
                  >
                    {busy ? "上传中" : "上传并应用"}
                  </B>
                  {!isNew && (
                    <B
                      icon={Sparkles}
                      size={16}
                      onClick={() => {
                        if (JSON.stringify(s) !== JSON.stringify(value))
                          return err("请先保存修改再打开 AI 画面");
                        onAI(s);
                      }}
                    >
                      {me.local ? "豆包画面" : "AI 画面"}
                    </B>
                  )}
                </div>
              )}
            </div>
            <div>
              <label>
                镜头名称
                <input required maxLength={80} {...field("title")} />
              </label>
              <div className="row fields">
                <label>
                  景别
                  <select {...field("kind")}>
                    {[
                      ...new Set([
                        "远景",
                        "全景",
                        "中景",
                        "近景",
                        "特写",
                        "大特写",
                        s.kind,
                      ]),
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  时长（秒）
                  <input
                    type="number"
                    min="1"
                    max="600"
                    step="0.1"
                    required
                    {...field("duration")}
                  />
                </label>
                <label>
                  播放序号
                  <input
                    name="order"
                    type="number"
                    min="1"
                    max={scene.shots.length + Number(isNew)}
                    defaultValue={isNew ? scene.shots.length + 1 : index + 1}
                    required
                  />
                </label>
              </div>
              <label>
                画面与运镜
                <textarea
                  rows="4"
                  maxLength={4000}
                  {...field("description")}
                  placeholder="描述人物、动作、构图与镜头运动…"
                />
              </label>
              <label>
                台词 / 旁白
                <textarea rows="2" maxLength={2000} {...field("dialogue")} />
              </label>
            </div>
          </div>
        </fieldset>
        {error && <p className="error">{error}</p>}
        {!read && (
          <div className="row foot">
            {!isNew && (
              <>
                <B
                  icon={Trash2}
                  size={17}
                  className="error"
                  onClick={() => confirm("删除这个分镜？") && onDelete()}
                >
                  删除
                </B>
                <B
                  icon={Copy}
                  size={16}
                  onClick={() => {
                    submit(
                      {
                        ...s,
                        id: crypto.randomUUID(),
                        x: s.x + 42,
                        y: s.y + 42,
                        duration: Number(s.duration),
                      },
                      index + 1,
                    );
                  }}
                  disabled={
                    !s.title.trim() || s.duration < 1 || s.duration > 600
                  }
                >
                  复制
                </B>
              </>
            )}
            <div className="spacer" />
            <B onClick={close}>取消</B>
            <button className="primary" disabled={busy || !s.title.trim()}>
              {isNew ? "添加" : "保存"}
            </button>
          </div>
        )}
      </form>
    </Modal>
  );
}
export function Assets({
  all,
  read,
  close,
  apply,
  chosen,
  upload,
  A,
  base,
  sync,
  onRemove,
  batch,
}) {
  const [filter, F] = useState(""),
    [search, Q] = useState(""),
    [error, err] = useState(""),
    [busy, W] = useState(false),
    [preview, P] = useState(null);
  const file = useRef();
  async function run(fn) {
    err("");
    W(true);
    try {
      await fn();
    } catch (e) {
      err(e.message);
    } finally {
      W(false);
    }
  }
  const items = all.filter(
    (a) =>
      a.mime.startsWith(filter) &&
      a.name.toLowerCase().includes(search.toLowerCase()),
  );
  const pick = useMarquee(
    items.map((a) => a.id),
    JSON.stringify([filter, search]),
  );
  return (
    <aside
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!read && e.dataTransfer.files.length)
          run(() => upload(e.dataTransfer.files));
      }}
    >
      <div className="heading row">
        <h2>素材库</h2>
        <B icon={X} label="关闭" onClick={close} />
      </div>
      <div className="row">
        <input
          value={search}
          onChange={(e) => Q(e.target.value)}
          placeholder="搜索素材"
        />
        {!read && (
          <B
            className="primary"
            icon={Upload}
            size={16}
            disabled={busy}
            onClick={() => file.current.click()}
          >
            {busy ? "处理中" : "上传"}
          </B>
        )}
      </div>
      <input
        hidden
        ref={file}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        onChange={(e) => {
          const files = Array.from(e.target.files);
          e.target.value = "";
          run(() => upload(files));
        }}
      />
      <div className="filters row">
        {["", "image", "video", "audio"].map((v, i) => (
          <B
            className={filter === v ? "soft" : ""}
            key={v}
            onClick={() => F(v)}
          >
            {["全部", "图片", "视频", "音频"][i]}
          </B>
        ))}
      </div>
      <small>
        {read
          ? "点击画面预览"
          : chosen
            ? "点击 + 应用到「" + chosen.title + "」，或拖到画布"
            : "拖到画布或点击 + 新建分镜"}
      </small>
      {error && <p className="error">{error}</p>}
      <div className="library" {...pick.files}>
        {items.map((a) => (
          <div
            key={a.id}
            className="item"
            data-pick={a.id}
            data-marked={pick.picked.has(a.id) || undefined}
            draggable={!read}
            onDragStart={(e) => e.dataTransfer.setData("asset", a.id)}
          >
            <PickMark pick={pick} id={a.id} name={a.name} />
            <div className="media" onClick={() => P(a)}>
              <Media a={a} />
            </div>
            <strong title={a.name}>{a.name}</strong>
            {!read && (
              <div className="row">
                <B
                  icon={Plus}
                  size={16}
                  label={"应用" + a.name}
                  onClick={() => apply(a.id)}
                />
                {!a.id.startsWith("demo") && (
                  <>
                    <B
                      icon={Pencil}
                      size={14}
                      label="重命名素材"
                      onClick={() =>
                        run(async () => {
                          const name = prompt("素材名称", a.name)?.trim();
                          if (!name) return;
                          await api(
                            base + "/assets/" + a.id,
                            { name },
                            "PATCH",
                          );
                          A((old) =>
                            old.map((o) =>
                              o.id === a.id ? { ...o, name } : o,
                            ),
                          );
                        })
                      }
                    />
                    <B
                      icon={Trash2}
                      size={14}
                      label="删除素材"
                      onClick={() =>
                        run(async () => {
                          if (!confirm("永久删除此素材？") || !(await sync()))
                            return;
                          await api(base + "/assets/" + a.id, {}, "DELETE");
                          onRemove(a.id);
                          A((old) => old.filter((o) => o.id !== a.id));
                        })
                      }
                    />
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        {pick.rectangle}
      </div>
      <PickBar
        pick={pick}
        read={read}
        media={items.filter((a) => pick.picked.has(a.id))}
        batch={batch}
      />
      {!items.length && <p>未找到匹配素材</p>}
      {preview && (
        <Modal title={preview.name} close={() => P(null)} wide>
          <div className="media">
            <Media a={preview} controls />
          </div>
          <a href={preview.url} download={preview.name}>
            下载素材
          </a>
        </Modal>
      )}
    </aside>
  );
}
export function SharePanel({ owner, base, close }) {
  const [members, set] = useState([]),
    [role, R] = useState("viewer"),
    [url, U] = useState(""),
    [error, err] = useState(""),
    [copied, C] = useState(false);
  const refresh = () => api(base + "/members").then(set);
  function run(fn) {
    err("");
    fn().catch((e) => err(e.message));
  }
  useEffect(() => {
    if (owner) run(refresh);
  }, []);
  return (
    <Modal title="分享与权限" close={close}>
      {!owner ? (
        <p>请联系项目所有者邀请成员或更改权限。</p>
      ) : (
        <>
          <p>
            邀请链接 24 小时内可用一次。请仅发给指定成员。
            {["127.0.0.1", "localhost"].includes(location.hostname) &&
              "本机链接仅限这台电脑，跨设备请部署到团队服务器。"}
          </p>
          <div className="row">
            <select
              value={role}
              onChange={(e) => {
                R(e.target.value);
                U("");
              }}
            >
              <option value="viewer">仅查看</option>
              <option value="editor">可编辑</option>
            </select>
            <B
              className="primary"
              onClick={() =>
                run(async () => {
                  U(
                    location.origin +
                      "/#join=" +
                      (await api(base + "/invite", { permission: role })).token,
                  );
                  C(false);
                })
              }
            >
              生成邀请链接
            </B>
          </div>
          {url && (
            <div className="row foot">
              <input readOnly value={url} onFocus={(e) => e.target.select()} />
              <B
                icon={copied ? Check : Copy}
                onClick={() =>
                  run(async () => {
                    await navigator.clipboard.writeText(url);
                    C(true);
                  })
                }
              >
                {copied ? "已复制" : "复制"}
              </B>
            </div>
          )}
          <h3>项目成员</h3>
          {members.map((m) => (
            <div className="row member" key={m.id}>
              <strong>{m.name}</strong>
              {m.permission === "owner" ? (
                <small>所有者</small>
              ) : (
                <select
                  value={m.permission}
                  onChange={(e) => {
                    const permission = e.target.value;
                    if (permission !== "remove" || confirm("移除此成员？"))
                      run(async () => {
                        await api(
                          base + "/members/" + m.id,
                          { permission },
                          "PATCH",
                        );
                        await refresh();
                      });
                  }}
                >
                  <option value="editor">可编辑</option>
                  <option value="viewer">仅查看</option>
                  <option value="remove">移除成员</option>
                </select>
              )}
            </div>
          ))}
          <B
            className="soft"
            onClick={() =>
              run(async () => {
                await api(base + "/invite", {}, "DELETE");
                U("");
                err("未使用链接已撤销");
              })
            }
          >
            撤销所有未使用链接
          </B>
        </>
      )}
      {error && <p>{error}</p>}
    </Modal>
  );
}
export function AI({
  me,
  scene,
  base,
  image,
  close,
  chosen,
  append,
  attach,
  read,
  draft,
}) {
  const [model, set] = useState(
      draft?.model ||
        me.models.find((m) => m.type === (image ? "image" : "text")).id,
    ),
    [prompt, P] = useState(
      draft?.prompt ?? (image ? chosen?.description || "" : ""),
    ),
    [key, K] = useState(""),
    [busy, W] = useState(false),
    [result, R] = useState([]),
    [message, T] = useState("");
  const m = me.models.find((o) => o.id === model),
    drawing = m?.type === "image",
    gateway = me.local && model === "doubao2api";
  async function run(check) {
    W(true);
    T("");
    if (!check) R([]);
    try {
      const data = await api(base + "/generate", { model, prompt, key, check });
      if (check)
        T(
          data.available
            ? "认证通过，模型可用"
            : "认证通过，清单未列出此模型，请核查权限",
        );
      else if (data.asset) {
        draft?.onResult?.("已生成画面，保存至项目素材库。");
        attach(data.asset);
      } else {
        R(data.shots);
        if (data.shots?.length) sound("ready");
      }
    } catch (e) {
      T(e.message);
    } finally {
      W(false);
    }
  }
  return (
    <Modal
      title={me.local ? "其他模型与密钥" : "AI 创作"}
      close={() => {
        if (
          !busy ||
          (gateway && confirm("网关请求仍在执行，关闭将丢失回复。确定关闭？"))
        )
          close();
      }}
    >
      {read ? (
        <p>仅可编辑成员能生成内容。</p>
      ) : (
        <fieldset disabled={busy}>
          <label>
            模型
            <select
              value={model}
              onChange={(e) => {
                set(e.target.value);
                T("");
                K("");
                R([]);
              }}
            >
              {me.local && (
                <option value="doubao2api">豆包 · doubao2api</option>
              )}
              {me.models.map((o) => (
                <option value={o.id} key={o.id}>
                  {o.type === "image" ? "画面" : "分镜"} · {o.id}
                </option>
              ))}
            </select>
          </label>
          {gateway ? (
            <DoubaoGateway
              base={base}
              scene={scene}
              initial={prompt}
              onBusy={W}
              append={(rows) => {
                draft?.onResult?.(
                  "已通过豆包网关追加 " + rows.length + " 镜。",
                );
                append(rows.map((s, i) => blank(i, s)));
              }}
              onReply={
                draft?.onResult
                  ? (text) => {
                      draft.onResult(text);
                      close();
                    }
                  : null
              }
            />
          ) : (
            <>
              <label>
                {m.provider === "deepseek" ? "DeepSeek" : "硅基流动"} API Key
                <div className="row">
                  <input
                    type="password"
                    autoComplete="off"
                    value={key}
                    onChange={(e) => K(e.target.value)}
                    placeholder={
                      m.configured
                        ? "已检测到服务端配置，可输入替换"
                        : "仅用于此次操作，不保存"
                    }
                  />
                  <B className="soft" onClick={() => run(true)}>
                    测试连接
                  </B>
                </div>
              </label>
              <label>
                {drawing ? "画面描述" : "故事梗概或剧本"}
                <textarea
                  rows={5}
                  value={prompt}
                  onChange={(e) => {
                    P(e.target.value);
                    R([]);
                  }}
                  maxLength={8000}
                  placeholder={
                    drawing
                      ? "描述构图、人物、场景与光线…"
                      : "输入故事，AI 将给出景别、时长、画面和台词…"
                  }
                />
              </label>
              <p>
                生成会向所选平台发送以上文字，可能产生费用。
                {drawing
                  ? chosen
                    ? "将替换「" + chosen.title + "」的画面并存入素材库。"
                    : "图片将存入素材库。"
                  : "本地按段拆分无需联网，每行一镜，最多 30 镜。"}
              </p>
              <div className="row">
                {!drawing && (
                  <B
                    className="soft"
                    disabled={!prompt.trim()}
                    onClick={() => {
                      T("本地拆分结果");
                      R(
                        prompt
                          .split(/\n+/)
                          .map((v) => v.trim())
                          .filter(Boolean)
                          .slice(0, 30)
                          .map((s) => ({
                            title: s.slice(0, 10),
                            description: s.slice(0, 4000),
                          })),
                      );
                    }}
                  >
                    本地按段拆分
                  </B>
                )}
                <B
                  icon={Sparkles}
                  size={16}
                  className="primary"
                  disabled={!prompt.trim()}
                  onClick={() => run(false)}
                >
                  {busy ? "正在请求…" : drawing ? "生成画面" : "生成分镜"}
                </B>
              </div>
              {message && <p role="status">{message}</p>}
              {!!result.length && (
                <>
                  <ol>
                    {result.map((s, i) => (
                      <li key={i}>
                        <b>{s.title}</b> {s.description}
                      </li>
                    ))}
                  </ol>
                  <B
                    className="primary"
                    onClick={() => {
                      draft?.onResult?.(
                        "已追加 " + result.length + " 个分镜。",
                      );
                      append(result.map((s, i) => blank(i, s)));
                    }}
                  >
                    追加 {result.length} 镜并自动布局
                  </B>
                </>
              )}
            </>
          )}
        </fieldset>
      )}
    </Modal>
  );
}
export function Preview({ scene, find, close }) {
  const [index, I] = useState(0),
    [paused, pause] = useState(false),
    [time, T] = useState(0);
  const s = scene.shots[index],
    ref = useRef(),
    elapsed = useRef(0);
  function go(i) {
    elapsed.current = 0;
    T(0);
    I(i);
    pause(false);
  }
  useEffect(() => {
    const media = ref.current.querySelectorAll("video,audio");
    media.forEach((el) => {
      el.volume =
        el.tagName === "AUDIO"
          ? (s.dub?.gain ?? 1)
          : s.audio
            ? (s.dub?.original ?? 0)
            : 1;
      if (paused) el.pause();
      else {
        if (!elapsed.current) el.currentTime = 0;
        el.play().catch(() => {});
      }
    });
    if (paused) return;
    const start = performance.now() - elapsed.current;
    const id = setInterval(() => {
      const now = performance.now() - start;
      elapsed.current = now;
      T(now);
      if (now >= s.duration * 1000) {
        if (index < scene.shots.length - 1) go(index + 1);
        else pause(true);
      }
    }, 50);
    return () => clearInterval(id);
  }, [index, paused]);
  return (
    <Modal title={scene.title + " · 分镜预览"} close={close} wide>
      <div ref={ref} className="media player" key={s.id}>
        {s.asset ? (
          <Media a={find(s.asset)} playing />
        ) : (
          <div className="blankpreview">{s.description || s.title}</div>
        )}
        {s.audio && <audio src={find(s.audio)?.url} />}
        {s.dialogue && <div className="subtitle">{s.dialogue}</div>}
      </div>
      <progress max={s.duration * 1000} value={time} />
      <div className="row">
        <strong>
          {index + 1} / {scene.shots.length}　{s.title}
        </strong>
        <div className="spacer" />
        <B
          label="上一镜"
          icon={ChevronLeft}
          disabled={!index}
          onClick={() => go(index - 1)}
        />
        <B
          label={paused ? "播放" : "暂停"}
          icon={paused ? Play : Pause}
          onClick={() => (time >= s.duration * 1000 ? go(0) : pause(!paused))}
        />
        <B
          label="下一镜"
          icon={ChevronRight}
          disabled={index === scene.shots.length - 1}
          onClick={() => go(index + 1)}
        />
      </div>
      <p>{s.description}</p>
    </Modal>
  );
}
export function Help({ close }) {
  return (
    <Modal title="画布操作" close={close}>
      {[
        ["拖动空白处 / 点圆圈", "框选或逐个多选"],
        ["Shift / ⌘ / Ctrl + 点击", "增选或取消"],
        ["⌘ 或 Ctrl + A / Esc", "全选 / 取消多选"],
        ["空格拖动 / 鼠标中键", "平移画布"],
        ["滚轮 / 触控板捏合", "缩放"],
        ["拖动左右连接点到另一镜", "更改播放顺序"],
        ["双击分镜 / Enter", "编辑镜头和台词"],
        ["双击空白处 / N", "添加分镜"],
        ["拖入本地文件", "上传并应用"],
        ["V / H", "选择 / 平移"],
        ["右键分镜 / 空白处", "生成、排列与画布选项"],
        ["从右侧圆点拉到空白处", "添加豆包视频节点（本机）"],
        ["Shift / Alt + 框选", "追加 / 减去选区"],
        [". / 0", "聚焦选区 / 适应全部"],
        ["Alt + 加减号", "放大 / 缩小"],
        ["?", "打开帮助"],
        ["⌘ 或 Ctrl + Z / 加 Shift", "撤销 / 重做"],
        ["输出连线拖到已有视频节点", "更换来源和提示词"],
        ["豆包 → 分配镜头", "多账号生成图片和视频"],
        ["对话输入 @ 或 /", "引用内容或选择模型"],
        ["工作流 → 金色连线", "从角色连接到视频顶部，指定出镜人物"],
        ["工作流 → 绿色连线", "把配音连接到视频底部，复用音频"],
        ["工作流 → 紫色连线", "调整播放顺序，拉到空白处添加镜头"],
        ["工作流 → 试运行", "本地连播视频与配音"],
        ["剪辑 → 拖动镜头", "调整播放顺序"],
      ].map(([a, b]) => (
        <div className="row member" key={a}>
          <b>{a}</b>
          <span>{b}</span>
        </div>
      ))}
      <p>
        项目名可切换项目。点击云朵图标保存、重新载入或导出清单。临时账号请在设置中注册，保留项目访问权。
      </p>
    </Modal>
  );
}
