// 画面の処理。判定ロジックは logic.js にあります。
import {
  SUITS,
  RANKS,
  isCompleteCard,
  addEntry,
  recalculate,
  updateEntry,
  removeEntry,
  turnAfter,
  isSameCard,
  playerScores,
  gameTotals,
  TOTAL_ROUNDS,
} from "./logic.js";

const STORAGE_KEY = "card-pair-checker:v1";
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 10;

const state = {
  slots: [{}, {}],
  active: 0,
  history: [],
  players: 2, // プレイヤー数
  turn: 1, // 次にペアを作る人
  editing: null, // 編集中の記録の index（編集していなければ null）
  editPlayer: 1, // 編集中の記録のプレイヤー
  round: 1, // 今のラウンド
  finished: false, // ゲーム終了したか
  touched: new Set(), // 今のスロットで選んだもの（"suit" / "rank"）
};

const $ = (id) => document.getElementById(id);
const els = {
  playerCount: $("player-count"),
  chips: $("chips"),
  turnLabel: $("turn-label"),
  editBanner: $("edit-banner"),
  suits: $("suits"),
  ranks: $("ranks"),
  slotButtons: document.querySelectorAll(".slot"),
  actions: $("actions"),
  submit: $("submit"),
  clear: $("clear"),
  del: $("delete"),
  undo: $("undo"),
  reset: $("reset"),
  result: $("result"),
  count: $("count"),
  list: $("history-list"),
  roundBadge: $("round-badge"),
  endRound: $("end-round"),
  play: $("play"),
  gameOver: $("game-over"),
  finalTable: $("final-table"),
  newGame: $("new-game"),
  rounds: $("rounds"),
  roundsTable: $("rounds-table"),
  confirm: $("confirm"),
  confirmTitle: $("confirm-title"),
  confirmText: $("confirm-text"),
  confirmYes: $("confirm-yes"),
  confirmNo: $("confirm-no"),
};

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const isEditing = () => state.editing !== null;

// ---------- 保存（ブラウザによっては使えないので try/catch） ----------
function save() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        history: state.history,
        players: state.players,
        turn: state.turn,
        round: state.round,
        finished: state.finished,
      }),
    );
  } catch {
    /* 保存できない環境では何もしない */
  }
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!data) return;
    state.players = clamp(Number(data.players) || MIN_PLAYERS, MIN_PLAYERS, MAX_PLAYERS);
    state.turn = clamp(Number(data.turn) || 1, 1, state.players);
    state.round = clamp(Number(data.round) || 1, 1, TOTAL_ROUNDS);
    state.finished = Boolean(data.finished);
    const valid = (data.history ?? [])
      .filter((e) => isCompleteCard(e.a) && isCompleteCard(e.b))
      // 古いデータにはプレイヤーやラウンドが無いので補う
      .map((e, i) => ({
        ...e,
        player: Number(e.player) || (i % state.players) + 1,
        round: clamp(Number(e.round) || state.round, 1, TOTAL_ROUNDS),
      }));
    state.history = recalculate(valid);
  } catch {
    /* 壊れたデータは無視 */
  }
}

// ---------- 表示ヘルパー ----------
const suitOf = (id) => SUITS.find((s) => s.id === id);
const playerName = (n) => `P${n}`;

function cardHTML(card) {
  const suit = suitOf(card.suit);
  return `<span class="${suit.color}">${suit.symbol}${card.rank}</span>`;
}

// 2回押しで確認するボタン（confirm() が使えない環境があるため）
function twoStep(button, armedLabel, action) {
  const label = button.textContent;
  let timer = null;
  const disarm = () => {
    clearTimeout(timer);
    button.dataset.armed = "";
    button.textContent = label;
  };
  button.addEventListener("click", () => {
    if (button.dataset.armed) {
      disarm();
      action();
      return;
    }
    button.dataset.armed = "1";
    button.textContent = armedLabel;
    timer = setTimeout(disarm, 3000);
  });
  return disarm;
}

