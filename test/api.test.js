import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.LOCAL_STORE = mkdtempSync(path.join(tmpdir(), 'urabbit-'));
process.env.CONTROL_KEY = 'test-key';
const state = await import('../api/state.js');
const play = await import('../api/play.js');
const device = await import('../api/device.js');
const control = await import('../api/control.js');
const { isPushEndpoint } = await import('../lib/push.js');

const request = (body, headers = {}) => new Request('http://localhost/api?devices=1', body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
const host = (body) => (body ? control.POST(request(body, { 'x-control-key': 'test-key' })) : control.GET(request(null, { 'x-control-key': 'test-key' })));
const read = async () => (await state.GET()).json();
const next = async () => host({ command: 'next', step: (await read()).state.step });

test('열쇠가 없거나 틀리면 조종할 수 없다', async () => {
  assert.equal((await control.GET(request())).status, 401);
  assert.equal((await control.POST(request({ command: 'next', step: 0 }, { 'x-control-key': 'nope' }))).status, 401);
  assert.equal((await read()).state.started, false);
});

test('처음부터 끝까지: 조종 버튼으로 글이 올라오고 사물함 번호는 끝에만 보인다', async () => {
  await host({ config: { locker: '27', villageAt: '99:99', minutes: 0 } });
  let game = await read();
  assert.equal(game.config.locker, '');
  assert.equal((await play.POST(request({ gameId: game.gameId, solved: 'b2' }))).status, 200);
  assert.deepEqual((await read()).state.solvedAt, {});

  assert.equal((await next()).status, 200);
  assert.equal((await host({ command: 'next', step: 0 })).status, 409, '두 번 눌러도 한 번만');
  assert.equal((await next()).status, 409, '맞히기 전에는 다음 글이 없다');

  for (let i = 0; i < 20 && !game.state.arrivedAt.lk; i += 1) {
    game = await read();
    const cur = game.state.feed.find((id) => !game.state.solvedAt[id]);
    assert.equal(game.config.locker, '');
    if (cur) await play.POST(request({ gameId: game.gameId, solved: cur }));
    assert.equal((await next()).status, 200);
    game = await read();
  }
  assert.equal(game.state.feed.length, 8);
  assert.equal(game.config.locker, '27');

  await play.POST(request({ gameId: game.gameId, done: true }));
  assert.ok((await read()).state.doneAt);
  assert.equal((await host({ command: 'reset' })).status, 200);
  game = await read();
  assert.equal(game.gameId, 2);
  assert.equal(game.state.started, false);
  assert.equal((await play.POST(request({ gameId: 1, solved: 'b2' }))).status, 409, '지난 게임의 답은 받지 않는다');
});

test('알림 주소는 알려진 알림 서버만 받는다', async () => {
  assert.ok(isPushEndpoint('https://web.push.apple.com/abc'));
  assert.equal(isPushEndpoint('https://evil.example/web.push.apple.com'), false);
  assert.equal(isPushEndpoint('http://web.push.apple.com/abc'), false);
  const bad = { id: 'device-0001', subscription: { endpoint: 'https://evil.example/', keys: { p256dh: 'a', auth: 'b' } } };
  assert.equal((await device.POST(request(bad))).status, 400);
  const good = { id: 'device-0001', installed: true, subscription: { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'a', auth: 'b' } } };
  assert.equal((await device.POST(request(good))).status, 200);
  const { devices } = await (await host()).json();
  assert.deepEqual([devices[0].push, devices[0].installed, 'endpoint' in devices[0]], [true, true, false]);
});

test('점심 뒤 예약된 글은 여러 곳에서 동시에 읽어도 한 번만 올라간다', async () => {
  const { load, update } = await import('../lib/store.js');
  await host({ command: 'reset' });
  await host({ config: { villageAt: '23:59' } });
  const game = await read();
  const state = { ...game.state, started: true, step: 3, feed: ['b2', 'b1'], openedAt: { b2: 1, b1: 2 }, solvedAt: { b2: 1, b1: 2 }, arrivedAt: { b2: 1, b1: 2 }, lunch: 'done', pending: { at: Date.now() + 300 } };
  await update('game', null, (g) => ({ ...g, state }));
  assert.equal((await read()).state.feed.length, 2);
  await host({ command: 'wait' });
  await read();
  const after = (await load('game')).state;
  assert.deepEqual([after.feed.length, after.step, after.pending], [3, 4, null]);
});
