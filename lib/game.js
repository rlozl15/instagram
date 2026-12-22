import { finish, newState, override, DEFAULT_CONFIG, press, settle, solve } from '../public/js/engine.js';
import { DM, POSTS, STORIES } from '../public/js/content.js';

export const newGame = () => ({
  gameId: 1,
  state: newState(),
  config: { ...DEFAULT_CONFIG, locker: '', name: '' },
});

export class Conflict extends Error {}

export const COMMANDS = ['next', 'village', 'defer', 'pass', 'reset', 'ping'];

// step은 버튼을 누른 사람이 보고 있던 걸음 수. 다르면 이미 진행된 것이므로 거절한다.
export function runCommand(game, type, { step, now }) {
  if (type === 'reset') return { game: { ...game, gameId: game.gameId + 1, state: newState() }, event: null };
  if (type === 'ping') return { game, event: { type: 'ping' } };
  const state = structuredClone(game.state);
  if (step !== state.step) throw new Conflict('step');
  const event = type === 'next' ? press(state, now, game.config) : override(state, type, now);
  if (!event) throw new Conflict('nothing');
  return { game: { ...game, state }, event };
}

export function runDue(game, now) {
  const state = structuredClone(game.state);
  const event = settle(state, now, game.config);
  return { game: event ? { ...game, state } : game, event };
}

export function runPlay(game, { gameId, solved, done }, now) {
  if (gameId !== game.gameId) throw new Conflict('game');
  const state = structuredClone(game.state);
  if (solved) solve(state, solved, now);
  if (done) finish(state, now);
  return { ...game, state };
}

// 알림에 띄울 말. 장소를 알려 주지 않는 첫 줄만 쓴다.
export function notice(event) {
  if (!event) return null;
  const say = (body) => ({ title: 'urabbit', body });
  if (event.type === 'ping') return say('알림 잘 옴? 나 숨 쉬는 중');
  if (event.type === 'dm') return say(DM.found);
  if (event.type === 'rest') return say(STORIES.rest.lines[0]);
  if (event.type === 'resume') return say(STORIES.resume.lines[0]);
  if (event.type === 'start' || event.type === 'open' || event.type === 'rush') return say(POSTS[event.id].caption[0]);
  return null;
}

// 친구 화면에 보낼 내용. 사물함 번호는 마지막에 도착한 뒤에만 넣는다.
export const publicView = ({ gameId, state, config }) => ({
  gameId,
  state,
  config: { name: config.name, locker: state.arrivedAt.lk ? config.locker : '' },
});

// 잘못된 값은 버리고 올바른 설정만 돌려준다.
export function cleanConfig(input) {
  const config = {};
  if (typeof input.locker === 'string') config.locker = input.locker.trim().slice(0, 20);
  if (typeof input.name === 'string') config.name = input.name.trim().slice(0, 20);
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(input.villageAt)) config.villageAt = input.villageAt;
  if (Number.isInteger(input.minutes) && input.minutes >= 1 && input.minutes <= 60) config.minutes = input.minutes;
  return config;
}
