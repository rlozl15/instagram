// 조종 없는 미리보기. 서버 대신 이 화면 안에서 같은 순서 규칙을 돌리고, 시계는 가짜로 흐른다.
import { createApp } from './js/app.js';
import { h } from './js/dom.js';
import { current, DEFAULT_CONFIG, DEFAULT_NAMES, finish, newState, override, phase, press, settle } from './js/engine.js';
import { askHint, leaveWords, like, newTalk, writeComment } from './js/talk.js';
import { fullTime } from './js/time.js';

const SPEEDS = {
  빠름: { minutes: 6, lunchEnd: '13:40' },
  보통: { minutes: 15, lunchEnd: '13:40' },
  느림: { minutes: 20, lunchEnd: '13:50' },
  '점심 늦음': { minutes: 15, lunchEnd: '14:15' },
};
const NAMES = { b2: '지하 2층', b1: '지하 1층', f4: '4층 핫도그', f5: '치이카와', v: '빌리지', f6: '6층 책', f1: '1층 폭포', lk: '사물함' };
const LABELS = {
  guessing: '정답 맞힌 것으로 하기',
  chasing: '도착함 → 다음 게시글',
  lunch: '점심 끝 → 추격 시작',
  soon: '2분 뒤 → 새 게시글',
  rest: '2시 20분 → 빌리지 열기',
  code: '비밀번호를 눌러 보세요',
  done: '끝까지 다 봤어요',
};

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const at = (hhmm) => Date.parse(`${today}T${hhmm}:00+09:00`);
const config = { ...DEFAULT_CONFIG, names: DEFAULT_NAMES, locker: '○○' };

let speed = '보통';
let gameId = 0;
let clock;
let nextDay = false; // 다음 날 다시 열어 본 화면
let rev = 0;
let state;
let talk;

const shown = () => clock + (nextDay ? 24 * 3600000 : 0);
const view = () => ({ gameId: `preview-${gameId}`, rev: (rev += 1), state: structuredClone(state), comments: structuredClone(talk.comments), hints: { ...talk.hints }, likes: { ...talk.likes }, config });
const user = { role: 'star' };
const link = {
  async comment(comment) {
    const before = current(state);
    writeComment({ state, ...talk }, comment, clock);
    if (current(state) !== before) clock += (SPEEDS[speed].minutes * 60000) / 3;
    drawBar();
    return view();
  },
  async hint(post, used) {
    askHint({ state, ...talk }, post, used, clock);
    return view();
  },
  async like(post, on) {
    const game = { state, ...talk };
    like(game, post, user.role, on);
    talk.likes = game.likes;
    return view();
  },
  async done() {
    finish(state, clock);
    drawBar();
    return view();
  },
};

const app = createApp(document.getElementById('app'), link, { user, now: shown });

function forward() {
  const now = phase(state);
  if (now === 'guessing') {
    clock += (SPEEDS[speed].minutes * 60000) / 3;
    override(state, 'pass', clock);
  } else if (now === 'soon') {
    clock = state.pending.at;
    settle(state, clock, config);
  } else {
    if (now === 'lunch') clock = Math.max(clock, at(SPEEDS[speed].lunchEnd));
    else if (now === 'rest') clock = Math.max(clock, at('14:20'));
    else clock += (SPEEDS[speed].minutes * 60000) * (2 / 3);
    press(state, clock, config);
    leaveWords({ state, ...talk }, clock);
  }
  app.apply(view());
  drawBar();
}

function restart() {
  gameId = Date.now();
  clock = at('12:30');
  state = newState();
  talk = newTalk();
  nextDay = false;
  press(state, clock, config);
  app.closeSheet();
  app.apply(view());
  window.scrollTo(0, 0);
  drawBar();
}

function drawBar() {
  const now = phase(state);
  const place = NAMES[current(state) ?? state.feed.at(-1)];
  document.getElementById('bar').replaceChildren(
    h('p', {}, `미리보기 · ${fullTime(shown())} · ${place}`),
    h('button', { class: 'go', disabled: now === 'code' || now === 'done', onclick: forward }, LABELS[now]),
    h('div', { class: 'row' },
      Object.keys(SPEEDS).map((name) => h('button', { 'aria-pressed': String(name === speed), onclick: () => { speed = name; restart(); } }, name)),
      h('button', { onclick: restart }, '처음부터')),
    h('div', { class: 'row' }, Object.entries(DEFAULT_NAMES).map(([role, name]) =>
      h('button', { 'aria-pressed': String(role === user.role), onclick: () => { user.role = role; app.closeSheet(); app.render(); drawBar(); } }, `${name} 화면`)),
      h('button', { 'aria-pressed': String(nextDay), onclick: () => { nextDay = !nextDay; app.closeSheet(); app.render(); drawBar(); } }, '다음 날')),
  );
}

restart();
