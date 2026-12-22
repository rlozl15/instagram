import assert from 'node:assert/strict';
import test from 'node:test';
import { current, DEFAULT_CONFIG, finish, newState, override, phase, press, solve } from '../public/js/engine.js';

const at = (hhmm) => Date.parse(`2026-12-31T${hhmm}:00+09:00`);

// 점심이 끝난 시각과 장소마다 걸린 시간을 주면 게시글이 올라온 순서를 돌려준다.
function play({ lunchEnd, minutes }) {
  const s = newState();
  let now = at('12:30');
  press(s, now, DEFAULT_CONFIG);
  while (!s.arrivedAt.lk) {
    const cur = current(s);
    if (cur) solve(s, cur, now + minutes * 30000);
    now = phase(s) === 'lunch' ? at(lunchEnd) : now + minutes * 60000;
    assert.ok(press(s, now, DEFAULT_CONFIG));
  }
  return s.feed.join(' ');
}

test('보통 속도면 6층이 빌리지 뒤로 간다', () => {
  assert.equal(play({ lunchEnd: '13:40', minutes: 15 }), 'b2 b1 f4 f5 v f6 f1 lk');
});
test('빠르면 6층을 당긴다', () => {
  assert.equal(play({ lunchEnd: '13:40', minutes: 6 }), 'b2 b1 f4 f5 f6 v f1 lk');
});
test('느리면 치이카와를 미룬다', () => {
  assert.equal(play({ lunchEnd: '13:50', minutes: 20 }), 'b2 b1 f4 v f5 f6 f1 lk');
});
test('점심이 길어지면 빌리지부터 간다', () => {
  assert.equal(play({ lunchEnd: '14:15', minutes: 15 }), 'b2 b1 v f5 f6 f4 f1 lk');
});

test('시작을 누르기 전에는 아무 글도 없고, 맞혀도 누르기 전에는 다음 글이 없다', () => {
  const s = newState();
  assert.equal(phase(s), 'waiting');
  assert.equal(solve(s, 'b2', at('12:31')), false);
  press(s, at('12:30'), DEFAULT_CONFIG);
  assert.equal(press(s, at('12:31'), DEFAULT_CONFIG), null);
  assert.equal(solve(s, 'b2', at('12:35')), true);
  assert.equal(phase(s), 'chasing');
  assert.deepEqual(s.feed, ['b2']);
  assert.deepEqual(press(s, at('12:40'), DEFAULT_CONFIG), { type: 'open', id: 'b1' });
  assert.equal(s.step, 2);
});

test('찾는 중에 2시 20분이 되면 빌리지를 열고 찾던 곳은 미룬다', () => {
  const s = newState();
  press(s, at('12:30'), DEFAULT_CONFIG);
  solve(s, 'b2', at('12:35'));
  press(s, at('12:40'), DEFAULT_CONFIG);
  solve(s, 'b1', at('12:45'));
  press(s, at('13:40'), DEFAULT_CONFIG);
  assert.equal(current(s), 'f4');
  assert.deepEqual(press(s, at('14:20'), DEFAULT_CONFIG), { type: 'rush', id: 'v' });
  assert.equal(s.feed.includes('f4'), false);
});

test('비상 명령: 미루기, 정답으로 치기, 빌리지 바로 열기', () => {
  const s = newState();
  press(s, at('12:30'), DEFAULT_CONFIG);
  assert.equal(override(s, 'defer', at('12:31')), null);
  override(s, 'pass', at('12:31'));
  press(s, at('12:32'), DEFAULT_CONFIG);
  override(s, 'pass', at('12:33'));
  press(s, at('13:00'), DEFAULT_CONFIG);
  override(s, 'defer', at('13:01'));
  assert.equal(current(s), null);
  press(s, at('13:01'), DEFAULT_CONFIG);
  assert.equal(current(s), 'f5');
  override(s, 'village', at('13:02'));
  assert.equal(current(s), 'v');
  assert.equal(override(s, 'village', at('13:03')), null);
});

test('사물함에 도착하기 전에는 끝낼 수 없다', () => {
  assert.equal(finish(newState(), at('15:00')), false);
});
