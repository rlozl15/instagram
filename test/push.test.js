// 알림 서버로 나가는 요청을 가로채 누구에게 몇 번 가는지 센다.
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as webpush from 'web-push';

const keys = webpush.generateVAPIDKeys();
Object.assign(process.env, { LOCAL_STORE: mkdtempSync(path.join(tmpdir(), 'urabbit-')), CONTROL_KEY: 'test-key', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: 'https://urabbit.example' });
const sent = [];
https.request = (options, done) => {
  const request = new EventEmitter();
  request.write = () => {};
  request.end = () => {
    sent.push(options.path.slice(1));
    const response = Object.assign(new EventEmitter(), { statusCode: 201, headers: {} });
    done(response);
    response.emit('end');
  };
  return request;
};

const { inviteOf } = await import('../lib/http.js');
const { holdTrial, loadFor, setTrial, updateFor, updateGame } = await import('../lib/due.js');
const { notice, runCommand, runPlay } = await import('../lib/game.js');
const { update } = await import('../lib/store.js');

const phone = (role) => {
  const ecdh = createECDH('prime256v1');
  const p256dh = ecdh.generateKeys('base64url');
  return { role, invite: inviteOf(role), seenAt: 1, subscription: { endpoint: `https://web.push.apple.com/${role}`, keys: { p256dh, auth: randomBytes(16).toString('base64url') } } };
};
await update('devices', { devices: {} }, () => ({ devices: { s: phone('star'), g: phone('guest'), h: phone('host') } }));
const take = () => sent.splice(0);

test('테스트 모드의 알림은 주인공만 빼고, 새 글마다 한 번씩 간다', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await setTrial(true);
  assert.deepEqual(take().sort(), ['guest', 'host'], '켜면 첫 글 알림');
  const answers = { b2: '더현대', b1: '지하 1층', f4: '4층', f5: '치이카와', v: '빌리지', f6: '6층', f1: '1층', lk: '사물함' };
  const { gameId } = await loadFor('guest', true);
  for (const [post, text] of Object.entries(answers)) {
    await updateFor('guest', (game) => runPlay(game, { gameId, role: 'guest', comment: { id: `comment-${post}`, post, who: 'guest', text } }, Date.now()));
    assert.deepEqual(take().sort(), post === 'b1' ? ['guest', 'host'] : [], '맞힌 순간에는 점심 스토리만 알린다');
    if (post === 'b1') {
      t.mock.timers.tick(9000);
      assert.equal((await loadFor('guest', true)).state.story.id, 'lunch', '점심 스토리를 10초 동안 볼 수 있다');
      t.mock.timers.tick(1100);
      assert.deepEqual([(await loadFor('guest', true)).state.story.id, take().sort()], ['resume', ['guest', 'host']]);
      t.mock.timers.tick(3000);
    }
    t.mock.timers.tick(2100);
    await Promise.all([holdTrial('guest'), holdTrial('guest')]);
    assert.deepEqual(take().sort(), ['guest', 'host'], `${post} 다음`);
  }
  await holdTrial('guest');
  await setTrial(false);
  assert.deepEqual(take(), []);
});

test('실제 게임의 예약 글 알림은 모두에게 간다', async () => {
  await updateGame((game) => {
    const { game: next } = runCommand(game, 'next', { step: 0, now: Date.now() });
    return { ...next, state: { ...next.state, step: 3, feed: ['b2', 'b1'], openedAt: { b2: 1, b1: 2 }, solvedAt: { b2: 1, b1: 2 }, arrivedAt: { b2: 1, b1: 2 }, lunch: 'done', pending: { at: Date.now() - 1 } } };
  });
  await loadFor('star', true);
  assert.deepEqual(take().sort(), ['guest', 'host', 'star']);
});

test('실제 게임에서 점심 장소를 맞히면 휴전 스토리를 모두에게 한 번만 알린다', async () => {
  const lunchtime = (game) => ({ ...game, trialOn: false, state: { ...game.state, step: 2, feed: ['b2', 'b1'], openedAt: { b2: 1, b1: 2 }, solvedAt: { b2: 1 }, arrivedAt: { b2: 1 }, lunch: 'before', pending: null } });
  const { gameId } = await updateGame(lunchtime);
  const comment = { id: 'comment-lunch', post: 'b1', who: 'star', text: '지하 1층' };
  const play = () => updateFor('star', (game) => runPlay(game, { gameId, role: 'star', comment }, Date.now()));
  await play();
  assert.deepEqual(take().sort(), ['guest', 'host', 'star']);
  await play();
  assert.deepEqual(take(), [], '같은 댓글이 다시 와도 또 울리지 않는다');

  const { event } = runCommand(await updateGame(lunchtime), 'pass', { step: 2, now: Date.now() });
  assert.match(notice(event).body, /^새 스토리 · 휴전함/, '조종 설정에서 넘겨도 알린다');
  for (const type of ['lunch', 'resume', 'rest']) assert.match(notice({ type }).body, /^새 스토리 · /);
  assert.doesNotMatch(notice({ type: 'open', id: 'f4' }).body, /스토리/);
});
