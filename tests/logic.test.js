import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cardKey,
  pairKey,
  addEntry,
  recalculate,
  updateEntry,
  removeEntry,
  nextPlayer,
  isSameCard,
  turnAfter,
  playerScores,
  gameTotals,
  isCompleteCard,
} from "../js/logic.js";

const sA = { suit: "S", rank: "A" };
const h3 = { suit: "H", rank: "3" };
const d10 = { suit: "D", rank: "10" };
const cK = { suit: "C", rank: "K" };

const results = (history) => history.map((e) => e.result);

test("cardKey はスートと数字から一意なキーを作る", () => {
  assert.equal(cardKey(sA), "S-A");
  assert.throws(() => cardKey({ suit: "S" }));
});

test("isCompleteCard は未選択や不正な値を弾く", () => {
  assert.equal(isCompleteCard(sA), true);
  assert.equal(isCompleteCard({ suit: "X", rank: "A" }), false);
  assert.equal(isCompleteCard({ suit: "S", rank: "1" }), false);
  assert.equal(isCompleteCard(null), false);
});

test("pairKey は並びに依存しない", () => {
  assert.equal(pairKey(sA, h3), pairKey(h3, sA));
  assert.notEqual(pairKey(sA, h3), pairKey(sA, d10));
});

test("初めてのペアは 0、同じペアが再び出たら -1（順番は問わない）", () => {
  let history = [];
  history = addEntry(history, sA, h3, 1);
  history = addEntry(history, d10, cK, 2);
  history = addEntry(history, h3, sA, 1);
  assert.deepEqual(results(history), [0, 0, -1]);
  assert.deepEqual(history.map((e) => e.player), [1, 2, 1]);
});

test("addEntry は元の配列を変更しない", () => {
  const history = [];
  addEntry(history, sA, h3, 1);
  assert.equal(history.length, 0);
});

test("recalculate は保存データから判定をやり直し、プレイヤーを保つ", () => {
  const raw = [
    { a: sA, b: h3, player: 2, result: 0 },
    { a: h3, b: sA, player: 3, result: 0 },
  ];
  const h = recalculate(raw);
  assert.deepEqual(results(h), [0, -1]);
  assert.deepEqual(h.map((e) => e.player), [2, 3]);
});

test("updateEntry で編集すると後ろの判定も変わる", () => {
  let h = addEntry([], sA, h3, 1);
  h = addEntry(h, sA, h3, 2);
  assert.deepEqual(results(h), [0, -1]);
  h = updateEntry(h, 0, { a: d10, b: cK });
  assert.deepEqual(results(h), [0, 0]);
  h = updateEntry(h, 1, { player: 4 });
  assert.equal(h[1].player, 4);
});

test("removeEntry で消すと判定をやり直す", () => {
  let h = addEntry([], sA, h3, 1);
  h = addEntry(h, h3, sA, 2);
  h = removeEntry(h, 0);
  assert.equal(h.length, 1);
  assert.deepEqual(results(h), [0]);
  assert.equal(h[0].player, 2);
});

test("nextPlayer は最後の人の次に1人目へ戻る", () => {
  assert.equal(nextPlayer(1, 3), 2);
  assert.equal(nextPlayer(3, 3), 1);
});

test("同じカード2枚なら手番はそのまま、違えば次の人へ", () => {
  assert.equal(isSameCard(sA, { suit: "S", rank: "A" }), true);
  assert.equal(isSameCard(sA, { suit: "H", rank: "A" }), false);
  assert.equal(turnAfter(sA, sA, 2, 3), 2);
  assert.equal(turnAfter(sA, h3, 2, 3), 3);
  assert.equal(turnAfter(sA, h3, 3, 3), 1);
});

test("playerScores はプレイヤーごとに -1 を集計する", () => {
  let h = addEntry([], sA, h3, 1);
  h = addEntry(h, h3, sA, 2);
  h = addEntry(h, d10, cK, 1);
  h = addEntry(h, cK, d10, 2);
  h = addEntry(h, sA, h3, 3);
  assert.deepEqual(playerScores(h, 3), { 1: 0, 2: -2, 3: -1 });
});

test("gameTotals はラウンドをまたいでプレイヤーごとに合計する", () => {
  const rounds = [
    { 1: -1, 2: 0, 3: -2 },
    { 1: 0, 2: -3, 3: -1 },
  ];
  assert.deepEqual(gameTotals(rounds, 3), { 1: -1, 2: -3, 3: -3 });
  assert.deepEqual(gameTotals([], 2), { 1: 0, 2: 0 });
});

test("ペアの判定はラウンドをまたぐが、-1 の集計はラウンドごと", () => {
  let h = addEntry([], sA, h3, 1, 1);
  h = addEntry(h, d10, cK, 2, 1);
  h = addEntry(h, h3, sA, 2, 2); // ラウンド1と同じペア → -1
  assert.deepEqual(results(h), [0, 0, -1]);
  assert.deepEqual(playerScores(h, 2, 1), { 1: 0, 2: 0 });
  assert.deepEqual(playerScores(h, 2, 2), { 1: 0, 2: -1 });
  assert.deepEqual(recalculate(h).map((e) => e.round), [1, 1, 2]);
});
