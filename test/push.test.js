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
const { runCommand, runPlay } = await import('../lib/game.js');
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
    assert.deepEqual(take(), [], '맞힌 순간에는 울리지 않는다');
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
