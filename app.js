/* 사자성어 십자말퍼즐 — app.js (의존성 없는 순수 JS) */
(() => {
'use strict';

const STORAGE_KEY = 'sajaseong_crossword_v1';
const HANGUL_G = /[\uAC00-\uD7A3]/g;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ───────────────────── 저장 상태 ───────────────────── */
function defaultState() {
  return {
    v: 1,
    stage: 1,
    boards: {},       // "1": { "row,col": "글" }
    revealed: {},     // "1": ["row,col", ...]  (한 글자 힌트로 공개한 칸)
    cleared: {},      // "1": { time, hints, at }
    best: {},         // "1": 최고 시간(초)
    hintWords: [],    // 힌트를 쓴 사자성어
    wrongWords: [],   // 정답 확인·퀴즈에서 틀린 적 있는 사자성어
    clearedWords: [], // 클리어한 스테이지의 사자성어
    bookmarkedWords: [], // 직접 ☆ 저장(체크)한 사자성어
    timers: {},       // "1": { acc, startedAt }
    settings: { hanja: false, mode: 'type' },
    review: { filter: 'again', mode: 'card' },
    introSeen: false,
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const obj = JSON.parse(raw);
    const base = defaultState();
    const merged = Object.assign(base, obj);
    merged.settings = Object.assign({ hanja: false, mode: 'type' }, obj.settings || {});
    merged.review = Object.assign({ filter: 'again', mode: 'card' }, obj.review || {});
    ['boards', 'revealed', 'cleared', 'best', 'timers'].forEach(k => {
      if (!merged[k] || typeof merged[k] !== 'object') merged[k] = {};
    });
    ['hintWords', 'wrongWords', 'clearedWords', 'bookmarkedWords'].forEach(k => {
      if (!Array.isArray(merged[k])) merged[k] = [];
      merged[k] = merged[k].filter((v, i, arr) => typeof v === 'string' && arr.indexOf(v) === i);
    });
    if (!['again', 'bookmark', 'wronghint', 'cleared'].includes(merged.review.filter)) merged.review.filter = 'again';
    if (!['card', 'quiz'].includes(merged.review.mode)) merged.review.mode = 'card';
    return merged;
  } catch (err) {
    return defaultState();
  }
}

let S = loadState();

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); } catch (err) { /* 저장 불가 환경 무시 */ }
}

/* ───────────────────── 화면 요소 ───────────────────── */
const ui = {
  stageSub: $('#stageSub'),
  tabPuzzle: $('#tabPuzzle'),
  tabReview: $('#tabReview'),
  reviewBadge: $('#reviewBadge'),
  puzzlePanel: $('#puzzlePanel'),
  reviewPanel: $('#reviewPanel'),
  stageStrip: $('#stageStrip'),
  timer: $('#timer'),
  hintCount: $('#hintCount'),
  progressCount: $('#progressCount'),
  hanjaToggle: $('#hanjaToggle'),
  board: $('#board'),
  clueCard: $('#clueCard'),
  clueBadge: $('#clueBadge'),
  clueHanja: $('#clueHanja'),
  clueHint: $('#clueHint'),
  wordPreview: $('#wordPreview'),
  clueList: $('#clueList'),
  clueListBody: $('#clueListBody'),
  inputArea: $('#inputArea'),
  modeSeg: $('#modeSeg'),
  typeBox: $('#typeBox'),
  pickBox: $('#pickBox'),
  wordInput: $('#wordInput'),
  syllablePad: $('#syllablePad'),
  pickBack: $('#pickBack'),
  btnHintCell: $('#btnHintCell'),
  btnCheck: $('#btnCheck'),
  btnClearWord: $('#btnClearWord'),
  btnResetStage: $('#btnResetStage'),
  reviewSummary: $('#reviewSummary'),
  reviewFilterSeg: $('#reviewFilterSeg'),
  reviewModeSeg: $('#reviewModeSeg'),
  reviewBody: $('#reviewBody'),
  modal: $('#modal'),
  modalBackdrop: $('#modalBackdrop'),
  modalKicker: $('#modalKicker'),
  modalTitle: $('#modalTitle'),
  modalTime: $('#modalTime'),
  modalHints: $('#modalHints'),
  modalBest: $('#modalBest'),
  modalWords: $('#modalWords'),
  modalClose: $('#modalClose'),
  modalNext: $('#modalNext'),
  toast: $('#toast'),
};

/* ───────────────────── 데이터 ───────────────────── */
let stages = [];          // 파생 스테이지 목록
const META = new Map();   // answer -> {answer, hanja, hint, example, stageId, level, num}
let cur = null;           // 현재 스테이지
let sel = { wi: 0, cellKey: null };
let lastDir = 'across';
let wrongKeys = new Set();
let padState = {};        // wi -> { used:Set, hist:[{key, btn}] }
let inputPrev = '';
let composing = false;
let shakeNow = false;
let activeTab = 'puzzle';
let modalOpen = false;
let flippedWords = new Set();
let quiz = { word: null, options: [], chosen: null, asked: 0, correct: 0, filter: null };

