// Run browser acceptance against a throwaway local server. The user's DB and accounts stay untouched.
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
const cwd = mkdtempSync(tmpdir() + "/ff-ui-");
const env = {
  ...process.env,
  DOUBAO2API_PORT: String(41000 + Math.floor(Math.random() * 8000)),
  DOUBAO2API_API_KEY: "",
  FF_GATEWAY_FIXTURE: "1",
  PORT: String(52000 + Math.floor(Math.random() * 8000)),
};
for (const dir of ["dist", "server", "public"])
  symlinkSync(resolve(dir), cwd + "/" + dir);
const server = spawn(process.execPath, [resolve("scripts/local.js")], {
  env,
  cwd,
  stdio: "inherit",
});
const exited = once(server, "exit");
try {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw Error("server closed");
    if (await fetch("http://127.0.0.1:" + env.PORT).catch(() => null)) break;
    await wait(250);
  }
  const suites = process.argv.slice(2);
  for (const test of suites.length
    ? suites
    : [
        "workspace",
        "browser",
        "sound",
        "pointer",
        "feedback",
        "intro",
        "gateway",
      ]) {
    if (
      ![
        "workspace",
        "browser",
        "sound",
        "pointer",
        "feedback",
        "intro",
        "gateway",
      ].includes(test)
    )
      throw Error("unknown test");
    const proc = spawn(process.execPath, ["tests/" + test + ".mjs"], {
      env,
      stdio: "inherit",
    });
    const [code] = await once(proc, "exit");
    if (code !== 0) process.exitCode = 1;
  }
} finally {
  server.kill("SIGTERM");
  await exited;
  rmSync(cwd, { recursive: true, force: true });
}
