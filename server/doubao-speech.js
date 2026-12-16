import { startRecorder } from "./doubao-recorder.js";
import { setTimeout as wait } from "node:timers/promises";
import { createHash } from "node:crypto";
import { fail } from "./db.js";

const problem = (message) => {
  throw Object.assign(Error(message), { safe: true });
};
const home = (page) => page.url().startsWith("https://www.doubao.com/chat/");
const option = '[class*="speaker-item-"]';
const short = { timeout: 9000 };
const modal = (p) => p.getByTestId("settings_modal").filter({ visible: true });
const current = (p) =>
  p
    .locator(".setting-block-item__row")
    .filter({ visible: true, has: p.getByText("声音选择", { exact: true }) })
    .first();
async function openSettings(p) {
  if (!home(p)) problem("已离开豆包");
  if (!(await modal(p).isVisible()))
    await p.getByTestId("sidebar_footer_setting_entry").click(short);
  await p.getByTestId("settings-category-general").click(short);
  await current(p).waitFor(short);
}
async function closeSettings(p) {
  if (await modal(p).isVisible())
    await p.getByTestId("setting-modal-close").click(short);
  await modal(p).waitFor({ state: "hidden", ...short });
}
async function options(p) {
  await openSettings(p);
  await current(p).getByText("声音选择", { exact: true }).click(short);
  const rows = modal(p).locator(option).filter({ visible: true });
  await rows.first().waitFor(short);
  // The settings panel renders cached labels before the active list settles.
  await wait(850);
  const data = await rows.evaluateAll((nodes) =>
    nodes.map((n, index) => ({
      index,
      name: n.querySelector('[class*="speaker-name-"]')?.innerText.trim(),
      tags:
        n
          .querySelector('[class*="speaker-tags-"]')
          ?.innerText.trim()
          .split(/\s+/)
          .join(" · ") || "",
      selected: !!n.querySelector('[class*="selected-icon-"]'),
    })),
  );
  const list = data
    .filter((r) => r.name && r.name.length <= 80 && r.tags.length <= 120)
    .map((r) => ({
      ...r,
      key: createHash("sha256")
        .update(JSON.stringify([r.name, r.tags]))
        .digest("hex"),
    }));
  const unique = list.filter(
    (r) => list.filter((t) => t.key === r.key).length === 1,
  );
  if (!unique.length || unique.filter((r) => r.selected).length !== 1)
    problem("无法唯一识别豆包当前音色，请检查声音选择");
  return unique;
}
export async function catalog(p) {
  try {
    return (await options(p)).map(({ index, ...v }) => v);
  } catch (err) {
    if (err.safe) throw err;
    problem("未识别到「设置 → 通用 → 声音选择」，请核对豆包窗口");
  }
}
async function select(p, speaker, choices) {
  const target = choices.find(
    (t) => t.key === speaker.key && t.name === speaker.name,
  );
  if (!target) problem("此账号缺少角色指定的音色版本，已停止");
  const initial = choices.find((t) => t.selected);
  if (!target.selected) {
    const row = modal(p)
      .locator(option)
      .filter({ visible: true })
      .nth(target.index);
    if (
      (
        await row.locator('[class*="speaker-name-"]').innerText(short)
      ).trim() !== speaker.name
    )
      problem("音色顺序变化，请重新同步");
    await row.locator('[class*="speaker-name-"]').click(short);
    // The checkmark is hidden during the voice preview. Confirm, then re-read
    // the selected row in a freshly loaded page before any dialogue is sent.
    await wait(650);
  }
  const confirm = modal(p).getByRole("button", { name: "确定", exact: true });
  if (await confirm.isVisible()) await confirm.click(short);
  await current(p).waitFor(short);
  await wait(750);
  await closeSettings(p);
  return initial;
}
export function validateSpeech(board, s, t) {
  if (t.cue) {
    const c = s.stage?.lines.find((x) => x.id === t.cue);
    if (!c?.role || c.source !== "role" || c.off.includes("voice"))
      fail(409, "该段表演已变更，请重新确认");
    s = { roleId: c.role, dialogue: c.text, audio: c.audio };
  }
  const roleId = s.roleId ?? board[0].lead ?? "";
  const role = board[0].cast?.find((r) => r.id === roleId);
  const v = roleId ? role?.speaker : s.dub?.speaker;
  if (
    !v ||
    t.speaker.key !== v.key ||
    t.speaker.name !== v.name ||
    roleId !== t.roleId ||
    s.dialogue.trim() !== t.prompt ||
    s.audio !== t.previous
  )
    fail(409, "台词、角色、音色或原音频已变化，请重新确认");
}
// Render only the requested line in a fresh tab. Audio capture starts only after
// an exact text match and ends before reopening settings to restore the voice.
export async function readReply(p, speaker, line, signal) {
  const original = (await options(p)).find((v) => v.selected);
  if (!original || original.key !== speaker.key)
    problem("当前音色与角色不一致，已停止朗读");
  await modal(p)
    .getByRole("button", { name: "确定", exact: true })
    .click(short);
  await closeSettings(p);
  const response = p
    .locator(
      '[data-testid="receive_message"],[data-message-author-role="assistant"],[data-role="assistant"]',
    )
    .last();
  await response.hover(short);
  const button = response
    .locator(
      'button,[role="button"],[data-testid*="tts"],[data-testid*="speak"],[data-testid="audio_play_button"]',
    )
    .filter({ visible: true });
  const match = await button.evaluateAll((ns) =>
    ns.findIndex(
      (n) =>
        /^(朗读|播报|语音朗读|播放语音|朗读回答|收听)$/.test(
          (n.ariaLabel || n.title || n.innerText || "").trim(),
        ) ||
        /(^|_)(tts|speak|read_aloud|audio_play_button)(_|$)/i.test(
          n.dataset.testid || "",
        ),
    ),
  );
  if (match < 0) problem("未识别到本条回复的朗读按钮，请在豆包窗口核对");
  const text = await response.evaluate((n) =>
    (
      n.querySelector('[data-testid="message_content"],[class*="markdown"]') ||
      n
    ).innerText.trim(),
  );
  if (text !== line) problem("回复与台词不一致，未朗读");
  signal.throwIfAborted();
  const path = new URL(p.url()).pathname;
  await p.bringToFront();
  const recorder = await p.evaluateHandle(startRecorder);
  try {
    await button.nth(match).click(short);
    const until = Date.now() + Math.min(300000, 87000 + line.length * 650);
    while (Date.now() < until) {
      await wait(300, undefined, { signal });
      if (!home(p) || path !== new URL(p.url()).pathname)
        problem("配音页被切换");
      const state = await recorder.evaluate((r) => r.status());
      if (state.error) problem(state.error);
      if (!state.done) continue;
      const wave = await recorder.evaluate((r) => r.wav());
      if (!wave) problem("未收到有效朗读，请在豆包中核对");
      return { buffer: Buffer.from(wave, "base64") };
    }
    problem("朗读超时，未保存不完整音频");
  } finally {
    await recorder.evaluate((r) => r.stop()).catch(() => {});
    await recorder.dispose().catch(() => {});
  }
}
export async function prepareSpeech(p, speaker, remember) {
  if (
    !(await p
      .getByTestId("chat_header_auto_tts_button")
      .filter({ visible: true })
      .count())
  )
    problem("未找到豆包播报开关，无法确认朗读状态");
  const off = await p
    .getByTestId("chat_header_auto_tts_button")
    .evaluate((n) =>
      [n.title, n.ariaLabel, n.innerText, n.getAttribute("data-state")].some(
        (t) => t === "开启自动播报" || t === "off",
      ),
    );
  if (!off) problem("请先在豆包关闭自动播报，避免重复朗读");
  const choices = await options(p);
  const original = choices.find((v) => v.selected);
  if (!choices.some((v) => v.key === speaker.key && v.name === speaker.name))
    problem("账号音色已变化，请重新同步");
  if (original.key !== speaker.key) remember(original);
  await select(p, speaker, choices);
  if (original.key !== speaker.key) {
    await p.reload({ waitUntil: "domcontentloaded", timeout: 18000 });
    await verify(p, speaker);
  }
}
async function verify(p, speaker) {
  const selected = (await options(p)).find((v) => v.selected);
  if (selected?.key !== speaker.key) problem("未能核对指定音色，已停止");
  await modal(p)
    .getByRole("button", { name: "确定", exact: true })
    .click(short);
  await closeSettings(p);
}
export async function restore(ctx, original, expected) {
  // Use an independent settings page even if the generation tab was closed.
  const page = await ctx.newPage();
  try {
    await page.goto("https://www.doubao.com/chat/", {
      waitUntil: "domcontentloaded",
      timeout: 18000,
    });
    await wait(1800);
    const choices = await options(page);
    const active = choices.find((v) => v.selected);
    if (active?.key === original.key) return;
    if (active?.key !== expected.key) problem("音色被手动修改，未覆盖新选择");
    await select(page, original, choices);
    await page.reload({ waitUntil: "domcontentloaded", timeout: 18000 });
    await wait(1800);
    await verify(page, original);
  } finally {
    await page.close().catch(() => {});
  }
}
