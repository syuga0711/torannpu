// ゲームのロジック（DOM に依存しない純粋な関数）
// テストしやすいように画面処理（app.js）と分けています。

export const SUITS = [
  { id: "S", symbol: "♠\uFE0E", name: "スペード", color: "black" },
  { id: "H", symbol: "♥\uFE0E", name: "ハート", color: "red" },
  { id: "D", symbol: "♦\uFE0E", name: "ダイヤ", color: "red" },
  { id: "C", symbol: "♣\uFE0E", name: "クラブ", color: "black" },
];

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

/** カードの選択が完了しているか */
export function isCompleteCard(card) {
  return Boolean(card && SUITS.some((s) => s.id === card.suit) && RANKS.includes(card.rank));
}

/** カード1枚を一意な文字列にする（例: "S-A"） */
export function cardKey(card) {
  if (!isCompleteCard(card)) throw new Error("カードが未選択です");
  return `${card.suit}-${card.rank}`;
}

/**
 * 2枚のペアを一意な文字列にする。
 * 順番は区別しない（♠A・♥3 と ♥3・♠A は同じペア）。
 */
export function pairKey(a, b) {
  return [cardKey(a), cardKey(b)].sort().join("|");
}

/**
 * これまでの記録に同じペアがあれば -1、なければ 0 を返す。
 * @param {Array<{a:object,b:object}>} history
 */
export function evaluatePair(history, a, b) {
  const key = pairKey(a, b);
  const seen = history.some((entry) => pairKey(entry.a, entry.b) === key);
  return seen ? -1 : 0;
}

/**
 * 記録を1件追加した新しい配列を返す（元の配列は変更しない）
 * 同じペアの判定はラウンドをまたいでゲーム全体で行う。
 * @param {number|null} player ペアを作ったプレイヤー番号（1始まり）
 * @param {number} round 記録したラウンド
 */
export function addEntry(history, a, b, player = null, round = 1) {
  const result = evaluatePair(history, a, b);
  return [...history, { a: { ...a }, b: { ...b }, player, round, result }];
}

/** 全記録の判定を先頭からやり直す（編集・削除・読み込みの後に使う） */
export function recalculate(history) {
  return history.reduce(
    (acc, e) => addEntry(acc, e.a, e.b, e.player ?? null, e.round ?? 1),
    [],
  );
}

/** index 番目の記録を書き換え、判定をやり直した新しい配列を返す */
export function updateEntry(history, index, patch) {
  return recalculate(history.map((e, i) => (i === index ? { ...e, ...patch } : e)));
}

/** index 番目の記録を削除し、判定をやり直した新しい配列を返す */
export function removeEntry(history, index) {
  return recalculate(history.filter((_, i) => i !== index));
}

/** 次の手番のプレイヤー番号（1 → 2 → … → count → 1） */
export function nextPlayer(current, count) {
  return (current % count) + 1;
}

/** 2枚がまったく同じカード（スートも数字も同じ）か */
export function isSameCard(a, b) {
  return cardKey(a) === cardKey(b);
}

/** ペアを登録したあとの手番。同じカード2枚なら同じ人のまま */
export function turnAfter(a, b, current, count) {
  return isSameCard(a, b) ? current : nextPlayer(current, count);
}

/**
 * プレイヤーごとの -1 の合計。{ 1: -2, 2: 0, ... } の形で返す
 * round を渡すとそのラウンドの記録だけを集計する。
 */
export function playerScores(history, count, round = null) {
  const scores = {};
  for (let n = 1; n <= count; n++) scores[n] = 0;
  for (const e of history) {
    if (round !== null && (e.round ?? 1) !== round) continue;
    if (e.player) scores[e.player] = (scores[e.player] ?? 0) + e.result;
  }
  return scores;
}

/** ゲームのラウンド数 */
export const TOTAL_ROUNDS = 4;

/** ラウンドごとの結果（playerScores の配列）から、プレイヤーごとの合計を出す */
export function gameTotals(roundResults, count) {
  const totals = {};
  for (let n = 1; n <= count; n++) totals[n] = 0;
  for (const round of roundResults) {
    for (const [player, score] of Object.entries(round)) {
      totals[player] = (totals[player] ?? 0) + score;
    }
  }
  return totals;
}

/** 表示用ラベル（例: "♠A"） */
export function cardLabel(card) {
  const suit = SUITS.find((s) => s.id === card.suit);
  return `${suit ? suit.symbol : "?"}${card.rank ?? "?"}`;
}