// ---------- 部品を作る ----------
function buildControls() {
  for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
    els.playerCount.add(new Option(`${n}人`, String(n)));
  }
  for (const suit of SUITS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `pick ${suit.color}`;
    btn.textContent = suit.symbol;
    btn.dataset.suit = suit.id;
    btn.setAttribute("aria-label", suit.name);
    btn.addEventListener("click", () => pick({ suit: suit.id }));
    els.suits.append(btn);
  }
  for (const rank of RANKS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pick";
    btn.textContent = rank;
    btn.dataset.rank = rank;
    btn.addEventListener("click", () => pick({ rank }));
    els.ranks.append(btn);
  }
}

// ---------- 操作 ----------
function pick(part) {
  const i = state.active;
  state.slots[i] = { ...state.slots[i], ...part };
  Object.keys(part).forEach((k) => state.touched.add(k));
  // 1枚目でスートと数字の両方を選んだら自動で2枚目へ
  if (i === 0 && state.touched.has("suit") && state.touched.has("rank")) {
    state.active = 1;
    state.touched.clear();
  }
  clearResult();
  render();
}

function selectSlot(i) {
  state.active = i;
  state.touched.clear();
  render();
}

function selectPlayer(n) {
  if (isEditing()) state.editPlayer = n;
  else state.turn = n;
  save();
  render();
}

function setPlayerCount(n) {
  state.players = clamp(n, MIN_PLAYERS, MAX_PLAYERS);
  if (state.turn > state.players) state.turn = 1;
  if (state.editPlayer > state.players) state.editPlayer = 1;
  save();
  render();
}

function clearSlots() {
  state.slots = [{}, {}];
  state.active = 0;
  state.touched.clear();
  render();
}

function submit() {
  const [a, b] = state.slots;
  if (!isCompleteCard(a) || !isCompleteCard(b)) return;

  if (isEditing()) {
    const i = state.editing;
    state.history = updateEntry(state.history, i, { a, b, player: state.editPlayer });
    showMessage(`#${i + 1} を更新しました`);
    exitEdit();
  } else {
    state.history = addEntry(state.history, a, b, state.turn, state.round);
    const note = isSameCard(a, b) ? `同じカードなので ${playerName(state.turn)} がもう一度` : "";
    showResult(state.history.at(-1).result, note);
    state.turn = turnAfter(a, b, state.turn, state.players);
    clearSlots();
  }
  save();
  render();
}

