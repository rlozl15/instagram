// 게시물이 열리는 순서를 정하는 순수 함수 모음. 화면과 서버를 모른다.

export const BEFORE = ['b2', 'b1'];
export const MOVABLE = ['f4', 'f5', 'f6'];
export const AFTER = ['f1', 'lk'];
const LATE_ORDER = ['f5', 'f6', 'f4'];

// 점심 뒤 스토리가 올라오고 새 게시글이 올라올 때까지
const HEAD_START = 2 * 60000;

// 피드에 보이는 아이디. 조종 페이지에서 바꿀 수 있다.
export const DEFAULT_NAMES = { star: 'yellny', guest: 'hannah', host: 'angie' };

export const DEFAULT_CONFIG = { villageAt: '14:20', minutes: 10 };

export const newState = () => ({
  started: false,
  step: 0, // 조종 버튼이 실행된 횟수. 두 번 눌림을 막는 데 쓴다.
  feed: [], // 열린 순서대로
  openedAt: {},
  solvedAt: {}, // 댓글로 맞힌 시각
  arrivedAt: {}, // 쫓아가 도착한 시각
  lunch: 'before', // before | on | done
  deferred: [], // 빌리지 뒤로 미룬 곳
  resting: false,
  story: null, // {id, at}
  pending: null, // {at} 스토리 뒤에 새 글이 올라올 시각
  doneAt: null,
});

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// 휴대폰 시간대와 상관없이 한국 시각으로 계산한다.
export const seoulMinutes = (now) => ((now / 60000 + 9 * 60) % 1440 + 1440) % 1440;

const slack = (now, config) => toMinutes(config.villageAt) - seoulMinutes(now);

export const current = (s) => s.feed.find((id) => !s.solvedAt[id]) ?? null;

// 한 장소에 걸릴 시간. 기본값에서 시작해 실제로 맞히고 쫓아간 시간을 섞는다.
export function pace(s, config) {
  const seen = ['b2', ...MOVABLE]
    .filter((id) => s.arrivedAt[id] && s.openedAt[id])
    .map((id) => Math.min(25, Math.max(3, (s.arrivedAt[id] - s.openedAt[id]) / 60000)));
  return (config.minutes + seen.reduce((a, b) => a + b, 0)) / (seen.length + 1);
}

export function phase(s) {
  if (!s.started) return 'waiting';
  if (s.doneAt) return 'done';
  if (current(s)) return 'guessing';
  if (s.arrivedAt.lk) return 'code';
  if (s.lunch === 'on') return 'lunch';
  if (s.pending) return 'soon';
  if (s.resting) return 'rest';
  return 'chasing';
}

export const villageDue = (s, now, config) => s.started && !s.openedAt.v && slack(now, config) <= 0;

function open(s, id, now) {
  s.feed.push(id);
  s.openedAt[id] = now;
  s.resting = false;
  s.pending = null;
  if (id === 'v') s.lunch = 'done';
}

function defer(s, id) {
  s.feed = s.feed.filter((x) => x !== id);
  delete s.openedAt[id];
  s.deferred = [...s.deferred.filter((x) => x !== id), id];
}

function next(s, now, config) {
  const todo = (id) => !s.solvedAt[id];
  if (!s.openedAt.v) {
    const left = slack(now, config);
    if (left <= 0) return 'v';
    const fixed = BEFORE.find(todo);
    if (fixed) return fixed;
    if (s.lunch !== 'done') return null;
    const candidates = MOVABLE.filter((id) => todo(id) && !s.deferred.includes(id));
    if (candidates.length === 0) {
      if (s.deferred.length === 0 && left >= pace(s, config)) return 'rest';
      return 'v';
    }
    return left < pace(s, config) ? 'v' : candidates[0];
  }
  // 빌리지 뒤에 다시 미룬 곳은 남은 이동 장소 중 맨 마지막으로 보낸다.
  const late = LATE_ORDER.filter((id) => todo(id));
  late.sort((a, b) => (s.last === a) - (s.last === b));
  return [...BEFORE.filter(todo), ...late, ...AFTER.filter(todo)][0] ?? null;
}

// 조종 버튼 하나로 게임을 한 걸음 진행한다. 아직 못 맞혀서 할 일이 없으면 null.
// 일어난 일: {type: 'start'|'open'|'resume'|'rush'|'rest'|'dm', id}
export function press(s, now, config) {
  const event = decide(s, now, config);
  if (event) s.step += 1;
  return event;
}

