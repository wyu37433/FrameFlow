import { spawn, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
if (existsSync(".env")) process.loadEnvFile();
process.umask(0o077);
const dir = resolve(".runtime"),
  data = dir + "/mysql",
  creds = dir + "/secret";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const run = mkdtempSync("/tmp/frameflow-");
const socket = run + "/db.sock";
const args = [
  "--no-defaults",
  "--datadir=" + data,
  "--skip-networking",
  "--mysqlx=OFF",
  "--secure-file-priv=NULL",
  "--innodb-buffer-pool-size=64M",
  "--innodb-redo-log-capacity=32M",
];
if (!existsSync(data))
  execFileSync("mysqld", [...args, "--initialize-insecure"], {
    stdio: "inherit",
  });
if (!existsSync(creds))
  writeFileSync(creds, randomBytes(24).toString("hex"), { flag: "wx" });
const secret = readFileSync(creds, "utf8").trim();
const db = spawn(
  "mysqld",
  [
    ...args,
    "--socket=" + socket,
    "--pid-file=" + run + "/pid",
    "--log-error=" + dir + "/db.log",
  ],
  { stdio: "inherit" },
);
let engine,
  app,
  stopping = false;
function stop() {
  stopping = true;
  engine?.kill();
  if (app && app.exitCode === null && !app.killed) app.kill();
  else if (db.exitCode === null && !db.killed) db.kill();
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, stop);
db.on("exit", () => {
  if (!stopping) {
    console.error("MySQL 已退出，请检查 .runtime/db.log 或是否重复启动");
    process.exitCode = 1;
    stop();
  }
});
try {
  for (let i = 0; i < 150 && !stopping; i++) {
    if (existsSync(socket)) {
      try {
        execFileSync("mysql", ["--no-defaults", "-S", socket, "-uroot"], {
          input: `CREATE DATABASE IF NOT EXISTS frameflow CHARACTER SET utf8mb4;
 CREATE USER IF NOT EXISTS 'frameflow'@'localhost' IDENTIFIED BY '${secret}';
 GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,REFERENCES,INDEX ON frameflow.* TO 'frameflow'@'localhost';`,
          stdio: ["pipe", "ignore", "pipe"],
        });
        break;
      } catch {}
    }
    await delay(200);
  }
  if (!stopping) {
    if (
      existsSync(".runtime/comfy/ComfyUI-0.49.0/.venv/bin/python") &&
      process.env.FF_COMFY_AUTOSTART !== "0"
    ) {
      const up = await fetch(
        "http://127.0.0.1:" +
          Number(process.env.FF_COMFY_PORT || 8188) +
          "/object_info/FFStage",
        { signal: AbortSignal.timeout(2500) },
      ).catch(() => null);
      if (!up && !stopping)
        engine = spawn("bash", ["scripts/comfy.sh"], { stdio: "inherit" });
    }
    app = spawn(process.execPath, ["server/index.js"], {
      stdio: "inherit",
      env: {
        ...process.env,
        DB_SOCKET: socket,
        DB_USER: "frameflow",
        DB_PASSWORD: secret,
        DB_NAME: "frameflow",
        HOST: "127.0.0.1",
        LOCAL_STUDIO: "1",
      },
    });
    app.on("exit", (code) => {
      if (code) process.exitCode = code;
      stopping = true;
      engine?.kill();
      db.kill();
    });
  }
} catch (e) {
  stop();
  throw e;
}