function startEdit(i) {
  const entry = state.history[i];
  if (!entry) return;
  state.editing = i;
  state.editPlayer = clamp(entry.player ?? 1, 1, Math.max(state.players, entry.player ?? 1));
  state.slots = [{ ...entry.a }, { ...entry.b }];
  state.active = 0;
  state.touched.clear();
  clearResult();
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function exitEdit() {
  state.editing = null;
  disarmDelete();
  clearSlots();
}

function deleteEditing() {
  if (!isEditing()) return;
  const i = state.editing;
  state.history = removeEntry(state.history, i);
  showMessage(`#${i + 1} を削除しました`);
  exitEdit();
  save();
  render();
}

// 今のラウンドの記録だけを取り消せる（前のラウンドは編集で直す）
function undo() {
  const last = state.history.at(-1);
  if (!last || last.round !== state.round) return;
  if (isEditing()) exitEdit();
  state.history = state.history.slice(0, -1);
  if (last.player) state.turn = clamp(last.player, 1, state.players);
  clearResult();
  save();
  render();
}

// 今のラウンドの記録だけを消す
function reset() {
  if (!state.history.some((e) => e.round === state.round)) return;
  if (isEditing()) exitEdit();
  state.history = recalculate(state.history.filter((e) => e.round !== state.round));
  state.turn = 1;
  clearResult();
  save();
  clearSlots();
}

// ---------- ラウンド ----------
function openConfirm() {
  if (isEditing()) exitEdit();
  const last = state.round >= TOTAL_ROUNDS;
  els.confirmTitle.textContent = `ラウンド ${state.round} を終了しますか？`;
  els.confirmText.textContent = last
    ? "最終ラウンドです。終了するとゲームが終わり、結果が表示されます。"
    : "各プレイヤーの -1 がリセットされます。ペアの記録は次のラウンドにも引き継がれます。";
  els.confirmYes.textContent = last ? "ゲームを終了する" : "終了する";
  els.confirm.hidden = false;
  els.confirmNo.focus();
}

function closeConfirm() {
  els.confirm.hidden = true;
  els.endRound.focus();
}

function endRound() {
  els.confirm.hidden = true;
  state.turn = 1;
  if (state.round >= TOTAL_ROUNDS) {
    state.finished = true;
  } else {
    state.round += 1;
  }
  clearResult();
  save();
  clearSlots();
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (!state.finished) showMessage(`ラウンド ${state.round} 開始`);
}

function newGame() {
  state.history = [];
  state.round = 1;
  state.turn = 1;
  state.finished = false;
  clearResult();
  save();
  clearSlots();
}

// ラウンド結果の表（行：プレイヤー、列：ラウンドと合計）
// withCurrent: 今のラウンドも「（今）」として含める
function resultsTableHTML(withCurrent) {
  const last = state.finished ? TOTAL_ROUNDS : state.round - (withCurrent ? 0 : 1);
  const rounds = Array.from({ length: last }, (_, i) =>
    playerScores(state.history, state.players, i + 1),
  );
  const count = Math.max(
    state.players,
    ...rounds.flatMap((r) => Object.keys(r).map(Number)),
  );
  const totals = gameTotals(rounds, count);
  const best = Math.max(...Object.values(totals));
  const cell = (v) => `<td class="${v < 0 ? "is-minus" : ""}">${v}</td>`;
  const head = rounds
    .map((_, i) => `<th>R${i + 1}${withCurrent && i === rounds.length - 1 ? "<small>（今）</small>" : ""}</th>`)
    .join("");
  const rows = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const top = !withCurrent && totals[n] === best;
    return `<tr class="${top ? "is-top" : ""}"><th>${playerName(n)}</th>${rounds
      .map((r) => cell(r[n] ?? 0))
      .join("")}<td class="total ${totals[n] < 0 ? "is-minus" : ""}">${totals[n]}</td></tr>`;
  }).join("");
  return `<table class="results"><thead><tr><th></th>${head}<th>合計</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function showResult(result, note = "") {
  els.result.className = "result";
  void els.result.offsetWidth; // アニメーションを毎回再生する
  els.result.textContent = result === -1 ? "-1" : "新しいペア";
  els.result.classList.add(result === -1 ? "is-minus" : "is-ok");
  if (note) {
    const small = document.createElement("span");
    small.className = "result-note";
    small.textContent = note;
    els.result.append(small);
  }
}

function showMessage(text) {
  els.result.className = "result is-ok";
  els.result.textContent = text;
}

function clearResult() {
  els.result.textContent = "";
  els.result.className = "result";
}

// ---------- 描画 ----------
function render() {
  // ラウンド・ゲーム終了
  els.play.hidden = state.finished;
  els.gameOver.hidden = !state.finished;
  els.roundBadge.textContent = state.finished
    ? "ゲーム終了"
    : `ラウンド ${state.round} / ${TOTAL_ROUNDS}`;
  els.playerCount.disabled = state.finished;
  if (state.finished) {
    els.finalTable.innerHTML = resultsTableHTML(false);
    return;
  }
  els.endRound.textContent =
    state.round >= TOTAL_ROUNDS ? `ラウンド ${state.round}（最終）を終了` : `ラウンド ${state.round} を終了`;
  els.rounds.hidden = state.round === 1;
  if (state.round > 1) els.roundsTable.innerHTML = resultsTableHTML(true);

  const editing = isEditing();
  const currentPlayer = editing ? state.editPlayer : state.turn;

  // プレイヤー
  els.playerCount.value = String(state.players);
  const scores = playerScores(state.history, state.players, state.round);
  const chipCount = Math.max(state.players, currentPlayer);
  els.chips.innerHTML = Array.from({ length: chipCount }, (_, i) => {
    const n = i + 1;
    const on = n === currentPlayer;
    const score = scores[n] ?? 0;
    return `<button type="button" class="chip${on ? " is-selected" : ""}" data-player="${n}" aria-pressed="${on}">${playerName(n)}<span class="chip-score${score < 0 ? " is-minus" : ""}">${score}</span></button>`;
  }).join("");
  els.turnLabel.textContent = editing
    ? "このペアを作った人"
    : `${playerName(state.turn)} の番`;

  // 編集モード
  els.editBanner.hidden = !editing;
  if (editing) els.editBanner.textContent = `#${state.editing + 1} を編集中`;
  els.actions.classList.toggle("is-editing", editing);
  els.del.hidden = !editing;
  els.clear.textContent = editing ? "キャンセル" : "選び直す";
  els.submit.textContent = editing ? "更新" : "決定";

  // スロット
  state.slots.forEach((card, i) => {
    const el = $(`slot-${i}`);
    const suit = suitOf(card.suit);
    el.textContent = `${suit ? suit.symbol : ""}${card.rank ?? ""}` || "？";
    el.className = `slot-card ${suit ? suit.color : ""}`;
    els.slotButtons[i].classList.toggle("is-active", i === state.active);
  });

  const current = state.slots[state.active];
  els.suits.querySelectorAll(".pick").forEach((btn) => {
    btn.classList.toggle("is-selected", btn.dataset.suit === current.suit);
  });
  els.ranks.querySelectorAll(".pick").forEach((btn) => {
    btn.classList.toggle("is-selected", btn.dataset.rank === current.rank);
  });

  els.submit.disabled = !state.slots.every(isCompleteCard);

  // 記録（新しいものが上、ラウンドごとに見出し）
  els.count.textContent = String(state.history.length);
  const canUndo = state.history.at(-1)?.round === state.round;
  els.undo.disabled = !canUndo;
  els.reset.disabled = !state.history.some((e) => e.round === state.round);
  let html = "";
  let lastRound = null;
  for (let i = state.history.length - 1; i >= 0; i--) {
    const e = state.history[i];
    if (e.round !== lastRound) {
      html += `<li class="round-sep">ラウンド ${e.round}</li>`;
      lastRound = e.round;
    }
    const minus = e.result === -1;
    const sel = i === state.editing ? " is-editing" : "";
    html += `<li><button type="button" class="entry${sel}" data-index="${i}">
        <span class="entry-no">#${i + 1}</span>
        <span class="entry-player">${e.player ? playerName(e.player) : "—"}</span>
        <span class="entry-cards">${cardHTML(e.a)}　${cardHTML(e.b)}</span>
        <span class="entry-result ${minus ? "is-minus" : "is-ok"}">${minus ? "-1" : "—"}</span>
      </button></li>`;
  }
  els.list.innerHTML = html;
}

