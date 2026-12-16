import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const config = readFileSync(".env.example", "utf8")
  .replace("DB_PASSWORD=", "DB_PASSWORD=" + randomBytes(24).toString("hex"))
  .replace(
    "REGISTRATION_CODE=",
    "REGISTRATION_CODE=" + randomBytes(12).toString("hex"),
  );
writeFileSync(".env", config, { flag: "wx", mode: 0o600 });
console.log("已在本目录生成 .env，内含数据库密码与团队注册码。请妥善保管。");
