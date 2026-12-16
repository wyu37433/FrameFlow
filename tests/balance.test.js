import test from "node:test";
import assert from "node:assert/strict";
import { plan } from "../server/balance.js";

const accounts = (...loads) =>
  loads.map((pending, i) => ({
    id: String.fromCharCode(65 + i),
    state: "ready",
    pending,
  }));
const tasks = (n) => Array.from({ length: n }, (_, index) => ({ index }));
test("空闲账号均分与上限批次", () => {
  for (let n = 1; n <= 8; n++)
    for (let count = 1; count <= 60; count++) {
      const pool = accounts(...Array(n).fill(0));
      const ids = plan(pool, tasks(count));
      const totals = pool.map((a) => ids.filter((id) => id === a.id).length);
      assert.equal(
        totals.reduce((a, b) => a + b),
        count,
      );
      assert(Math.max(...totals) - Math.min(...totals) <= 1);
    }
  assert.deepEqual(plan(accounts(0, 0, 0), tasks(10)), [..."ABCABCABCA"]);
});
test("计入已有队列和同批手动指定，预览不改变输入", () => {
  const pool = accounts(4, 0, 1);
  const batch = [{}, {}, {}, { account: "B" }, { account: "B" }];
  const ids = plan(pool, batch);
  assert.deepEqual(ids, [..."CBCBB"]);
  assert.deepEqual(pool, accounts(4, 0, 1));
  assert.deepEqual(plan(accounts(0, 0), [{ index: 1 }, { index: 3 }]), [
    "B",
    "A",
  ]);
});
test("单镜多批次轮换", () => {
  const pool = accounts(0, 0, 0);
  const sequence = [];
  for (let turn = 1; turn <= 9; turn++) {
    const [id] = plan(pool, [{}]);
    sequence.push(id);
    pool.find((a) => a.id === id).turn = turn;
  }
  assert.deepEqual(sequence, [..."ABCABCABC"]);
});
test("跳过未就绪、重复、待核对账号，不擅自修改手动指定", () => {
  const pool = accounts(1, 0, 0, 0, 0);
  ["login", "closed", "duplicate", "review"].forEach(
    (state, i) => (pool[i + 1].state = state),
  );
  assert.deepEqual(plan(pool, [{}, { account: "B" }, { account: "?" }, {}]), [
    "A",
    null,
    null,
    "A",
  ]);
  assert.deepEqual(plan([], tasks(2)), [null, null]);
});
