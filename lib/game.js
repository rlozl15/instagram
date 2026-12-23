import { finish, newState, override, DEFAULT_CONFIG, DEFAULT_NAMES, press, settle } from '../public/js/engine.js';
import { DM, POSTS, STORIES } from '../public/js/content.js';
import { askHint, leaveWords, like as setLike, MAX_TEXT, newTalk, writeComment } from '../public/js/talk.js';

export const newGame = () => ({
  gameId: 1,
  rev: 0, // 저장할 때마다 늘어난다. 휴대폰은 이 숫자가 바뀌었을 때만 새로 받는다.
  state: newState(),
  ...newTalk(),
  config: { ...DEFAULT_CONFIG, locker: '', names: { ...DEFAULT_NAMES } },
});

export class Conflict extends Error {}

export const COMMANDS = ['next', 'village', 'defer', 'pass', 'reset', 'ping'];

// step은 버튼을 누른 사람이 보고 있던 걸음 수. 다르면 이미 진행된 것이므로 거절한다.
export function runCommand(game, type, { step, now }) {
  if (type === 'reset') return { game: { ...game, gameId: game.gameId + 1, state: newState(), ...newTalk() }, event: null };
  if (type === 'ping') return { game, event: { type: 'ping' } };
  const next = structuredClone(game);
  if (step !== next.state.step) throw new Conflict('step');
  const event = type === 'next' ? press(next.state, now, next.config) : override(next.state, type, now);
  if (!event) throw new Conflict('nothing');
  leaveWords(next, now);
  return { game: next, event };
}

export function runDue(game, now) {
  const state = structuredClone(game.state);
  const event = settle(state, now, game.config);
  return { game: event ? { ...game, state } : game, event };
}

const isId = (value) => typeof value === 'string' && /^[a-z0-9-]{8,40}$/i.test(value);

// 올바른 댓글만 정리해서 돌려준다. 잘못된 값이면 null.
export function cleanComment(input) {
  const { id, post, who, text } = input ?? {};
  if (!isId(id) || typeof post !== 'string' || typeof text !== 'string' || !text.trim()) return null;
  if (!Object.hasOwn(DEFAULT_NAMES, who)) return null;
  return { id, post, who, text: text.trim().slice(0, MAX_TEXT) };
}

export function runPlay(game, { gameId, role, comment, hint, done, like }, now) {
  if (gameId !== game.gameId) throw new Conflict('game');
  const next = structuredClone(game);
  const changed = [
    comment && writeComment(next, comment, now),
    hint && askHint(next, hint.post, hint.used, now),
    done && finish(next.state, now),
    like && setLike(next, like.post, role, like.on === true),
  ].some(Boolean);
  return changed ? next : game;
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
export const publicView = ({ gameId, rev, state, config, comments, hints, likes }) => ({
  gameId,
  rev,
  state,
  comments,
  hints,
  likes: likes ?? {},
  config: { names: config.names, locker: state.arrivedAt.lk ? config.locker : '' },
});

// 잘못된 값은 버리고 올바른 설정만 돌려준다.
export function cleanConfig(input, before) {
  const config = {};
  if (typeof input.locker === 'string') config.locker = input.locker.replace(/\D/g, '').slice(0, 20);
  const names = Object.keys(DEFAULT_NAMES)
    .map((who) => [who, typeof input.names?.[who] === 'string' ? input.names[who].trim().slice(0, 20) : ''])
    .filter(([, name]) => name && name.toLowerCase() !== 'urabbit');
  if (names.length > 0) config.names = { ...before.names, ...Object.fromEntries(names) };
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(input.villageAt)) config.villageAt = input.villageAt;
  if (Number.isInteger(input.minutes) && input.minutes >= 1 && input.minutes <= 60) config.minutes = input.minutes;
  return config;
}
