import React, { useState, useRef, useEffect } from "react";
import { X, ImagePlus, Music2 } from "lucide-react";
export const uid = () => crypto.randomUUID();
export const demo = [
  "海岸初晨",
  "海风的信",
  "一封来信",
  "沿海列车",
  "车窗的远方",
  "灯塔的黄昏",
].map((name, i) => ({
  id: "demo" + (i + 1),
  name,
  mime: "image/webp",
  url: "/stills/" + (i + 1) + ".webp",
}));
export function layout(i, cols = 3) {
  return { x: (i % cols) * 470, y: Math.floor(i / cols) * 350 };
}
export const blank = (i, data = {}) => ({
  title: "新分镜",
  description: "",
  dialogue: "",
  asset: "",
  audio: "",
  duration: 4,
  kind: "中景",
  ...layout(i),
  ...data,
  id: uid(),
});
export async function api(path, body, method = body ? "POST" : "GET") {
  const form = body instanceof FormData;
  const r = await fetch("/api" + path, {
    method,
    headers: {
      "X-FrameFlow": "1",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : JSON.stringify(body),
  });
  const json = await r.json();
  if (!r.ok) throw Object.assign(new Error(json.error), { status: r.status });
  return json;
}
export function Button({ label, icon: Icon, size = 20, children, ...props }) {
  return (
    <button type="button" title={label} aria-label={label} {...props}>
      {Icon && <Icon size={size} />}
      {children}
    </button>
  );
}
export function Modal({ title, close, children, wide = false }) {
  const ref = useRef();
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="row heading">
          <h2>{title}</h2>
          <Button label="关闭" icon={X} onClick={close} />
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Media({ a, playing = false, controls = false }) {
  if (!a)
    return (
      <div className="noimage">
        <ImagePlus size={34} />
        添加画面
      </div>
    );
  if (a.mime.startsWith("video"))
    return (
      <video
        src={a.url}
        muted={!playing}
        playsInline
        controls={controls}
        autoPlay={playing}
        preload="metadata"
      />
    );
  if (a.mime.startsWith("audio"))
    return controls ? (
      <audio src={a.url} controls />
    ) : (
      <div className="noimage">
        <Music2 />
      </div>
    );
  return <img src={a.url} alt={a.name} draggable={false} />;
}
export function download(name, object) {
  const el = document.createElement("a");
  el.href = URL.createObjectURL(
    new Blob([JSON.stringify(object, null, 2)], { type: "application/json" }),
  );
  el.download = name + ".json";
  el.click();
  setTimeout(() => URL.revokeObjectURL(el.href), 2000);
}
export function Auth({ me, mode, close, done }) {
  const [register, set] = useState(mode === "register"),
    [error, err] = useState(""),
    [busy, wait] = useState(false);
  return (
    <Modal title={register ? "注册并保留项目" : "登录帧序"} close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            await api(
              "/auth/" + (register ? "register" : "login"),
              Object.fromEntries(new FormData(e.target)),
            );
            done();
          } catch (e) {
            err(e.message);
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          账号
          <input
            required
            autoComplete="username"
            name="login"
            minLength={3}
            maxLength={80}
            placeholder="至少 3 位，可用汉字、字母、数字或邮箱"
          />
        </label>
        <label>
          密码
          <input
            required
            name="password"
            minLength={8}
            maxLength={128}
            type="password"
            autoComplete={register ? "new-password" : "current-password"}
            placeholder="至少 8 位"
          />
        </label>
        {me.code && register && (
          <label>
            注册码
            <input required name="code" />
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <div className="row">
          <Button
            onClick={() => {
              set(!register);
              err("");
            }}
          >
            {register ? "已有账号，去登录" : "注册新账号"}
          </Button>
          <button className="primary" disabled={busy}>
            {register ? "注册" : "登录"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
