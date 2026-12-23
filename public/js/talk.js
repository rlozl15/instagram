// 댓글 규칙. 서버와 미리보기가 함께 쓴다. 토끼는 생일 주인공(star)의 댓글에만 답하고,
// 친구(guest)와 나(host)의 댓글은 남기기만 한다.
import { isAnswer, isArrival, isChat, moodOf, POSTS, REPLIES } from './content.js';
import { current, solve } from './engine.js';
import { FEED } from './feed.js';
import { draw } from './save.js';

export const MAX_TEXT = 80;
const MAX_COMMENTS = 600;

export const newTalk = () => ({ comments: [], hints: {}, bags: {}, likes: {} });

// 토끼가 답하는 사람. 테스트 모드에서는 친구가 주인공 역할을 한다.
export const leadOf = (game) => (game.trial ? 'guest' : 'star');

const isOpen = (game, post) => (post in POSTS ? game.state.feed.includes(post) : FEED.some((p) => p.user === post));

// to는 어느 댓글이나 힌트에 대한 답인지를 뜻한다.
function rabbit(game, post, to, text, now) {
  game.comments.push({ id: `${to}:${game.comments.length}`, post, who: 'rabbit', to, text, at: now });
}

const say = (game, kind) => draw(game.bags, kind, REPLIES[kind]);

// 남겼으면 true. 같은 댓글이 두 번 와도 한 번만 남긴다.
export function writeComment(game, { id, post, who, text }, now) {
  if (game.comments.some((c) => c.id === id)) return false;
  if (!isOpen(game, post) || game.comments.length >= MAX_COMMENTS) return false;
  if (who !== leadOf(game)) {
    game.comments.push({ id, post, who, text, at: now });
    return true;
  }
  const written = { id, post, who, text, at: now };
  game.comments.push(written);
  if (!(post in POSTS)) return true;
  const guessing = current(game.state) === post;
  const mood = moodOf(post, text, guessing);
  let kind = mood ?? (guessing && !isChat(text) ? 'wrong' : 'chat');
  if (guessing && isAnswer(post, text)) {
    solve(game.state, post, now);
    kind = 'right';
    written.right = true;
  } else if (game.state.solvedAt[post] && !game.state.arrivedAt[post]) {
    // 이미 맞혔으니 어디냐, 모르겠다, 찾겠다는 말에는 맞혔다고 답한다.
    const talk = mood && !['where', 'lost', 'find'].includes(mood) ? mood : 'solved';
    kind = isArrival(text) ? 'arrived' : mood === 'number' ? mood : game.state.lunch === 'on' ? 'lunch' : talk;
  }
  rabbit(game, post, id, say(game, kind), now);
  return true;
}

// used는 누른 사람이 보고 있던 힌트 수. 두 번 전송돼도 하나만 연다.
export function askHint(game, post, used, now) {
  const line = POSTS[post]?.hints[used];
  if (!line || current(game.state) !== post || (game.hints[post] ?? 0) !== used) return false;
  game.hints[post] = used + 1;
  const to = `hint:${post}:${used}`;
  rabbit(game, post, to, say(game, 'hint'), now);
  rabbit(game, post, to, line, now);
  return true;
}

// 하트를 누른 사람을 게시물마다 적는다. 그래서 한 사람은 한 번만 더해진다.
export function like(game, post, who, on) {
  const before = game.likes?.[post] ?? [];
  if (!isOpen(game, post) || before.includes(who) === on) return false;
  game.likes = { ...game.likes, [post]: on ? [...before, who] : before.filter((w) => w !== who) };
  return true;
}

// 쫓아가 도착한 곳에는 토끼가 도망치며 한마디 남긴다.
export function leaveWords(game, now) {
  for (const post of game.state.feed) {
    const to = `caught:${post}`;
    if (!game.state.arrivedAt[post] || post === 'lk' || game.comments.some((c) => c.to === to)) continue;
    rabbit(game, post, to, say(game, 'caught'), now);
  }
}
