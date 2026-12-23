// 조종 페이지와 내 피드가 함께 쓰는 것: 조종 열쇠, 서버 호출, 지금 누르면 생길 일
import { current, phase, press } from './engine.js';

export const NAMES = { b2: '지하 2층 입구', b1: '지하 1층 태국 음식', f4: '4층 핫도그', f5: '치이카와', v: '크리스마스 빌리지', f6: '6층 책', f1: '1층 폭포', lk: '지하 1층 사물함' };
export const clock = (at) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' }).format(at);

// 연달아 눌러 두 단계가 한꺼번에 넘어가지 않게, 진행한 뒤 버튼을 잠그는 시간
export const REST = 3000;

let key = '';
try { key = localStorage.getItem('control-key') ?? ''; } catch { /* 저장 못 하면 매번 입력한다 */ }

export const getKey = () => key;
export function setKey(value) {
  key = value;
  try { localStorage.setItem('control-key', value); } catch { /* 저장 못 하면 매번 입력한다 */ }
}

export async function call(body, query = '') {
  const response = await fetch(`/api/control${query}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-control-key': key, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (response.status === 401) throw Object.assign(new Error('열쇠가 맞지 않아요.'), { locked: true });
  if (response.status === 409) throw Object.assign(new Error('그사이 상태가 바뀌었어요. 화면을 새로 맞췄으니 확인하고 다시 눌러 주세요.'), { stale: true });
  if (!response.ok) throw new Error('서버가 답하지 않아요. 잠시 뒤 다시 눌러 주세요.');
  return response.json();
}

// 2분 뒤 글을 서버에 맡긴다. 맡긴 뒤에는 이 화면이 꺼져도 올라간다.
let held = 0;
export function hold(game, done) {
  const due = game.state.pending?.at;
  if (!due || due === held) return;
  held = due;
  call({ command: 'wait' }).then(done, () => { held = 0; });
}

export const nextEvent = (game) => press(structuredClone(game.state), Date.now(), game.config);

export function sentMessage(push, done = '올렸어요') {
  if (!push) return '됐어요.';
  if (push.off) return `${done}. 알림은 아직 설정되지 않았어요.`;
  return `${done}. 알림 ${push.sent}대${push.failed ? `, 실패 ${push.failed}대` : ''}`;
}

export const place = ({ state }) => NAMES[current(state) ?? state.feed.at(-1)];
export { phase };
