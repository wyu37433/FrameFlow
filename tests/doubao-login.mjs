// Optional verification against Doubao's public login UI. No prompt submission.
import { chromium } from "playwright-core";
import { connect, inspect, disconnect } from "../server/doubao-browser.js";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cwd = process.cwd(),
  d = mkdtempSync(tmpdir() + "/ff-login-");
const ids = [randomUUID(), randomUUID()];
const launch = chromium.launchPersistentContext.bind(chromium),
  contexts = [];
chromium.launchPersistentContext = async (dir, o) => {
  const ctx = await launch(dir, { ...o, headless: true });
  contexts.push(ctx);
  return ctx;
};
process.chdir(d);
try {
  await Promise.all(ids.map((id, i) => connect(id, i)));
  for (const id of ids) assert.equal(await inspect(id), "login");
  for (const ctx of contexts) {
    const page = ctx.pages()[0];
    for (const k of [
      "login_content",
      "login_phone_verify_button",
      "qrcode_image",
    ])
      await page
        .locator('[data-testid="' + k + '"]')
        .waitFor({ timeout: 10000 });
  }
  console.log("PASS 豆包官网两个独立登录页都显示手机和扫码登录，未提交任务");
} finally {
  await Promise.allSettled(ids.map((id) => disconnect(id)));
  process.chdir(cwd);
  rmSync(d, { recursive: true, force: true });
}
