// 게임 문서를 읽고 쓰는 곳. 점심 뒤 예약된 글도 여기서 제시각에 올린다.
import { newGame, notice, runDue } from './game.js';
import { pushToAll } from './push.js';
import { load, update } from './store.js';

// 무료 저장소는 한 달에 읽을 수 있는 횟수가 정해져 있어, 여러 휴대폰이 읽은 결과를 잠깐 함께 쓴다.
const FRESH = { playing: 5000, idle: 30000 };
const freshFor = ({ state }) => (state.started && !state.doneAt ? FRESH.playing : FRESH.idle);

export const updateGame = (change) => update('game', newGame(), (game) => {
  const next = change(game);
  return next === game ? game : { ...next, rev: (game.rev ?? 0) + 1 };
});

export async function loadSettled() {
  const game = await load('game', newGame(), freshFor);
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

// 예약 시각까지 기다렸다가 올린다. 조종하는 휴대폰이 꺼져도 서버에서 끝까지 실행된다.
export async function holdUntilDue(longest = 150000) {
  const { state } = await load('game', newGame());
  if (state.pending) {
    const ms = Math.min(longest, Math.max(0, state.pending.at - Date.now()));
    await new Promise((done) => setTimeout(done, ms + 50));
  }
  return loadSettled();
}
