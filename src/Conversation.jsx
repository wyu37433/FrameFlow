import React, { useRef, useState, useEffect } from "react";
import {
  List,
  Plus,
  MessageCirclePlus,
  X,
  ArrowUpToLine,
  Lock,
  LockOpen,
  Command,
  Mic,
  MicOff,
  ArrowUp,
  Upload,
  AtSign,
  Sparkles,
  Check,
  Clapperboard,
  Trash2,
} from "lucide-react";
import { Button as B, uid } from "./shared";
import { sound } from "./sound/audio";
const newThread = (n) => ({
  id: uid(),
  title: "无标题 " + n,
  messages: [],
  input: "",
});
function restore(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data?.length) return data;
  } catch {}
  return [newThread(1)];
}
export default function Conversation({
  project,
  scene,
  me,
  read,
  all,
  append,
  open,
  toast,
  hide,
  uploadFiles,
  showFiles,
  attach,
}) {
  const key = "ff:chat:" + me.user.id + ":" + project.id;
  const [threads, setThreads] = useState(() => restore(key)),
    [current, setCurrent] = useState(threads[0].id),
    [menu, popup] = useState(""),
    [model, choose] = useState(me.local && !read ? "doubao-web" : "local"),
    [ask, permission] = useState(true),
    [listening, mic] = useState(false);
  const scroll = useRef(),
    field = useRef(),
    speech = useRef(),
    composer = useRef();
  const thread = threads.find((t) => t.id === current) || threads[0];
  const models = [
    ...(me.local && !read
      ? [{ id: "doubao-web", name: "豆包 · 网页账号", type: "text" }]
      : []),
    { id: "local", name: "本地按段拆分" },
    ...me.models.map((m) => ({
      ...m,
      name: (m.type === "text" ? "分镜 · " : "画面 · ") + m.id,
    })),
  ];
  if (me.local && !read)
    models.push({ id: "doubao2api", name: "豆包 · doubao2api", type: "text" });
  const selected = models.find((m) => m.id === model);
  const sources = [...scene.shots, ...all].map((s) => s.title || s.name);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(threads));
    } catch {
      toast("浏览器空间不足，对话仅保留在当前页面");
    }
  }, [threads, key]);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [current, thread.messages.length]);
  useEffect(() => () => speech.current?.abort(), []);
  useEffect(() => {
    if (!menu) return;
    const click = (e) => {
      if (!composer.current?.contains(e.target)) popup("");
    };
    const esc = (e) => {
      if (e.key === "Escape") popup("");
    };
    document.addEventListener("pointerdown", click);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", click);
      window.removeEventListener("keydown", esc);
    };
  }, [menu]);
  useEffect(() => {
    if (!attach) return;
    patch((t) => ({ input: (t.input + " @" + attach.name + " ").trimStart() }));
    field.current?.focus();
  }, [attach]);
  function toggle(id) {
    popup(menu === id ? "" : id);
  }
  function patch(fn) {
    setThreads((items) =>
      items.map((t) => (t.id === thread.id ? { ...t, ...fn(t) } : t)),
    );
  }
  function write(input) {
    patch(() => ({ input }));
  }
  function create() {
    speech.current?.abort();
    const t = newThread(threads.length + 1);
    setThreads([t, ...threads]);
    setCurrent(t.id);
    popup("");
    field.current?.focus();
  }
  function remove() {
    if (!confirm("删除本机的这段对话？已加入的分镜会保留。")) return;
    const rest = threads.filter((t) => t.id !== thread.id);
    if (!rest.length) rest.push(newThread(1));
    setThreads(rest);
    setCurrent(rest[0].id);
    popup("");
  }
  function voice() {
    if (listening) return speech.current?.stop();
    const Recognize =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognize) return toast("浏览器不支持语音识别，请使用文字输入");
    const r = (speech.current = new Recognize());
    r.lang = "zh-CN";
    r.onresult = (e) => write(thread.input + e.results[0][0].transcript);
    r.onerror = (e) =>
      toast(
        e.error === "not-allowed"
          ? "请在浏览器中允许麦克风权限"
          : "未识别到语音，请重试",
      );
    r.onend = () => mic(false);
    try {
      r.start();
      mic(true);
    } catch {
      mic(false);
    }
  }
  function addText(msg) {
    patch((t) => ({ messages: [...t.messages, { text: msg }] }));
  }
  function accept(message) {
    if (read || message.done || message.scene !== scene.id) return;
    if (scene.shots.length + message.rows.length > 1000)
      return toast("请先新建场次，每幕最多 1000 镜");
    append(message.rows);
    patch((t) => ({
      messages: t.messages.map((m) =>
        m === message
          ? { text: "已追加 " + m.rows.length + " 个分镜。", done: true }
          : m,
      ),
    }));
    showFiles();
  }
  function send() {
    const prompt = thread.input.trim();
    if (!prompt || read) return;
    popup("");
    speech.current?.abort();
    const messages = [{ text: prompt, user: true }];
    if (model === "local") {
      const lines = prompt
        .split(/\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (lines.length > 30 || lines.some((s) => s.length > 4000))
        return toast("本地拆分每次最多 30 行，每行最多 4000 字");
      if (scene.shots.length + lines.length > 1000)
        return toast("本场次最多 1000 镜");
      const rows = lines.map((text) => {
        const ref = all.find((a) => text.includes("@" + a.name));
        const shot = scene.shots.find((s) => text.includes("@" + s.title));
        return {
          title: text.slice(0, 16),
          description: text,
          ...(shot ? { asset: shot.asset, audio: shot.audio } : {}),
          ...(ref
            ? { [ref.mime.startsWith("audio") ? "audio" : "asset"]: ref.id }
            : {}),
        };
      });
      if (ask)
        messages.push({
          text: "本地按段拆分 · " + scene.title,
          rows,
          scene: scene.id,
        });
      else {
        append(rows);
        showFiles();
        messages.push({ text: "已追加 " + rows.length + " 个分镜。" });
      }
    } else {
      const draft = { model, prompt, creation: "chat", onResult: addText };
      messages.push({
        text:
          model === "doubao-web"
            ? "已带入豆包创作，请确认账号和内容后发送。"
            : "已准备好 " +
              selected.name +
              " 的生成请求。请在 AI 创作中确认发送。",
        model,
        prompt,
      });
      open("ai", draft);
    }
    patch((t) => ({
      input: "",
      title: t.messages.length ? t.title : prompt.slice(0, 18),
      messages: [...t.messages, ...messages],
    }));
    sound("touch");
  }
  return (
    <div className="ff-panel ff-chat" ref={composer}>
      <div className="ff-strip">
        <B
          icon={List}
          label="对话记录"
          size={16}
          onClick={() => toggle("history")}
        />
        <strong>{thread.title}</strong>
        <div className="spacer" />
        <B
          icon={Plus}
          label="添加到对话"
          className="ff-plus"
          size={16}
          onClick={() => toggle("attach")}
        />
        <B
          icon={MessageCirclePlus}
          label="新建对话"
          size={16}
          onClick={create}
        />
        <B icon={X} label="收起对话" size={16} onClick={hide} />
      </div>
      {menu === "history" && (
        <div className="ff-pop ff-history">
          <small>此浏览器中的对话</small>
          {threads.map((t) => (
            <B
              key={t.id}
              onClick={() => {
                speech.current?.abort();
                setCurrent(t.id);
                popup("");
              }}
            >
              <strong>{t.title}</strong>
              {current === t.id && <Check size={14} />}
            </B>
          ))}
          <B icon={Trash2} size={14} onClick={remove}>
            删除当前对话
          </B>
        </div>
      )}
      <div className="ff-log" ref={scroll}>
        {!thread.messages.length && <div className="ff-quiet">暂无消息</div>}
        {thread.messages.map((m, i) => (
          <div key={i} className={"ff-message " + (m.user ? "mine" : "")}>
            {m.text}
            {m.rows && (
              <>
                {m.rows.map((r, n) => (
                  <div className="ff-line" key={n}>
                    {n + 1}. {r.description}
                  </div>
                ))}
                <B
                  className="ff-action"
                  disabled={read || m.scene !== scene.id}
                  onClick={() => accept(m)}
                >
                  {m.scene !== scene.id
                    ? "请切回原场次"
                    : "追加 " + m.rows.length + " 镜"}
                </B>
              </>
            )}
            {m.model && (
              <B
                className="ff-action"
                onClick={() =>
                  open("ai", {
                    model: m.model,
                    creation: "chat",
                    prompt: m.prompt,
                    onResult: addText,
                  })
                }
              >
                查看请求
              </B>
            )}
          </div>
        ))}
      </div>
      <B
        label="回到对话顶部"
        className="ff-up"
        icon={ArrowUpToLine}
        size={16}
        onClick={() => scroll.current.scrollTo({ top: 0, behavior: "smooth" })}
      />
      <div className="ff-compose">
        {menu && menu !== "history" && (
          <div className="ff-pop">
            {menu === "attach" && (
              <>
                <B
                  icon={Upload}
                  onClick={() => {
                    popup("");
                    uploadFiles(false, true);
                  }}
                  disabled={read}
                >
                  上传文件并引用
                </B>
                <B icon={AtSign} onClick={() => popup("refs")}>
                  引用项目内容
                </B>
                <B
                  icon={Clapperboard}
                  onClick={() => {
                    popup("");
                    open("assets");
                  }}
                >
                  素材库
                </B>
                <B
                  icon={Sparkles}
                  onClick={() => {
                    popup("");
                    open("ai", { prompt: thread.input, onResult: addText });
                  }}
                >
                  {me.local && !read ? "豆包创作" : "AI 创作"}
                </B>
              </>
            )}
            {menu === "refs" && (
              <>
                <small>选择要引用的镜头或素材</small>
                {[...new Set(sources)].map((name) => (
                  <B
                    key={name}
                    onClick={() => {
                      write(thread.input.replace(/@$/, "") + "@" + name + " ");
                      popup("");
                      field.current.focus();
                    }}
                  >
                    <strong>{name}</strong>
                  </B>
                ))}
              </>
            )}
            {menu === "ask" && (
              <>
                <B
                  onClick={() => {
                    permission(true);
                    popup("");
                  }}
                >
                  生成前询问{ask && <Check />}
                </B>
                <B
                  onClick={() => {
                    permission(false);
                    popup("");
                  }}
                >
                  本地直接追加{!ask && <Check />}
                </B>
                <small>联网生成始终需要你确认。</small>
              </>
            )}
            {menu === "model" && (
              <>
                <small>选择拆分方式或生成模型</small>
                {models.map((m) => (
                  <B
                    key={m.id}
                    onClick={() => {
                      choose(m.id);
                      popup("");
                      write(thread.input.replace(/\/$/, ""));
                      field.current.focus();
                    }}
                  >
                    {m.name}
                    {m.id === model && <Check />}
                  </B>
                ))}
              </>
            )}
          </div>
        )}
        <textarea
          aria-label="对话输入"
          maxLength={8000}
          disabled={read}
          ref={field}
          value={thread.input}
          placeholder={
            read
              ? "此项目仅可查看"
              : "输入你的想法，@ 引用内容，/ 调用技能与模型。"
          }
          onChange={(e) => {
            const v = e.target.value;
            write(v);
            popup(v.endsWith("@") ? "refs" : v.endsWith("/") ? "model" : "");
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.nativeEvent.isComposing &&
              !e.shiftKey
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="ff-compose-tools">
          <B
            icon={Plus}
            label="对话附件"
            size={16}
            onClick={() => toggle("attach")}
          />
          <B
            size={14}
            icon={ask ? Lock : LockOpen}
            onClick={() => toggle("ask")}
          >
            {ask ? "生成前询问" : "本地直接追加"}
          </B>
          <div className="spacer" />
          <B
            size={13}
            icon={Command}
            label={"模型 · " + selected.name}
            onClick={() => toggle("model")}
          >
            {model === "doubao-web"
              ? "豆包"
              : model === "local"
                ? "模型"
                : selected.type === "image"
                  ? "画面"
                  : "分镜"}
          </B>
          <B
            label={listening ? "结束录音" : "语音输入"}
            icon={listening ? MicOff : Mic}
            size={14}
            onClick={voice}
            disabled={read}
          />
          <B
            label="发送"
            className="ff-send"
            icon={ArrowUp}
            size={16}
            onClick={() =>
              thread.input.trim() ? send() : field.current.focus()
            }
            disabled={read}
          />
        </div>
      </div>
    </div>
  );
}
