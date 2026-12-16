import mysql from "mysql2/promise";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const env = process.env;
export const pool = mysql.createPool({
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME || "frameflow",
  socketPath: env.DB_SOCKET,
  host: env.DB_HOST || "127.0.0.1",
  port: Number(env.DB_PORT || 3306),
  charset: "utf8mb4",
  connectionLimit: 10,
});
export const query = async (sql, params = [], db = pool) =>
  (await db.execute(sql, params))[0];
export async function initialize() {
  for (const sql of readFileSync(
    new URL("./schema.sql", import.meta.url),
    "utf8",
  ).split(";"))
    if (sql.trim()) await pool.query(sql);
  await query("DELETE FROM sessions WHERE expires<NOW()");
  await query("DELETE FROM invites WHERE expires<NOW()");
}
export async function transaction(fn) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const value = await fn(db);
    await db.commit();
    return value;
  } catch (err) {
    await db.rollback();
    throw err;
  } finally {
    db.release();
  }
}
export const fail = (status, message) => {
  throw Object.assign(new Error(message), { publicStatus: status });
};
export function project(db, uid, title, sample = false) {
  const id = randomUUID();
  const shots = sample
    ? [
        "海岸初晨",
        "海风的信",
        "一封来信",
        "沿海列车",
        "车窗的远方",
        "灯塔的黄昏",
      ].map((title, i) => ({
        id: randomUUID(),
        title,
        kind: ["远景", "近景", "特写", "远景", "中景", "远景"][i],
        description: [
          "晨光穿过树梢，红白灯塔守在小镇的海岸边。",
          "海风扬起阿澄的短发，她望向远处的白帆。",
          "一枚红色火漆印封住了母亲的最后一封信。",
          "红色列车沿海岸驶出山谷。",
          "阿澄靠窗坐下，一言不发地望向大海。",
          "夕阳落下，灯塔在约定的时刻亮起。",
        ][i],
        dialogue: ["", "我回来了。", "", "", "信里说，日落前一定要赶到。", ""][
          i
        ],
        duration: 4,
        asset: "demo" + (i + 1),
        audio: "",
        x: (i % 3) * 470,
        y: Math.floor(i / 3) * 350,
      }))
    : [];
  const board = [
    { id: randomUUID(), title: sample ? "第一幕 · 海边小镇" : "第一幕", shots },
  ];
  return (async () => {
    await query(
      "INSERT INTO projects(id,title,board) VALUES(?,?,?)",
      [id, title, JSON.stringify(board)],
      db,
    );
    await query("INSERT INTO members VALUES(?,?,'owner')", [id, uid], db);
    return id;
  })();
}
