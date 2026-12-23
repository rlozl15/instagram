import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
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
const { homeOf } = await import('../lib/http.js');
const { canPush, isPushEndpoint } = await import('../lib/push.js');
const { load, update } = await import('../lib/store.js');

const request = (body, headers = {}) => new Request('http://localhost/api?devices=1', body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
const host = (body) => (body ? control.POST(request(body, { 'x-control-key': 'test-key' })) : control.GET(request(null, { 'x-control-key': 'test-key' })));
const as = (who) => (who === 'host' ? { 'x-control-key': 'test-key' } : { 'x-invite-key': homeOf(who).split('/')[1] });
const read = async () => (await state.GET(request(null, as('guest')))).json();
let count = 0;
const write = (post, text, more = {}) => ({ id: `comment-${(count += 1)}`, post, who: 'star', text, ...more });
const guest = { who: 'guest' };
const answers = { b2: '더현대', b1: '지하 1층', f4: '4층', f5: '치이카와', v: '빌리지', f6: '6층', f1: '1층', lk: '사물함' };
const say = async (comment) => play.POST(request({ gameId: (await read()).gameId, comment }, as(comment.who)));
const next = async () => host({ command: 'next', step: (await read()).state.step });

test('열쇠가 없거나 틀리면 조종할 수 없다', async () => {
  assert.equal((await control.GET(request())).status, 401);
  assert.equal((await control.POST(request({ command: 'next', step: 0 }, { 'x-control-key': 'nope' }))).status, 401);
  assert.equal((await read()).state.started, false);
});

test('처음부터 끝까지: 조종 버튼으로 글이 올라오고 사물함 번호는 끝에만 보인다', async () => {
  await host({ config: { locker: '27', villageAt: '99:99', minutes: 0 } });
  await host({ config: { villageAt: '23:59' } }); // 테스트를 돌리는 시각이 빌리지 시각을 넘겨도 순서가 바뀌지 않게
  let game = await read();
  assert.equal(game.config.locker, '');
  assert.equal((await say(write('b2', '더현대'))).status, 200);
  assert.deepEqual((await read()).state.solvedAt, {});

  assert.equal((await next()).status, 200);
  assert.equal((await host({ command: 'next', step: 0 })).status, 409, '두 번 눌러도 한 번만');
  assert.equal((await next()).status, 409, '맞히기 전에는 다음 글이 없다');

  for (let i = 0; i < 20 && !game.state.arrivedAt.lk; i += 1) {
    game = await read();
    const cur = game.state.feed.find((id) => !game.state.solvedAt[id]);
    assert.equal(game.config.locker, '');
    if (cur) await say(write(cur, answers[cur]));
    assert.equal((await next()).status, 200);
    game = await read();
  }
  assert.equal(game.state.feed.length, 8);
  assert.equal(game.config.locker, '27');

  await play.POST(request({ gameId: game.gameId, done: true }, as('star')));
  assert.ok((await read()).state.doneAt);
  assert.equal((await host({ command: 'reset' })).status, 200);
  game = await read();
  assert.equal(game.gameId, 2);
  assert.equal(game.state.started, false);
  assert.equal((await play.POST(request({ gameId: 1, comment: write('b2', '더현대') }, as('star')))).status, 409, '지난 게임의 답은 받지 않는다');
});

test('알림 주소는 알려진 알림 서버만 받는다', async () => {
  assert.ok(isPushEndpoint('https://web.push.apple.com/abc'));
  assert.equal(isPushEndpoint('https://evil.example/web.push.apple.com'), false);
  assert.equal(isPushEndpoint('http://web.push.apple.com/abc'), false);
  const bad = { id: 'device-0001', subscription: { endpoint: 'https://evil.example/', keys: { p256dh: 'a', auth: 'b' } } };
  assert.equal((await device.POST(request(bad, as('star')))).status, 400);
  const good = { id: 'device-0001', installed: true, subscription: { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'a', auth: 'b' } } };
  assert.equal((await device.POST(request(good, as('star')))).status, 200);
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

test('다른 친구의 댓글은 모두에게 보이지만 토끼도 게임도 반응하지 않는다', async () => {
  await host({ command: 'reset' });
  await next();
  await say(write('b2', '더현대지?', guest));
  let game = await read();
  assert.deepEqual(game.comments.map((c) => [c.who, c.text]), [['guest', '더현대지?']]);
  assert.deepEqual(game.state.solvedAt, {});

  await say(write('b2', '음 화장실?'));
  game = await read();
  assert.deepEqual(game.comments.map((c) => c.who), ['guest', 'star', 'rabbit']);
  assert.deepEqual(game.state.solvedAt, {});

  await say(write('b2', '더현대!'));
  game = await read();
  assert.ok(game.state.solvedAt.b2);
  assert.equal(game.comments.at(-1).who, 'rabbit');
  assert.equal('bags' in game, false);
});

test('일반 게시물에도 댓글이 달리고 토끼는 답하지 않는다. 아직 안 올라온 글에는 달 수 없다', async () => {
  await host({ command: 'reset' });
  await say(write('lp.side_b', '분위기 좋다'));
  await say(write('f1', '폭포'));
  await say(write('없는글', '안녕', guest));
  assert.deepEqual((await read()).comments.map((c) => [c.post, c.who]), [['lp.side_b', 'star']]);
});

test('같은 댓글과 힌트가 두 번 와도 한 번만 남는다', async () => {
  await host({ command: 'reset' });
  await next();
  const comment = write('b2', '안녕');
  await say(comment);
  await say(comment);
  const { gameId, comments } = await read();
  assert.equal(comments.length, 2);
  const hint = { gameId, hint: { post: 'b2', used: 0 } };
  await play.POST(request(hint, as('star')));
  await play.POST(request(hint, as('star')));
  const game = await read();
  assert.deepEqual([game.hints.b2, game.comments.length], [1, 4]);
});

test('바뀐 것이 없으면 짧게 답한다', async () => {
  const { gameId, rev } = await read();
  const ask = () => state.GET(new Request(`http://localhost/api/state?have=${gameId}.${rev}`, { headers: as('star') })).then((r) => r.json());
  assert.deepEqual(await ask(), { same: true });
  await say(write('lp.side_b', '하나 더', guest));
  assert.equal((await ask()).rev, rev + 1);
});

test('여러 명이 동시에 댓글을 남겨도 사라지지 않는다', async () => {
  await host({ command: 'reset' });
  const { gameId } = await read();
  const all = Array.from({ length: 12 }, (_, i) => play.POST(request({ gameId, comment: write('lp.side_b', `댓글 ${i}`, guest) }, as('guest'))));
  await Promise.all(all);
  assert.equal((await read()).comments.length, 12);
});

test('내 댓글은 조종 열쇠가 있어야 남고, 토끼는 답하지 않는다', async () => {
  await host({ command: 'reset' });
  await next();
  const { gameId } = await read();
  const body = { gameId, comment: write('b2', '더현대', { who: 'host' }) };
  assert.equal((await play.POST(request(body))).status, 401);
  assert.equal((await play.POST(request(body, { 'x-control-key': 'test-key' }))).status, 200);
  const game = await read();
  assert.deepEqual(game.comments.map((c) => c.who), ['host']);
  assert.deepEqual(game.state.solvedAt, {});
});

test('아이디는 조종 페이지에서 바꾸고, 빈 값이나 토끼 이름은 무시한다', async () => {
  assert.deepEqual((await read()).config.names, { star: 'yellny', guest: 'hannah', host: 'angie' });
  await host({ config: { names: { star: ' ', guest: 'hanna_day', host: 'urabbit' } } });
  assert.deepEqual((await read()).config.names, { star: 'yellny', guest: 'hanna_day', host: 'angie' });
});

test('정답 댓글에는 표시가 남고, 맞힌 뒤의 말에는 맞혔다는 답이 온다', async () => {
  const { REPLIES } = await import('../public/js/content.js');
  await host({ command: 'reset' });
  await next();
  await say(write('b2', '더현대', guest));
  await say(write('b2', '화장실인가?'));
  await say(write('b2', '더현대'));
  await say(write('b2', '맞힌거야?'));
  const { comments } = await read();
  assert.deepEqual(comments.filter((c) => c.right).map((c) => [c.who, c.text]), [['star', '더현대']]);
  assert.ok(REPLIES.right.includes(comments[4].text));
  assert.ok(REPLIES.solved.includes(comments[6].text));
});

test('같은 휴대폰이 나중에 보낸 알림 등록과 다른 휴대폰도 저장된다', async () => {
  const hello = ({ role, ...body }) => device.POST(request(body, as(role)));
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/later', keys: { p256dh: 'a', auth: 'b' } };
  await hello({ id: 'later-phone', installed: false, role: 'star' });
  await hello({ id: 'later-phone', installed: true, role: 'star', subscription });
  await hello({ id: 'second-phone', installed: true, role: 'guest' });
  const { devices } = await load('devices', { devices: {} });
  assert.equal(devices['later-phone'].installed, true);
  assert.deepEqual(devices['later-phone'].subscription, subscription);
  assert.equal(devices['second-phone'].role, 'guest');
  await update('devices', { devices: {} }, (doc) => {
    delete doc.devices['later-phone'];
    delete doc.devices['second-phone'];
    return doc;
  });
});

test('열쇠가 없거나 틀리면 피드도 볼 수 없고 댓글, 힌트, 완료, 기기 등록도 안 된다', async () => {
  await host({ command: 'reset' });
  await next();
  const { gameId, rev } = await read();
  const device1 = { id: 'stranger-1', installed: true };
  for (const headers of [{}, { 'x-invite-key': 'nope' }, { 'x-invite-key': 'undefined' }]) {
    assert.equal((await state.GET(request(null, headers))).status, 401);
    for (const body of [{ comment: write('b2', '더현대') }, { hint: { post: 'b2', used: 0 } }, { done: true }]) {
      assert.equal((await play.POST(request({ gameId, ...body }, headers))).status, 401);
    }
    assert.equal((await device.POST(request(device1, headers))).status, 401);
    assert.equal((await control.GET(request(null, headers))).status, 401);
  }
  assert.equal((await read()).rev, rev);
});

test('친구가 생일 주인공인 척해도 친구로 남고, 힌트와 완료는 주인공만 할 수 있다', async () => {
  await host({ command: 'reset' });
  await next();
  const { gameId } = await read();
  assert.equal((await play.POST(request({ gameId, comment: write('b2', '더현대') }, as('guest')))).status, 200);
  const game = await read();
  assert.deepEqual([game.comments.map((c) => c.who), game.state.solvedAt], [['guest'], {}]);
  assert.equal((await play.POST(request({ gameId, hint: { post: 'b2', used: 0 } }, as('guest')))).status, 403);
  assert.equal((await play.POST(request({ gameId, done: true }, as('guest')))).status, 403);
  assert.equal((await control.POST(request({ command: 'reset' }, as('star')))).status, 401, '초대 열쇠로는 조종할 수 없다');
});

test('한 사람이 휴대폰을 많이 등록해도 다른 사람의 휴대폰은 남는다', async () => {
  await device.POST(request({ id: 'star-phone', installed: true }, as('star')));
  for (let i = 0; i < 25; i += 1) await device.POST(request({ id: `guest-phone-${i}`, installed: true }, as('guest')));
  const { devices } = await load('devices', { devices: {} });
  assert.equal(devices['star-phone'].role, 'star');
  assert.equal(Object.values(devices).filter((d) => d.role === 'guest').length, 8);
});

test('조종 열쇠를 가진 사람에게만 초대 링크를 알려 준다', async () => {
  const { links } = await (await host()).json();
  assert.match(links.star, /^\/[0-9a-f]{16}\/yellny$/);
  assert.match(links.guest, /^\/[0-9a-f]{16}\/hannah$/);
  assert.notEqual(links.star.split('/')[1], links.guest.split('/')[1]);
  assert.equal('links' in (await read()), false);
});

test('좋아요는 사람마다 한 번만 더해지고, 다시 누르면 빠지며, 모두에게 보인다', async () => {
  await host({ command: 'reset' });
  await next();
  const { gameId } = await read();
  const like = (who, post, on) => play.POST(request({ gameId, like: { post, on } }, as(who)));
  await Promise.all([like('star', 'b2', true), like('star', 'b2', true), like('guest', 'b2', true), like('host', 'lp.side_b', true)]);
  let { likes, rev } = await read();
  assert.deepEqual([[...likes.b2].sort(), likes['lp.side_b']], [['guest', 'star'], ['host']]);
  await like('star', 'b2', true);
  assert.equal((await read()).rev, rev, '이미 누른 것은 다시 저장하지 않는다');
  await like('star', 'b2', false);
  await like('star', 'f1', true);
  await like('star', '__proto__', true);
  ({ likes } = await read());
  assert.deepEqual(likes.b2, ['guest']);
  assert.equal('f1' in likes, false, '아직 안 올라온 글에는 누를 수 없다');
  assert.equal((await play.POST(request({ gameId, like: { post: 'b2', on: true } }))).status, 401);
  await host({ command: 'reset' });
  assert.deepEqual((await read()).likes, {});
});

test('좋아요 칸이 없던 때 저장된 게임도 이어서 쓴다', async () => {
  await update('game', null, ({ likes, ...old }) => old);
  const { gameId, likes } = await read();
  assert.deepEqual(likes, {});
  await play.POST(request({ gameId, like: { post: 'lp.side_b', on: true } }, as('star')));
  assert.deepEqual((await read()).likes, { 'lp.side_b': ['star'] });
});

test('점심을 먹는 동안에는 재촉하지 않고 점심 답글을 단다', async () => {
  const { REPLIES } = await import('../public/js/content.js');
  await host({ command: 'reset' });
  await next();
  await say(write('b2', '더현대'));
  await next();
  await say(write('b1', '태국 음식점'));
  await say(write('b1', '팟타이 맛있다'));
  const { comments, state: { lunch } } = await read();
  assert.equal(lunch, 'on');
  assert.ok(REPLIES.right.includes(comments.at(-3).text));
  assert.ok(REPLIES.lunch.includes(comments.at(-1).text));
});

test('맞힌 뒤 도착했다고 하면 도착 답글이 오고, 맞히기 전에는 오지 않는다', async () => {
  const { REPLIES } = await import('../public/js/content.js');
  await host({ command: 'reset' });
  await next();
  for (const text of ['도착했어', '더현대', '도착했어', '도착했어?']) await say(write('b2', text));
  const replies = (await read()).comments.filter((c) => c.who === 'rabbit').map((c) => c.text);
  ['chat', 'right', 'arrived', 'solved'].forEach((kind, i) => assert.ok(REPLIES[kind].includes(replies[i]), kind));
});

test('비밀번호 숫자를 댓글에 써도 토끼가 틀렸다고 하지 않는다', async () => {
  const { REPLIES } = await import('../public/js/content.js');
  await host({ command: 'reset' });
  await next();
  const reply = async (text) => {
    await say(write('b2', text));
    return (await read()).comments.at(-1).text;
  };
  assert.ok(REPLIES.number.includes(await reply('13')));
  assert.ok(REPLIES.wrong.includes(await reply('옥상')));
  assert.ok(REPLIES.where.includes(await reply('오디야')));
  assert.ok(REPLIES.right.includes(await reply('더현대')));
  assert.ok(REPLIES.solved.includes(await reply('어디야')), '맞힌 뒤에는 이미 맞혔다고 답한다');
  assert.ok(REPLIES.chase.includes(await reply('잡으러 간다')));
  assert.ok(REPLIES.number.includes(await reply('13')));
});

test('사물함 번호는 숫자만 남긴다', async () => {
  const { config } = await (await host({ config: { locker: ' 27번 ' } })).json();
  assert.equal(config.locker, '27');
});

test('테스트 모드에서는 친구가 혼자 끝까지 할 수 있고, 실제 게임에는 남지 않는다', async (t) => {
  await host({ command: 'reset' });
  const asRole = async (who) => (await state.GET(request(null, as(who)))).json();
  const real = await asRole('star');
  assert.equal((await host({ trial: true })).status, 200);
  const first = await asRole('guest');
  assert.deepEqual([first.trial, first.state.feed, first.config.names], [true, ['b2'], real.config.names]);
  assert.notEqual(first.gameId, real.gameId);
  const act = (body) => play.POST(request({ gameId: first.gameId, ...body }, as('guest')));

  await act({ hint: { post: 'b2', used: 0 } });
  await act({ comment: write('b2', '화장실인가?') });
  assert.equal((await asRole('guest')).comments.filter((c) => c.who === 'rabbit').length, 3);
  assert.equal((await act({ done: true })).status, 200);
  assert.equal((await asRole('guest')).state.doneAt, null, '사물함에 닿기 전에는 끝낼 수 없다');

  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  for (const id of ['b2', 'b1', 'f4', 'f5', 'v', 'f6', 'f1', 'lk']) {
    assert.equal((await asRole('guest')).state.feed.at(-1), id);
    await act({ comment: write(id, answers[id]) });
    assert.equal((await asRole('guest')).state.feed.at(-1), id, '답글을 읽을 시간을 준다');
    if (id === 'b1') {
      t.mock.timers.tick(10100); // 점심 스토리를 보는 시간
      const { state: resumed } = await asRole('guest');
      assert.deepEqual([resumed.story.id, resumed.feed.at(-1)], ['resume', 'b1']);
      t.mock.timers.tick(3000);
    }
    t.mock.timers.tick(2100);
  }
  assert.ok((await asRole('guest')).state.arrivedAt.lk);
  await act({ done: true });
  assert.ok((await asRole('guest')).state.doneAt);

  const after = await asRole('star');
  assert.deepEqual([after.state, after.comments, after.trial], [real.state, [], false]);
  const mine = async (query = '') => (await control.GET(new Request(`http://localhost/api/control${query}`, { headers: as('host') }))).json();
  assert.deepEqual((await mine()).state, real.state, '조종 설정은 실제 게임을 본다');
  assert.deepEqual((await mine('?feed=1')).comments, (await asRole('guest')).comments, '내 피드는 친구와 같은 테스트 게임을 본다');
  await play.POST(request({ gameId: first.gameId, comment: write('lk', '잘했어', { who: 'host' }) }, as('host')));
  assert.deepEqual((await asRole('guest')).comments.at(-1).who, 'host', '내 댓글도 테스트 게임에 남는다');
  assert.deepEqual((await asRole('star')).comments, []);

  await host({ trial: false });
  const talk = await control.GET(new Request('http://localhost/api/control?talk=1', { headers: as('host') })).then((r) => r.json());
  assert.ok(talk.trial.some((c) => c.text === '화장실인가?'), '끈 뒤에도 댓글을 꺼낼 수 있다');
  assert.deepEqual(talk.real, []);
  assert.equal((await control.GET(new Request('http://localhost/api/control?talk=1', { headers: as('guest') }))).status, 401);
  const back = await (await state.GET(new Request(`http://localhost/api/state?have=${first.gameId}.1`, { headers: as('guest') }))).json();
  assert.deepEqual([back.gameId, back.trial], [real.gameId, false]);
  assert.equal((await act({ comment: write('b2', '늦은 댓글') })).status, 409);
});

test('테스트 모드에서 맞히면 화면이 꺼져도 다음 글이 한 번만 올라온다', async () => {
  await host({ command: 'reset' });
  await host({ trial: true });
  const { gameId } = await read();
  const act = (body) => play.POST(request({ gameId, ...body }, as('guest')));
  await act({ comment: write('b2', answers.b2) });
  const [a, b] = await Promise.all([act({ wait: true }), act({ wait: true })]);
  assert.deepEqual([(await a.json()).state.feed, (await b.json()).state.feed], [['b2', 'b1'], ['b2', 'b1']]);
  assert.deepEqual((await load('trial')).state.feed, ['b2', 'b1']);
  await host({ trial: false });
});

test('테스트 모드는 실제 게임을 시작하면 꺼지고, 진행 중에는 켤 수 없다', async () => {
  await host({ command: 'reset' });
  await host({ trial: true });
  await host({ command: 'next', step: 0 });
  assert.equal((await read()).trial, false);
  assert.equal((await host({ trial: true })).status, 409);
  const { gameId } = await read();
  assert.equal((await play.POST(request({ gameId, hint: { post: 'b2', used: 0 } }, as('guest')))).status, 403);
  assert.equal((await control.POST(request({ trial: true }, as('guest')))).status, 401);
});

test('한나의 예전 열쇠만 막히고, 예전 링크로 켠 휴대폰에는 알림이 가지 않는다', async () => {
  const first = (role) => createHmac('sha256', 'test-key').update(`invite:${role}`).digest('hex').slice(0, 16);
  const enter = async (key) => (await state.GET(request(null, { 'x-invite-key': key }))).status;
  assert.equal(await enter(first('guest')), 401);
  assert.equal(await enter(first('star')), 200);
  assert.equal(await enter(homeOf('guest').split('/')[1]), 200);

  const subscription = { endpoint: 'https://web.push.apple.com/old', keys: { p256dh: 'a', auth: 'b' } };
  assert.deepEqual(['star', 'host', 'guest'].map((role) => canPush({ role, subscription })), [true, true, false]); // 번호가 없던 때의 기록
  await update('devices', { devices: {} }, (doc) => ({ devices: { ...doc.devices, 'old-hannah': { role: 'guest', seenAt: 1, installed: true, subscription } } }));
  const push = async () => (await load('devices')).devices['old-hannah'];
  assert.equal(canPush(await push()), false);
  assert.equal((await device.POST(request({ id: 'old-hannah' }, as('guest')))).status, 200);
  assert.equal(canPush(await push()), true, '새 링크로 열면 다시 받는다');
});