// ---------- 初期化 ----------
els.slotButtons.forEach((btn) =>
  btn.addEventListener("click", () => selectSlot(Number(btn.dataset.slot))),
);
els.chips.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-player]");
  if (btn) selectPlayer(Number(btn.dataset.player));
});
els.list.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-index]");
  if (!btn) return;
  const i = Number(btn.dataset.index);
  if (state.editing === i) exitEdit();
  else startEdit(i);
});
els.playerCount.addEventListener("change", () => setPlayerCount(Number(els.playerCount.value)));
els.submit.addEventListener("click", submit);
els.clear.addEventListener("click", () => (isEditing() ? exitEdit() : clearSlots()));
els.undo.addEventListener("click", undo);
const disarmDelete = twoStep(els.del, "もう一度で削除", deleteEditing);
twoStep(els.reset, "もう一度押すと消去", reset);

els.endRound.addEventListener("click", openConfirm);
els.confirmYes.addEventListener("click", endRound);
els.confirmNo.addEventListener("click", closeConfirm);
els.confirm.addEventListener("click", (e) => {
  if (e.target === els.confirm) closeConfirm();
});
els.newGame.addEventListener("click", newGame);

// Enter キーで決定 / Esc で編集をやめる
document.addEventListener("keydown", (e) => {
  if (!els.confirm.hidden) {
    if (e.key === "Escape") closeConfirm();
    return; // 確認中はほかのキー操作をしない
  }
  if (state.finished) return;
  if (e.target.tagName === "SELECT") return;
  if (e.key === "Enter" && !els.submit.disabled) {
    e.preventDefault();
    submit();
  } else if (e.key === "Escape" && isEditing()) {
    exitEdit();
  }
});

buildControls();
load();
render();
