import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileTypeFromBuffer } from "file-type";
import { query, fail } from "./db.js";

export const maxVideo = 80 * 1024 * 1024;
const formats = new Map([
  ["video/mp4", "mp4"],
  ["video/webm", "webm"],
  ["video/quicktime", "mov"],
]);
export async function videoExtension(bytes) {
  if (!bytes?.length || bytes.length > maxVideo)
    fail(413, "视频为空或超过 80 MB，请手动导入");
  const ext = formats.get((await fileTypeFromBuffer(bytes))?.mime);
  if (!ext) fail(415, "没有收到可用的视频文件，请到豆包核对");
  return ext;
}

// Only read the exact saved shot image which was confirmed by the editor.
export function matchesReference(board, source, t) {
  if (!source) return false;
  if (!t.portrait) return source.asset === t.reference;
  const role = board[0].cast?.find(
    (r) => r.id === (source.roleId ?? board[0].lead),
  );
  return !!role && role.id === t.portrait && role.portrait === t.reference;
}
export async function referenceFile(job) {
  if (!job.reference) return null;
  const [row] = await query("SELECT board FROM projects WHERE id=?", [
    job.project,
  ]);
  const source = row?.board
    .find((s) => s.id === job.scene)
    ?.shots.find((s) => s.id === job.shot);
  if (!matchesReference(row?.board, source, job))
    fail(409, "参考图已改变，请重新确认");
  return loadPortrait(job.project, job.reference);
}
export async function loadPortrait(project, reference) {
  let path;
  if (/^demo[1-6]$/.test(reference)) {
    path = resolve("public/stills", reference.slice(-1) + ".webp");
  } else {
    const [asset] = await query(
      "SELECT id,mime,size FROM assets WHERE id=? AND project=?",
      [reference, project],
    );
    if (
      !asset ||
      !asset.mime.startsWith("image/") ||
      asset.size > 12 * 1024 * 1024
    )
      fail(422, "请选择不超过 12 MB 的分镜图片");
    path = resolve(process.env.UPLOAD_DIR || "uploads", asset.id);
  }
  const buffer = await readFile(path);
  const type = await fileTypeFromBuffer(buffer);
  if (!["image/jpeg", "image/png", "image/webp"].includes(type?.mime))
    fail(422, "参考图需要 JPG、PNG 或 WebP 格式");
  return { name: "frame." + type.ext, mimeType: type.mime, buffer };
}

export async function videoSources(page) {
  return page.locator("video").evaluateAll((nodes) =>
    nodes
      .filter((v) => {
        const r = v.getBoundingClientRect();
        return (
          !v.closest(
            'nav,aside,[data-testid="chat_input"],[data-testid="flow_chat_guidance_page"]',
          ) &&
          r.width >= 96 &&
          r.height >= 72 &&
          !v.error
        );
      })
      .map((v) => v.currentSrc || v.src || v.querySelector("source")?.src)
      .filter(Boolean),
  );
}

// Read only the new result already available to this page, never arbitrary
// server-side URLs. Transfer bounded chunks so multiple accounts can coexist.
export async function captureVideo(page, url, signal) {
  const handle = await page.evaluateHandle(
    async ({ url, max }) => {
      const node = [...document.querySelectorAll("video")].find(
        (v) =>
          (v.currentSrc || v.src || v.querySelector("source")?.src) === url,
      );
      if (!node || !/^(blob:|https:)/.test(url)) return null;
      try {
        const response = await fetch(url, {
          credentials: "same-origin",
          signal: AbortSignal.timeout(45000),
        });
        if (
          !response.ok ||
          !response.body ||
          Number(response.headers.get("content-length")) > max
        )
          return null;
        const reader = response.body.getReader(),
          chunks = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.length;
          if (total > max) {
            await reader.cancel();
            return null;
          }
          chunks.push(value);
        }
        return new Blob(chunks);
      } catch {
        return null;
      }
    },
    { url, max: maxVideo },
  );
  try {
    const size = await handle.evaluate((blob) => blob?.size || 0);
    if (!size) return null;
    const parts = [];
    for (let i = 0; i < size; i += 512 * 1024) {
      signal.throwIfAborted();
      const text = await handle.evaluate(
        (blob, i) =>
          new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(",")[1]);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob.slice(i, i + 512 * 1024));
          }),
        i,
      );
      parts.push(Buffer.from(text, "base64"));
    }
    const buffer = Buffer.concat(parts);
    if (!formats.has((await fileTypeFromBuffer(buffer))?.mime)) return null;
    return { buffer, original: true };
  } finally {
    await handle.dispose().catch(() => {});
  }
}
