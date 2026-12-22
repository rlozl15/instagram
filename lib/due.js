// 점심 뒤 예약된 글을 제시각에 올린다. 상태를 읽는 쪽이 부르고, 가장 먼저 저장한 요청만 알림을 보낸다.
import { newGame, notice, runDue } from './game.js';
import { pushToAll } from './push.js';
import { load, update } from './store.js';

export async function loadSettled() {
  const game = await load('game', newGame());
  if (!runDue(game, Date.now()).event) return game;
  let event = null;
  const settled = await update('game', newGame(), (g) => {
    const result = runDue(g, Date.now());
    event = result.event;
    return result.game;
  });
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
