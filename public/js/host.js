// 내 피드 아래에만 보이는 진행 버튼. 옆에서 봐도 괜찮게 다음 장소 이름은 적지 않는다.
import { h } from './dom.js';
import { call, clock, hold, nextEvent, phase, REST, sentMessage } from './remote.js';

const NOW = {
  waiting: '아직 시작 전',
  guessing: '장소를 맞히는 중',
  chasing: '맞혔어요. 쫓아가는 중',
  lunch: '점심시간',
  rest: '토끼가 쉬는 중',
  code: '비밀번호를 누르는 중',
  done: '게임이 끝났어요',
};
const LABELS = {
  start: '게임 시작',
  open: '도착함 → 다음 게시글',
  resume: '점심 끝 → 추격 시작',
  rush: '빌리지로 보내기',
  rest: '도착함 → 쉬는 스토리',
  dm: '도착함 → 사물함 메시지',
};

export function createBar(root, { getGame, apply, sync }) {
  let busy = false;
  let restUntil = 0;
  let message = '';
  const text = h('p', { role: 'status' });
  const go = h('button', { class: 'go', onclick: run });
  root.append(text, h('div', { class: 'row' }, go, h('a', { href: '/control' }, '조종')));

  function draw() {
    const game = getGame();
    if (!game) return;
    if (game.trial) {
      text.textContent = message || '테스트 모드. 맞히면 다음 글이 저절로 올라와요';
      go.textContent = '테스트 끝내고 실제 게임으로';
      go.disabled = busy;
      return;
    }
    const now = phase(game.state);
    const event = nextEvent(game);
    text.textContent = message || (now === 'soon' ? `${clock(game.state.pending.at)}에 새 게시글이 올라가요` : NOW[now]);
    go.textContent = !event ? (now === 'guessing' ? '맞히면 켜져요' : '끝') : now === 'soon' ? '기다리지 않고 바로 올리기' : now === 'rest' ? '빌리지 열기' : LABELS[event.type];
    go.disabled = busy || Date.now() < restUntil || !event;
    hold(game, sync);
  }

  async function run() {
    if (busy || Date.now() < restUntil) return;
    busy = true;
    message = '보내는 중';
    draw();
    try {
      const ending = getGame().trial;
      const result = await call(ending ? { trial: false } : { command: 'next', step: getGame().state.step });
      message = ending ? '테스트를 끝냈어요' : sentMessage(result.push);
      busy = false;
      restUntil = Date.now() + REST;
      setTimeout(draw, REST);
      apply(result);
    } catch (error) {
      message = error instanceof TypeError ? '신호가 끊겼어요. 확인하고 다시 눌러 주세요.' : error.message;
      if (error.stale) sync();
    }
    busy = false;
    draw();
    setTimeout(() => { message = ''; draw(); }, 5000);
  }

  return { draw };
}