function esc(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function deriveStage(st) {
  const R = st.rows, C = st.cols;
  const key = (r, c) => r + ',' + c;
  const words = st.words.map((w, i) => Object.assign({}, w, { idx: i }));
  const cells = new Map();
  for (const w of words) {
    for (let k = 0; k < 4; k++) {
      const r = w.row + (w.dir === 'down' ? k : 0);
      const c = w.col + (w.dir === 'across' ? k : 0);
      const kk = key(r, c);
      if (!cells.has(kk)) cells.set(kk, { r, c, key: kk, letter: w.answer[k], across: null, down: null, num: 0 });
      const cell = cells.get(kk);
      if (w.dir === 'across') cell.across = w.idx; else cell.down = w.idx;
    }
  }
  // 번호 매기기: 행 우선으로 시작 칸에 1, 2, 3…
  let num = 0;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const cell = cells.get(key(r, c));
      if (!cell) continue;
      const sA = cell.across !== null && words[cell.across].row === r && words[cell.across].col === c;
      const sD = cell.down !== null && words[cell.down].row === r && words[cell.down].col === c;
      if (sA || sD) { num++; cell.num = num; }
    }
  }
  for (const w of words) {
    w.num = cells.get(key(w.row, w.col)).num;
    w.cells = Array.from({ length: 4 }, (_, k) => key(w.row + (w.dir === 'down' ? k : 0), w.col + (w.dir === 'across' ? k : 0)));
  }
  const orderByNum = words.slice().sort((a, b) => a.num - b.num || (a.dir === 'across' ? -1 : 1));
  return Object.assign({}, st, { R, C, words, cells, key, orderByNum });
}

function buildData(data) {
  stages = data.stages.map(deriveStage);
  META.clear();
  for (const st of stages) {
    for (const w of st.words) {
      META.set(w.answer, {
        answer: w.answer, hanja: w.hanja, hint: w.hint, example: w.example,
        stageId: st.id, level: st.level, num: w.num,
      });
    }
  }
}

/* ───────────────────── 현재 스테이지 접근자 ───────────────────── */
const sidOf = () => cur.id;
function board() {
  if (!S.boards[cur.id]) S.boards[cur.id] = {};
  return S.boards[cur.id];
}
function revealedList() {
  if (!S.revealed[cur.id]) S.revealed[cur.id] = [];
  return S.revealed[cur.id];
}
function isRevealed(k) { return revealedList().includes(k); }
function isCleared(sid) { return !!S.cleared[sid]; }
function timerObj(sid) {
  if (!S.timers[sid]) S.timers[sid] = { acc: 0, startedAt: null };
  if (S.timers[sid].startedAt === undefined) S.timers[sid].startedAt = null;
  if (typeof S.timers[sid].acc !== 'number') S.timers[sid].acc = 0;
  return S.timers[sid];
}
function elapsedSec(sid) {
  const t = timerObj(sid);
  return t.acc + (t.startedAt ? (Date.now() - t.startedAt) / 1000 : 0);
}
function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
function startTimer() {
  if (!cur || activeTab !== 'puzzle' || modalOpen) return;
  const sid = cur.id;
  if (isCleared(sid)) return;
  const t = timerObj(sid);
  if (!t.startedAt) { t.startedAt = Date.now(); }
}
function pauseTimer() {
  if (!cur) return;
  const t = timerObj(cur.id);
  if (t.startedAt) {
    t.acc += (Date.now() - t.startedAt) / 1000;
    t.startedAt = null;
    save();
  }
}
function updateTimerDisplay() {
  if (!cur) return;
  let sec;
  if (isCleared(cur.id)) sec = S.cleared[cur.id].time;
  else sec = elapsedSec(cur.id);
  ui.timer.textContent = fmtTime(sec);
}

/* ───────────────────── 토스트 ───────────────────── */
let toastTimer = null;
function toast(msg, ms = 2000) {
  ui.toast.textContent = msg;
  ui.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.add('hidden'), ms);
}

/* ───────────────────── 체크(☆ 저장) 토글 ───────────────────── */
const starRefs = [];   // { el, answer, paint } — 화면의 모든 ☆/★ 버튼 상태 동기화용
function isBookmarked(answer) { return S.bookmarkedWords.includes(answer); }

function makeStarBtn(answer, extraClass = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'star-btn' + (extraClass ? ' ' + extraClass : '');
  const paint = () => {
    const on = isBookmarked(answer);
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? '저장됨 — 눌러서 저장 해제' : '기억할 성어에 저장');
    btn.innerHTML = `<span class="star-ico" aria-hidden="true">${on ? '★' : '☆'}</span><span class="star-txt">${on ? '저장됨' : '저장'}</span>`;
  };
  paint();
  btn.addEventListener('click', (e) => { e.stopPropagation(); toggleBookmark(answer); });
  starRefs.push({ el: btn, answer, paint });
  return btn;
}

function syncStarBtns() {
  for (let i = starRefs.length - 1; i >= 0; i--) {
    if (!starRefs[i].el.isConnected) starRefs.splice(i, 1);
  }
  starRefs.forEach(r => r.paint());
}

function toggleBookmark(answer) {
  const on = !isBookmarked(answer);
  if (on) S.bookmarkedWords.push(answer);
  else S.bookmarkedWords = S.bookmarkedWords.filter(a => a !== answer);
  save();
  updateReviewBadge();
  toast(on ? '기억할 성어에 저장했어요' : '저장 해제했어요');
  if (activeTab === 'review') renderReview();
  syncStarBtns();
}