function decide(s, now, config) {
  if (!s.started) {
    s.started = true;
    open(s, 'b2', now);
    return { type: 'start', id: 'b2' };
  }
  const cur = current(s);
  if (cur) return villageDue(s, now, config) ? rush(s, cur, now) : null;

  const last = s.feed.at(-1);
  if (s.arrivedAt.lk) return null;
  s.arrivedAt[last] ??= now;
  if (last === 'lk') return { type: 'dm', id: 'lk' };

  const wasLunch = s.lunch === 'on';
  if (wasLunch) {
    s.lunch = 'done';
    s.story = { id: 'resume', at: now };
    // 기다리다 빌리지 갈 시각을 넘기게 되면 스토리와 글을 함께 올린다.
    if (slack(now, config) * 60000 >= HEAD_START) {
      s.pending = { at: now + HEAD_START };
      return { type: 'resume' };
    }
  }
  let id = next(s, now, config);
  if (id === 'rest') {
    if (!s.resting) {
      s.resting = true;
      s.story = { id: 'rest', at: now };
      return { type: 'rest' };
    }
    id = 'v'; // 쉬는 중에 다시 누르면 기다리지 않고 연다.
  }
  open(s, id, now);
  return { type: wasLunch ? 'resume' : 'open', id };
}

// 예약된 글의 시각이 되었으면 올린다. 여러 번 불러도 한 번만 올라간다.
export function settle(s, now, config) {
  if (!s.pending || now < s.pending.at) return null;
  const { at } = s.pending;
  const id = next(s, at, config);
  open(s, id, at);
  s.step += 1;
  return { type: 'open', id };
}

// 테스트 모드: 시각과 상관없이 정해진 순서로, 맞히면 잠시 뒤 저절로 다음 글이 올라온다.
const TRIAL_ORDER = [...BEFORE, 'f4', 'f5', 'v', 'f6', ...AFTER];
const TRIAL_WAIT = 2000; // 토끼의 답글을 읽을 시간
const TRIAL_LUNCH = 10000; // 점심 스토리를 볼 시간
const TRIAL_HEAD_START = 5000; // 추격 스토리 뒤 새 글까지

export function startTrial(now) {
  const s = { ...newState(), started: true };
  open(s, TRIAL_ORDER[0], now);
  return s;
}

// 맞힌 순간 다음 글을 예약하고, 때가 되면 올린다. 바뀐 것이 있으면 true.
export function stepTrial(s, now) {
  if (current(s) || s.arrivedAt.lk) return false;
  if (!s.pending) {
    s.pending = { at: now + (s.lunch === 'on' ? TRIAL_LUNCH : TRIAL_WAIT) };
    return true;
  }
  if (now < s.pending.at) return false;
  s.arrivedAt[s.feed.at(-1)] ??= now;
  s.step += 1;
  if (s.lunch === 'on') {
    s.lunch = 'done';
    s.story = { id: 'resume', at: now };
    s.pending = { at: now + TRIAL_HEAD_START };
    return true;
  }
  s.pending = null;
  const id = TRIAL_ORDER[s.feed.length];
  if (id) open(s, id, now);
  return true;
}

function rush(s, cur, now) {
  if (cur) defer(s, cur);
  open(s, 'v', now);
  s.story = { id: 'rush', at: now };
  return { type: 'rush', id: 'v' };
}

export function solve(s, id, now) {
  if (!s.started || current(s) !== id) return false;
  s.solvedAt[id] = now;
  if (id === 'b1' && s.lunch === 'before' && !s.openedAt.v) {
    s.lunch = 'on';
    s.story = { id: 'lunch', at: now };
  }
  return true;
}

// 자동 순서가 맞지 않을 때 쓰는 비상 명령. 실행하지 않았으면 null.
export function override(s, type, now) {
  if (!s.started || s.doneAt) return null;
  const cur = current(s);
  let event = null;
  if (type === 'village' && !s.openedAt.v) {
    const last = s.feed.at(-1);
    if (!cur && last) s.arrivedAt[last] ??= now;
    event = rush(s, cur, now);
  }
  if (type === 'defer' && MOVABLE.includes(cur)) {
    defer(s, cur);
    s.last = cur;
    event = { type: 'defer', id: cur };
  }
  if (type === 'pass' && cur) {
    const { lunch } = s;
    solve(s, cur, now);
    event = { type: 'pass', id: cur, lunch: s.lunch !== lunch };
  }
  if (event) s.step += 1;
  return event;
}

export function finish(s, now) {
  if (!s.arrivedAt.lk || s.doneAt) return false;
  s.doneAt = now;
  return true;
}
