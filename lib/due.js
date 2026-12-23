// 게임 문서를 읽고 쓰는 곳. 점심 뒤 예약된 글도 여기서 제시각에 올린다.
import { lunchEvent, newGame, newTrial, notice, runDue, runTrial, switchTrial, trialEvent } from './game.js';
import { pushToAll } from './push.js';
import { load, update } from './store.js';

// 무료 저장소는 한 달에 읽을 수 있는 횟수가 정해져 있어, 여러 휴대폰이 읽은 결과를 잠깐 함께 쓴다.
const FRESH = { playing: 5000, idle: 30000 };
const freshFor = ({ state }) => (state.started && !state.doneAt ? FRESH.playing : FRESH.idle);

const updateDoc = (name, change) => update(name, newGame(), (game) => {
  const next = change(game);
  return next === game ? game : { ...next, rev: (game.rev ?? 0) + 1 };
});

export const updateGame = (change) => updateDoc('game', change);

// fresh면 잠깐 기억해 둔 값을 쓰지 않고 저장소에서 바로 읽는다.
export async function loadSettled(fresh = false) {
  const game = await load('game', newGame(), fresh ? undefined : freshFor);
  if (!runDue(game, Date.now()).event) return game;
  let event = null;
  const settled = await updateGame((g) => {
    const result = runDue(g, Date.now());
    event = result.event;
    return result.game;
  });
  // 가장 먼저 저장한 요청만 알림을 보낸다.
  if (event) await pushToAll(notice(event)).catch(() => {});
  return settled;
}

// ---------- 테스트 모드: 켜져 있는 동안 주인공만 빼고 따로 저장한 게임을 본다 ----------
const TESTERS = ['guest', 'host'];

// 테스트 알림은 테스트 게임을 보는 두 사람에게만 보낸다. 주인공이 미리 알면 안 된다.
const tellTesters = (event) => event && pushToAll(notice(event), TESTERS).catch(() => {});

async function updateTrial(change) {
  let event = null;
  const trial = await updateDoc('trial', (before) => {
    const after = runTrial(change(before), Date.now());
    event = trialEvent(before, after);
    return after;
  });
  await tellTesters(event);
  return trial;
}

export async function setTrial(on) {
  const now = Date.now();
  if (on) {
    const { config } = switchTrial(await load('game', newGame()), true);
    await update('trial', null, () => newTrial(config, now));
  }
  const game = await updateGame((g) => switchTrial(g, on));
  if (on) await tellTesters({ type: 'open', id: (await load('trial')).state.feed[0] });
  return game;
}

export async function loadFor(role, fresh = false) {
  const game = await loadSettled(fresh);
  if (!TESTERS.includes(role) || !game.trialOn) return game;
  const trial = await load('trial', newGame(), () => (fresh ? 0 : 1000));
  return runTrial(trial, Date.now()) === trial ? trial : updateTrial((t) => t);
}

export async function updateFor(role, change) {
  const { trialOn } = TESTERS.includes(role) ? await load('game', newGame()) : {};
  if (trialOn) return updateTrial(change);
  let event = null;
  const game = await updateGame((before) => {
    const after = change(before);
    event = lunchEvent(before, after);
    return after;
  });
  if (event) await pushToAll(notice(event)).catch(() => {});
  return game;
}

// 맞힌 뒤 화면을 잠가도 다음 글이 올라오고 알림이 가도록 서버가 기다렸다가 올린다.
export async function holdTrial(role) {
  let game = await loadFor(role, true);
  // 점심 때는 추격 스토리와 다음 글이 차례로 올라온다.
  for (let i = 0; i < 3 && game.trial && game.state.pending; i += 1) {
    const ms = Math.min(12000, Math.max(0, game.state.pending.at - Date.now()));
    await new Promise((done) => setTimeout(done, ms + 50));
    game = await loadFor(role, true);
  }
  return game;
}

// 예약 시각까지 기다렸다가 올린다. 조종하는 휴대폰이 꺼져도 서버에서 끝까지 실행된다.
export async function holdUntilDue(longest = 150000) {
  const { state } = await load('game', newGame());
  if (state.pending) {
    const ms = Math.min(longest, Math.max(0, state.pending.at - Date.now()));
    await new Promise((done) => setTimeout(done, ms + 50));
  }
  return loadSettled();
}