/* ───────────────────── 렌더링 ───────────────────── */
function renderStageStrip() {
  ui.stageStrip.innerHTML = '';
  for (const st of stages) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'stage-chip' + (st.id === cur.id ? ' active' : '') + (isCleared(st.id) ? ' cleared' : '');
    btn.dataset.sid = st.id;
    btn.innerHTML = `<span>${st.id}</span><small>${esc(st.level)}</small>`;
    btn.setAttribute('aria-label', `스테이지 ${st.id} ${st.title}${isCleared(st.id) ? ' (클리어)' : ''}`);
    btn.setAttribute('aria-pressed', st.id === cur.id ? 'true' : 'false');
    btn.addEventListener('click', () => { if (cur && st.id === cur.id) return; loadStage(st.id); });
    ui.stageStrip.appendChild(btn);
  }
  const activeChip = ui.stageStrip.querySelector('.stage-chip.active');
  if (activeChip && activeChip.scrollIntoView) {
    try { activeChip.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (e) { /* ignore */ }
  }
}

function renderBoard() {
  const el = ui.board;
  el.innerHTML = '';
  el.dataset.cols = String(cur.C);
  el.style.gridTemplateColumns = `repeat(${cur.C}, minmax(0, 1fr))`;
  const wSel = cur.words[sel.wi];
  const selSet = new Set(wSel.cells);
  const rev = revealedList();
  const b = board();
  for (let r = 0; r < cur.R; r++) {
    for (let c = 0; c < cur.C; c++) {
      const cell = cur.cells.get(cur.key(r, c));
      const div = document.createElement('div');
      if (!cell) {
        div.className = 'cell blank';
        div.setAttribute('aria-hidden', 'true');
        el.appendChild(div);
        continue;
      }
      div.className = 'cell playable';
      div.dataset.key = cell.key;
      div.setAttribute('role', 'gridcell');
      if (selSet.has(cell.key)) div.classList.add('in-word');
      if (cell.key === sel.cellKey) div.classList.add('is-active');
      if (rev.includes(cell.key)) div.classList.add('is-revealed');
      if (wrongKeys.has(cell.key)) {
        div.classList.add('is-wrong');
        if (shakeNow) div.classList.add('shake');
      }
      const letter = b[cell.key] || '';
      div.setAttribute('aria-label', `${cell.num ? cell.num + '번 ' : ''}${r + 1}행 ${c + 1}열${letter ? ' ' + letter : ' 빈칸'}`);
      if (cell.num) {
        const n = document.createElement('span');
        n.className = 'num';
        n.textContent = cell.num;
        div.appendChild(n);
      }
      const lt = document.createElement('span');
      lt.className = 'letter';
      lt.textContent = letter;
      div.appendChild(lt);
      div.addEventListener('click', () => onCellTap(cell.key));
      el.appendChild(div);
    }
  }
  shakeNow = false;
}

function renderClueCard() {
  const w = cur.words[sel.wi];
  ui.clueBadge.textContent = `${w.num} ${w.dir === 'across' ? '가로' : '세로'}`;
  ui.clueHint.textContent = w.hint;
  ui.clueHanja.textContent = w.hanja;
  ui.clueHanja.classList.toggle('hidden', !S.settings.hanja);
  const oldStar = ui.clueCard.querySelector('.clue-top .star-btn');
  if (oldStar) oldStar.remove();
  ui.clueCard.querySelector('.clue-top').appendChild(makeStarBtn(w.answer, 'clue-star'));
  const b = board();
  const rev = revealedList();
  ui.wordPreview.innerHTML = '';
  w.cells.forEach(k => {
    const box = document.createElement('span');
    const letter = b[k] || '';
    box.className = 'pv-box' + (letter ? ' filled' : '') + (rev.includes(k) ? ' revealed' : '');
    box.textContent = letter;
    ui.wordPreview.appendChild(box);
  });
}

function renderClueList() {
  const body = ui.clueListBody;
  body.innerHTML = '';
  const b = board();
  const groups = [['across', '가로'], ['down', '세로']];
  for (const [dir, label] of groups) {
    const list = cur.orderByNum.filter(w => w.dir === dir);
    if (!list.length) continue;
    const title = document.createElement('p');
    title.className = 'clue-group-title';
    title.textContent = label + ' ' + list.length + '개';
    body.appendChild(title);
    for (const w of list) {
      const row = document.createElement('div');
      row.className = 'clue-row' + (w.idx === sel.wi ? ' active' : '');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'clue-item';
      btn.dataset.wi = w.idx;
      const done = w.cells.every((k, i) => b[k] === w.answer[i]);
      btn.innerHTML = `<span class="ci-num">${w.num}.</span><span>${esc(w.hint)}${S.settings.hanja ? ` <span class="ci-hanja">${esc(w.hanja)}</span>` : ''}${done ? ' <span class="ci-done">✓</span>' : ''}</span>`;
      btn.addEventListener('click', () => {
        selectWord(w.idx);
        if (ui.clueList.open) ui.clueList.open = false;
        ui.clueCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      row.appendChild(btn);
      row.appendChild(makeStarBtn(w.answer, 'small clue-star'));
      body.appendChild(row);
    }
  }
}

function renderMode() {
  $$('.seg-btn', ui.modeSeg).forEach(b => b.classList.toggle('active', b.dataset.mode === S.settings.mode));
  ui.typeBox.classList.toggle('hidden', S.settings.mode !== 'type');
  ui.pickBox.classList.toggle('hidden', S.settings.mode !== 'pick');
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function seededShuffle(arr, seedStr) {
  const out = arr.slice();
  let seed = hashSeed(seedStr) || 1;
  const rnd = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return ((seed >>> 0) % 100000) / 100000;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function padSyllables(w) {
  // 단어의 4음절을 섞는다 (같은 단어·스테이지는 항상 같은 순서, 원래 순서와 다른 경우 보장 시도)
  const original = w.answer.split('');
  let mixed = seededShuffle(original, `${cur.id}-${w.idx}-${w.answer}`);
  if (mixed.join('') === w.answer && new Set(original).size > 1) {
    mixed = original.slice(1).concat(original[0]);
  }
  return mixed;
}

function renderPad() {
  const w = cur.words[sel.wi];
  const sylls = padSyllables(w);
  const st = padState[w.idx] || { used: new Set(), hist: [] };
  padState[w.idx] = st;
  ui.syllablePad.innerHTML = '';
  sylls.forEach((syl, btnIdx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pad-btn';
    btn.textContent = syl;
    btn.dataset.btn = btnIdx;
    btn.disabled = st.used.has(btnIdx);
    btn.setAttribute('aria-label', `${syl} 음절 넣기`);
    btn.addEventListener('click', () => onPadTap(btnIdx, syl));
    ui.syllablePad.appendChild(btn);
  });
  ui.pickBack.disabled = false;
}

function renderInputArea() {
  renderMode();
  if (S.settings.mode === 'pick') renderPad();
}

function updateStatusRow() {
  ui.stageSub.textContent = `스테이지 ${cur.id} · ${cur.title} · ${cur.R}×${cur.C}`;
  ui.hintCount.textContent = String(revealedList().length);
  const b = board();
  let done = 0;
  for (const w of cur.words) if (w.cells.every((k, i) => b[k] === w.answer[i])) done++;
  ui.progressCount.textContent = `${done}/${cur.words.length}`;
  ui.hanjaToggle.setAttribute('aria-pressed', S.settings.hanja ? 'true' : 'false');
  updateTimerDisplay();
}

function renderAll() {
  renderBoard();
  renderClueCard();
  renderClueList();
  renderInputArea();
  updateStatusRow();
}

/* ───────────────────── 선택과 입력 ───────────────────── */
function resetInput() {
  inputPrev = '';
  ui.wordInput.value = '';
}

function focusInputIfType() {
  if (S.settings.mode === 'type') {
    try { ui.wordInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
}

function selectWord(wi, cellKey) {
  const w = cur.words[wi];
  sel.wi = wi;
  if (!cellKey || !w.cells.includes(cellKey)) {
    cellKey = w.cells.find(k => !board()[k]) || w.cells[0];
  }
  sel.cellKey = cellKey;
  lastDir = w.dir;
  resetInput();
  renderAll();
  focusInputIfType();
}

function onCellTap(cellKey) {
  const cell = cur.cells.get(cellKey);
  const w = cur.words[sel.wi];
  const inCur = w.cells.includes(cellKey);
  let nextWi;
  if (cellKey === sel.cellKey && inCur) {
    // 같은 교차 칸을 다시 누르면 방향 전환
    if (w.dir === 'across' && cell.down !== null) nextWi = cell.down;
    else if (w.dir === 'down' && cell.across !== null) nextWi = cell.across;
    else nextWi = sel.wi;
  } else if (inCur) {
    nextWi = sel.wi;
  } else if (lastDir === 'across' && cell.across !== null) {
    nextWi = cell.across;
  } else if (lastDir === 'down' && cell.down !== null) {
    nextWi = cell.down;
  } else if (cell.across !== null) {
    nextWi = cell.across;
  } else {
    nextWi = cell.down;
  }
  sel.wi = nextWi;
  sel.cellKey = cellKey;
  lastDir = cur.words[nextWi].dir;
  resetInput();
  renderAll();
  focusInputIfType();
}

function nextWordWithBlank(fromWi) {
  const order = cur.orderByNum;
  const start = order.findIndex(w => w.idx === fromWi);
  const b = board();
  for (let i = 1; i <= order.length; i++) {
    const w = order[(start + i) % order.length];
    if (w.idx === fromWi) continue;
    if (w.cells.some(k => !b[k])) return w.idx;
  }
  return -1;
}

function advanceAfterWord(fromWi) {
  const next = nextWordWithBlank(fromWi);
  if (next === -1) return;
  const w = cur.words[next];
  sel.wi = next;
  sel.cellKey = w.cells.find(k => !board()[k]) || w.cells[0];
  lastDir = w.dir;
  resetInput();
  renderAll();
}

/* 직접 입력: 한글 IME 조합이 끝난 글자만 골라 선택한 단어 칸에 차례로 채운다 */
function processTypeInput() {
  const w = cur.words[sel.wi];
  const raw = ui.wordInput.value || '';
  let syls = raw.match(HANGUL_G) || [];
  if (syls.length > 4) syls = syls.slice(0, 4);
  const val = syls.join('');
  let changed = false;
  const b = board();
  for (let i = 0; i < syls.length; i++) {
    const k = w.cells[i];
    if (b[k] !== syls[i]) {
      b[k] = syls[i];
      wrongKeys.delete(k);
      changed = true;
    }
  }
  for (let i = syls.length; i < inputPrev.length; i++) {
    const k = w.cells[i];
    if (b[k] && !isRevealed(k)) {
      delete b[k];
      wrongKeys.delete(k);
      changed = true;
    }
  }
  inputPrev = val;
  if (changed) {
    save();
    renderBoard();
    renderClueCard();
    renderClueList();
    updateStatusRow();
  }
  if (syls.length >= 4) {
    ui.wordInput.value = '';
    inputPrev = '';
    advanceAfterWord(w.idx);
  }
}

function onPadTap(btnIdx, syl) {
  const w = cur.words[sel.wi];
  const pos = w.cells.findIndex(k => !board()[k]);
  if (pos < 0) {
    toast('이 단어는 이미 다 채웠어요. 고치려면 단어 지우기를 눌러요.');
    return;
  }
  const k = w.cells[pos];
  board()[k] = syl;
  wrongKeys.delete(k);
  const st = padState[w.idx] || (padState[w.idx] = { used: new Set(), hist: [] });
  st.used.add(btnIdx);
  st.hist.push({ key: k, btn: btnIdx });
  save();
  renderAll();
  if (!w.cells.some(kk => !board()[kk])) {
    // 단어가 다 찼으면 다음 빈 단어로
    const next = nextWordWithBlank(w.idx);
    if (next !== -1) {
      sel.wi = next;
      const nw = cur.words[next];
      sel.cellKey = nw.cells.find(kk => !board()[kk]) || nw.cells[0];
      lastDir = nw.dir;
      renderAll();
    }
  }
}

function onPadBack() {
  const w = cur.words[sel.wi];
  const st = padState[w.idx];
  const b = board();
  if (st && st.hist.length) {
    const last = st.hist.pop();
    st.used.delete(last.btn);
    if (!isRevealed(last.key)) delete b[last.key];
    wrongKeys.delete(last.key);
  } else {
    for (let i = 3; i >= 0; i--) {
      const k = w.cells[i];
      if (b[k] && !isRevealed(k)) {
        delete b[k];
        wrongKeys.delete(k);
        break;
      }
    }
  }
  save();
  renderAll();
}

function addUnique(arr, v) { if (!arr.includes(v)) arr.push(v); }

function onHintCell() {
  const w = cur.words[sel.wi];
  const b = board();
  let pos = w.cells.findIndex(k => !b[k]);
  if (pos < 0) {
    pos = w.cells.findIndex((k, i) => b[k] !== w.answer[i]);
    if (pos < 0) { toast('이 단어는 이미 맞게 다 채워져 있어요.'); return; }
  }
  const k = w.cells[pos];
  b[k] = w.answer[pos];
  if (!isRevealed(k)) revealedList().push(k);
  addUnique(S.hintWords, w.answer);
  wrongKeys.delete(k);
  resetInput();
  save();
  updateReviewBadge();
  renderAll();
  toast(`‘${w.answer[pos]}’ 한 글자를 채워 넣었어요`);
}

function onClearWord() {
  const w = cur.words[sel.wi];
  const b = board();
  let touched = false;
  w.cells.forEach((k, i) => {
    if (isRevealed(k)) { b[k] = w.answer[i]; return; }
    if (b[k]) { delete b[k]; touched = true; }
    wrongKeys.delete(k);
  });
  if (!touched) { toast('지울 글자가 없어요.'); return; }
  resetInput();
  const st = padState[w.idx];
  if (st) { st.used = new Set(); st.hist = []; }
  save();
  renderAll();
}

let checking = false;
function onCheck() {
  if (checking) return;
  checking = true;
  setTimeout(() => { checking = false; }, 250);
  const b = board();
  wrongKeys = new Set();
  let emptyCount = 0, wrongCount = 0;
  const wrongWordSet = new Set();
  for (const cell of cur.cells.values()) {
    const l = b[cell.key] || '';
    if (!l) { emptyCount++; continue; }
    if (l !== cell.letter) {
      wrongKeys.add(cell.key);
      wrongCount++;
      if (cell.across !== null) wrongWordSet.add(cur.words[cell.across].answer);
      if (cell.down !== null) wrongWordSet.add(cur.words[cell.down].answer);
    }
  }
  if (wrongCount === 0 && emptyCount === 0) {
    clearStage();
    return;
  }
  wrongWordSet.forEach(a => addUnique(S.wrongWords, a));
  save();
  updateReviewBadge();
  shakeNow = wrongCount > 0;
  renderAll();
  if (wrongCount > 0) {
    toast(`틀린 글자 ${wrongCount}칸을 빨갛게 표시했어요`);
  } else {
    toast(`아직 빈 칸이 ${emptyCount}칸 있어요`);
  }
}

function onResetStage() {
  if (!window.confirm('이 스테이지를 처음부터 다시 시작할까요?')) return;
  delete S.boards[cur.id];
  delete S.revealed[cur.id];
  S.timers[cur.id] = { acc: 0, startedAt: null };
  wrongKeys = new Set();
  padState = {};
  resetInput();
  save();
  let w0 = cur.orderByNum[0];
  sel.wi = w0.idx;
  sel.cellKey = w0.cells[0];
  lastDir = w0.dir;
  renderAll();
  renderStageStrip();
  startTimer();
  toast('스테이지를 비웠어요');
}

/* ───────────────────── 클리어 처리와 모달 ───────────────────── */
function clearStage() {
  const sid = cur.id;
  const t = timerObj(sid);
  const total = Math.round(elapsedSec(sid));
  t.acc = total;
  t.startedAt = null;
  const hints = revealedList().length;
  const prevBest = S.best[sid];
  const isFirst = !S.cleared[sid];
  S.best[sid] = prevBest ? Math.min(prevBest, total) : total;
  S.cleared[sid] = { time: total, hints, at: new Date().toISOString() };
  for (const w of cur.words) addUnique(S.clearedWords, w.answer);
  save();
  wrongKeys = new Set();
  shakeNow = false;
  renderAll();
  renderStageStrip();
  updateReviewBadge();
  showClearModal(total, hints, isFirst, prevBest);
}

function showClearModal(total, hints, isFirst, prevBest) {
  modalOpen = true;
  ui.modalKicker.textContent = `스테이지 ${cur.id} · ${cur.title}`;
  if (!isFirst && prevBest && total < prevBest) ui.modalTitle.textContent = '새 기록 달성!';
  else if (isFirst && cur.id > 1) ui.modalTitle.textContent = '스테이지 클리어!';
  else if (isFirst) ui.modalTitle.textContent = '첫 스테이지 클리어!';
  else ui.modalTitle.textContent = '다시 클리어!';
  ui.modalTime.textContent = fmtTime(total);
  ui.modalHints.textContent = hints + '개';
  ui.modalBest.textContent = fmtTime(S.best[cur.id]);
  ui.modalWords.innerHTML = '';
  const list = cur.orderByNum;
  for (const w of list) {
    const div = document.createElement('div');
    div.className = 'mword';
    div.innerHTML = `<div class="mword-head"><div class="mword-top"><span class="mword-answer">${esc(w.answer)}</span><span class="mword-hanja">${esc(w.hanja)}</span></div></div>`
      + `<p class="mword-hint">${esc(w.hint)}</p>`
      + `<p class="mword-ex">예) ${esc(w.example)}</p>`;
    div.querySelector('.mword-head').appendChild(makeStarBtn(w.answer, 'small modal-star'));
    ui.modalWords.appendChild(div);
  }
  const nextStage = stages.find(s => s.id === cur.id + 1);
  if (nextStage) {
    ui.modalNext.textContent = '다음 스테이지 →';
    ui.modalNext.dataset.action = 'next';
  } else {
    ui.modalNext.textContent = '복습하러 가기';
    ui.modalNext.dataset.action = 'review';
  }
  ui.modal.classList.remove('hidden');
  document.body.classList.add('modal-open');
  ui.modalNext.focus({ preventScroll: true });
}

function closeModal() {
  modalOpen = false;
  ui.modal.classList.add('hidden');
  document.body.classList.remove('modal-open');
  if (activeTab === 'puzzle') { startTimer(); updateTimerDisplay(); }
}

/* ───────────────────── 스테이지 불러오기 ───────────────────── */
function loadStage(sid) {
  if (cur) pauseTimer();
  const st = stages.find(s => s.id === sid) || stages[0];
  cur = st;
  S.stage = cur.id;
  save();
  wrongKeys = new Set();
  padState = {};
  resetInput();
  ui.clueList.open = false;
  let w0 = cur.orderByNum.find(w => w.cells.some(k => !board()[k]));
  if (!w0) w0 = cur.orderByNum[0];
  sel.wi = w0.idx;
  sel.cellKey = w0.cells.find(k => !board()[k]) || w0.cells[0];
  lastDir = w0.dir;
  timerObj(cur.id);
  renderStageStrip();
  renderAll();
  updateReviewBadge();
  window.scrollTo({ top: 0 });
  if (activeTab === 'puzzle' && !isCleared(cur.id)) startTimer();
  updateTimerDisplay();
}

/* ───────────────────── 복습 탭 ───────────────────── */
function reviewList(filter) {
  let src;
  if (filter === 'again') src = Array.from(new Set([...S.wrongWords, ...S.hintWords, ...S.bookmarkedWords]));
  else if (filter === 'bookmark') src = Array.from(new Set(S.bookmarkedWords));
  else if (filter === 'wronghint') src = Array.from(new Set([...S.wrongWords, ...S.hintWords]));
  else src = Array.from(new Set(S.clearedWords));
  const list = src.map(a => META.get(a)).filter(Boolean);
  list.sort((a, b) => a.stageId - b.stageId || a.num - b.num);
  return list;
}

function updateReviewBadge() {
  const n = reviewList('again').length;
  if (n > 0) {
    ui.reviewBadge.textContent = String(n);
    ui.reviewBadge.classList.remove('hidden');
  } else {
    ui.reviewBadge.classList.add('hidden');
  }
}

function resetQuiz() {
  quiz = { word: null, options: [], chosen: null, asked: 0, correct: 0, filter: null };
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function newQuizQuestion(list, filter) {
  quiz.filter = filter;
  if (!list.length) { quiz.word = null; quiz.options = []; quiz.chosen = null; return; }
  let pick = list[Math.floor(Math.random() * list.length)];
  if (list.length > 1 && quiz.word && pick.answer === quiz.word.answer) {
    const i = list.findIndex(m => m.answer === quiz.word.answer);
    pick = list[(i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length];
  }
  // 오답 보기: 선택한 필터의 성어를 먼저 쓰고, 4개가 안 되면 전체 사자성어 풀에서 채운다
  const fromFilter = shuffleInPlace(list.filter(m => m.answer !== pick.answer).slice());
  const used = new Set([pick.answer].concat(fromFilter.map(m => m.answer)));
  const fromAll = shuffleInPlace(Array.from(META.values()).filter(m => !used.has(m.answer)));
  const others = fromFilter.concat(fromAll).slice(0, 3);
  const opts = shuffleInPlace([pick.answer].concat(others.map(m => m.answer)));
  quiz.word = pick;
  quiz.options = opts;
  quiz.chosen = null;
}

function renderReview() {
  if (!cur) return;
  const again = reviewList('again');
  const checked = reviewList('bookmark');
  const cleared = reviewList('cleared');
  ui.reviewSummary.textContent = `다시 볼 것 ${again.length}개 · 체크 ${checked.length}개 · 배운 것 ${cleared.length}개`;
  $$('.seg-btn', ui.reviewFilterSeg).forEach(b => b.classList.toggle('active', b.dataset.filter === S.review.filter));
  $$('.seg-btn', ui.reviewModeSeg).forEach(b => b.classList.toggle('active', b.dataset.mode === S.review.mode));
  const filter = S.review.filter;
  const list = reviewList(filter);
  if (S.review.mode === 'card') {
    renderCards(list, filter);
  } else {
    // 풀고 있는 문제는 오답 자동 기록·체크 해제로 목록이 바뀌어도 피드백이 보이도록 그대로 둔다
    if (!quiz.word || quiz.filter !== filter) {
      if (quiz.filter !== filter) { quiz.asked = 0; quiz.correct = 0; }
      newQuizQuestion(list, filter);
    }
    renderQuiz(list, filter);
  }
}

function emptyStateHtml(filter) {
  if (filter === 'again') {
    return `<div class="empty-state"><strong>아직 다시 볼 사자성어가 없어요</strong>퍼즐을 풀다가 <b>한 글자 힌트</b>를 쓰거나, <b>정답 확인</b>에서 틀리거나, <b>☆ 저장</b>을 누른 사자성어가 생기면 여기에 모여요.</div>`;
  }
  if (filter === 'bookmark') {
    return `<div class="empty-state"><strong>아직 체크한 사자성어가 없어요</strong>힌트 카드·클리어 정리·복습 카드·뜻 맞추기에서 <b>☆ 저장</b>을 누르면 기억할 성어가 여기에 모여요.</div>`;
  }
  if (filter === 'wronghint') {
    return `<div class="empty-state"><strong>틀리거나 힌트를 쓴 사자성어가 없어요</strong>퍼즐에서 <b>한 글자 힌트</b>를 쓰거나 <b>정답 확인</b>·<b>뜻 맞추기</b>에서 틀리면 여기에 모여요.</div>`;
  }
  return `<div class="empty-state"><strong>아직 배운 사자성어가 없어요</strong>스테이지를 클리어하면 그 스테이지의 사자성어가 여기에 모여요.</div>`;
}

function renderCards(list, filter) {
  const body = ui.reviewBody;
  body.innerHTML = '';
  if (!list.length) { body.innerHTML = emptyStateHtml(filter); return; }
  const wrap = document.createElement('div');
  wrap.className = 'card-list';
  for (const m of list) {
    const card = document.createElement('div');
    card.className = 'flip-card' + (flippedWords.has(m.answer) ? ' flipped' : '');
    card.dataset.word = m.answer;
    const tap = document.createElement('button');
    tap.type = 'button';
    tap.className = 'flip-tap';
    tap.setAttribute('aria-label', `스테이지 ${m.stageId} ${m.hint} — 눌러서 답 보기`);
    const tags = [`<span class="tag stage">스테이지 ${m.stageId}</span>`];
    if (isBookmarked(m.answer)) tags.push('<span class="tag check">★ 체크</span>');
    if (S.wrongWords.includes(m.answer)) tags.push('<span class="tag wrong">오답</span>');
    if (S.hintWords.includes(m.answer)) tags.push('<span class="tag hint">힌트</span>');
    if (S.clearedWords.includes(m.answer)) tags.push('<span class="tag ok">클리어</span>');
    tap.innerHTML = `<div class="flip-inner">
      <div class="flip-face flip-front">
        <div class="card-tags">${tags.join('')}</div>
        <p class="card-hint">${esc(m.hint)}</p>
        <p class="card-flip-tip">눌러서 답 보기</p>
      </div>
      <div class="flip-face flip-back">
        <div class="card-answer-row"><span class="card-answer">${esc(m.answer)}</span><span class="card-hanja">${esc(m.hanja)}</span></div>
        <p class="card-detail hint-line">${esc(m.hint)}</p>
        <p class="card-detail">${esc(m.example)}</p>
      </div>
    </div>`;
    tap.addEventListener('click', () => {
      card.classList.toggle('flipped');
      if (card.classList.contains('flipped')) flippedWords.add(m.answer);
      else flippedWords.delete(m.answer);
    });
    card.appendChild(tap);
    card.appendChild(makeStarBtn(m.answer, 'card-star'));
    wrap.appendChild(card);
  }
  body.appendChild(wrap);
}

function renderQuiz(list, filter) {
  const body = ui.reviewBody;
  body.innerHTML = '';
  if (!quiz.word) { body.innerHTML = emptyStateHtml(filter); return; }
  const w = quiz.word;
  const chosen = quiz.chosen;
  const box = document.createElement('div');
  box.className = 'quiz-box';
  let html = `<p class="quiz-progress">푼 문제 ${quiz.asked} · 맞힌 사자성어 ${quiz.correct}</p>`
    + `<p class="quiz-hint">${esc(w.hint)}</p>`
    + (S.settings.hanja ? `<span class="quiz-hanja">${esc(w.hanja)}</span>` : '')
    + '<div class="quiz-options">';
  for (const opt of quiz.options) {
    let cls = 'quiz-opt';
    if (chosen) {
      if (opt === w.answer) cls += ' correct';
      else if (opt === chosen) cls += ' wrong';
    }
    html += `<button type="button" class="${cls}" data-opt="${esc(opt)}" ${chosen ? 'disabled' : ''}>${esc(opt)}</button>`;
  }
  html += '</div>';
  if (chosen) {
    const ok = chosen === w.answer;
    html += `<div class="quiz-feedback">${ok ? '<strong>정답이에요!</strong>' : '<strong>아쉬워요.</strong>'} <strong>${esc(w.answer)}</strong> <span class="quiz-hanja">${esc(w.hanja)}</span><span class="qf-ex">${esc(w.hint)} — ${esc(w.example)}</span></div>`
      + '<div class="quiz-act-row"></div>';
  }
  box.innerHTML = html;
  const actRow = box.querySelector('.quiz-act-row');
  if (actRow) {
    actRow.appendChild(makeStarBtn(w.answer, 'quiz-star'));
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'act-btn primary quiz-next';
    nextBtn.id = 'quizNext';
    nextBtn.textContent = '다음 문제 →';
    nextBtn.addEventListener('click', () => {
      const fl = reviewList(S.review.filter);
      newQuizQuestion(fl, S.review.filter);
      renderReview();
    });
    actRow.appendChild(nextBtn);
  }
  $$('.quiz-opt', box).forEach(b => b.addEventListener('click', () => onQuizChoose(b.dataset.opt)));
  body.appendChild(box);
}

function onQuizChoose(ans) {
  if (!quiz.word || quiz.chosen) return;
  quiz.chosen = ans;
  quiz.asked += 1;
  if (ans === quiz.word.answer) {
    quiz.correct += 1;
  } else {
    addUnique(S.wrongWords, quiz.word.answer);
  }
  save();
  updateReviewBadge();
  renderReview();
}

/* ───────────────────── 탭 전환 ───────────────────── */
function switchTab(tab) {
  if (tab === activeTab) return;
  activeTab = tab;
  const isPuzzle = tab === 'puzzle';
  ui.tabPuzzle.classList.toggle('active', isPuzzle);
  ui.tabReview.classList.toggle('active', !isPuzzle);
  ui.tabPuzzle.setAttribute('aria-selected', isPuzzle ? 'true' : 'false');
  ui.tabReview.setAttribute('aria-selected', !isPuzzle ? 'true' : 'false');
  ui.puzzlePanel.classList.toggle('hidden', !isPuzzle);
  ui.reviewPanel.classList.toggle('hidden', isPuzzle);
  ui.inputArea.classList.toggle('hidden', !isPuzzle);
  if (isPuzzle) {
    startTimer();
    updateTimerDisplay();
    renderAll();
  } else {
    pauseTimer();
    renderReview();
  }
  window.scrollTo({ top: 0 });
}

/* ───────────────────── 이벤트 연결 ───────────────────── */
function bindEvents() {
  ui.tabPuzzle.addEventListener('click', () => switchTab('puzzle'));
  ui.tabReview.addEventListener('click', () => switchTab('review'));

  ui.hanjaToggle.addEventListener('click', () => {
    S.settings.hanja = !S.settings.hanja;
    save();
    updateStatusRow();
    renderClueCard();
    renderClueList();
    if (activeTab === 'review') renderReview();
  });

  $$('.seg-btn', ui.modeSeg).forEach(b => b.addEventListener('click', () => {
    S.settings.mode = b.dataset.mode;
    save();
    resetInput();
    renderInputArea();
    renderClueCard();
    focusInputIfType();
  }));

  ui.wordInput.addEventListener('compositionstart', () => { composing = true; });
  ui.wordInput.addEventListener('compositionend', () => { composing = false; processTypeInput(); });
  ui.wordInput.addEventListener('input', () => { if (!composing) processTypeInput(); });
  ui.wordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); ui.wordInput.blur(); }
  });

  ui.pickBack.addEventListener('click', onPadBack);
  ui.btnHintCell.addEventListener('click', onHintCell);
  ui.btnCheck.addEventListener('click', onCheck);
  ui.btnClearWord.addEventListener('click', onClearWord);
  ui.btnResetStage.addEventListener('click', onResetStage);

  ui.reviewFilterSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    if (S.review.filter === b.dataset.filter) return;
    S.review.filter = b.dataset.filter;
    save();
    resetQuiz();
    renderReview();
  });
  ui.reviewModeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    if (S.review.mode === b.dataset.mode) return;
    S.review.mode = b.dataset.mode;
    if (S.review.mode === 'quiz') resetQuiz();
    save();
    renderReview();
  });

  ui.modalClose.addEventListener('click', closeModal);
  ui.modalBackdrop.addEventListener('click', closeModal);
  ui.modalNext.addEventListener('click', () => {
    const action = ui.modalNext.dataset.action;
    closeModal();
    if (action === 'next') {
      loadStage(cur.id + 1);
    } else {
      switchTab('review');
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseTimer();
    else if (activeTab === 'puzzle') { startTimer(); updateTimerDisplay(); }
  });
  window.addEventListener('pagehide', () => { pauseTimer(); save(); });

  setInterval(() => {
    if (activeTab === 'puzzle' && !document.hidden) updateTimerDisplay();
  }, 500);
}

/* ───────────────────── 시작 ───────────────────── */
async function init() {
  let data;
  try {
    const res = await fetch('./data/puzzles.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    data = await res.json();
  } catch (err) {
    ui.stageSub.textContent = '퍼즐 데이터를 불러오지 못했어요. 새로고침해 주세요.';
    return;
  }
  buildData(data);
  bindEvents();
  const validStage = stages.some(s => s.id === S.stage) ? S.stage : stages[0].id;
  loadStage(validStage);
  if (!S.introSeen) {
    S.introSeen = true;
    save();
    setTimeout(() => toast('칸을 누르고 사자성어 4글자를 입력하세요. 교차 칸을 다시 누르면 가로↔세로가 바뀌어요.', 4500), 500);
  }

  if ('serviceWorker' in navigator) {
    const register = () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* 오프라인 캐시는 선택 사항 */ });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
})();
