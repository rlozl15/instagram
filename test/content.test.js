import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { CODE_WRONG, ENDING, isAnswer, isArrival, isChat, moodOf, POSTS, REPLIES, STORIES } from '../public/js/content.js';
import { FEED } from '../public/js/feed.js';
import { draw } from '../public/js/save.js';
import { isPast, postTime } from '../public/js/time.js';

test('장소 단어만 맞으면 층이 없어도 정답이다', () => {
  const right = {
    b2: ['너 지금 더현대지하입구에 있지?', '백화점 입구?', '지하 2층'],
    b1: ['태국 음식 트럭 앞인가?', '지하 1층'],
    f4: ['핫도그 가게 앞인가?', '4층에 숨었지?'],
    f5: ['치이카와 병원 갔어?'],
    v: ['크리스마스 빌리지', '뉴욕 지하철 탔어?'],
    f6: ['책 있는 데지?'],
    f1: ['폭포 앞인가?', '1층'],
    lk: ['사물함 앞인가?', '물품보관함'],
  };
  for (const [id, texts] of Object.entries(right)) for (const text of texts) assert.ok(isAnswer(id, text), `${id}: ${text}`);
});

test('다른 층이나 잡담은 정답이 아니다', () => {
  for (const [id, text] of [['f4', '14층'], ['f1', '지하 1층'], ['f1', '11층'], ['f5', 'ㅋㅋㅋ'], ['b1', '3층인가?'], ['lk', '너 누구야']]) {
    assert.equal(isAnswer(id, text), false, `${id}: ${text}`);
  }
});

test('마지막 힌트대로 쓰면 반드시 정답이다', () => {
  for (const [id, post] of Object.entries(POSTS)) assert.ok(isAnswer(id, post.hints.at(-1).match(/"(.+)"/)[1]), id);
});

test('잡담과 틀린 장소를 구분한다', () => {
  for (const text of ['ㅋㅋㅋㅋ', '너 누구야', '열쇠 내놔']) assert.ok(isChat(text), text);
  for (const text of ['3층에 있지', '화장실이지?', '왜 거기 있어 3층이지']) assert.equal(isChat(text), false, text);
});

test('답글은 상황마다 여덟 개이고, 다 쓰기 전에는 반복되지 않는다', () => {
  for (const [kind, lines] of Object.entries({ ...REPLIES, ENDING })) assert.equal(new Set(lines).size, 8, kind);
  const bags = {};
  assert.equal(new Set(Array.from({ length: 8 }, () => draw(bags, 'wrong', REPLIES.wrong))).size, 8);
});

test('친구가 보는 문구에 깜짝 선물 이야기가 없다', () => {
  assert.doesNotMatch(JSON.stringify([POSTS, STORIES, REPLIES, ENDING, FEED]), /케이크|냉장/);
});

test('게시물 사진이 모두 있다', () => {
  for (const photo of [...Object.values(POSTS), ...FEED].flatMap((p) => p.photos)) assert.ok(existsSync(`public/photos/${photo}.webp`), photo);
});

test('올라온 날에는 몇 분 전, 다음 날부터는 날짜로 보인다', () => {
  const posted = Date.parse('2026-12-31T12:34:00+09:00');
  const seen = (iso) => postTime(posted, Date.parse(iso));
  assert.equal(seen('2026-12-31T12:33:58+09:00'), '방금 전', '휴대폰 시계가 조금 느려도');
  assert.equal(seen('2026-12-31T12:34:59+09:00'), '방금 전');
  assert.equal(seen('2026-12-31T12:39:00+09:00'), '5분 전');
  assert.equal(seen('2026-12-31T13:34:00+09:00'), '1시간 전');
  assert.equal(seen('2026-12-31T23:59:00+09:00'), '11시간 전');
  assert.equal(seen('2027-01-01T00:00:00+09:00'), '12월 31일');
});

test('일반 게시물은 그 날짜가 되어야 보인다', () => {
  const at = (day) => Date.parse(`${day}T09:00:00+09:00`);
  assert.equal(isPast('12월 27일', at('2026-12-26')), false);
  assert.equal(isPast('12월 27일', at('2026-12-27')), true);
  assert.equal(isPast('12월 27일', at('2027-01-02')), true);
});

test('맞았는지 틀렸는지 토끼의 첫마디로 알 수 있다', () => {
  for (const line of REPLIES.right) assert.match(line, /^(정답|맞음)/);
  for (const line of REPLIES.wrong) assert.match(line, /^(땡|아님|아닌데|틀림)/);
  for (const line of REPLIES.solved) assert.match(line, /맞/);
});

test('층은 사층, 4F, B1처럼 써도 통한다', () => {
  for (const [id, text] of [['f4', '사층'], ['f4', '4F'], ['f4', '4 f 맞지'], ['f1', '일층?'], ['f6', '육 층'], ['b1', '지하 일층'], ['b1', 'B1'], ['b1', '지금 b1f'], ['b2', '지하이층'], ['b2', 'B2층'], ['v', '크리스마스?']]) assert.ok(isAnswer(id, text), `${id}: ${text}`);
  for (const [id, text] of [['f1', 'B1'], ['f1', 'b1f'], ['f1', '지하 일층'], ['f4', '십사층'], ['f4', '14F'], ['b1', '일층']]) assert.equal(isAnswer(id, text), false, `${id}: ${text}`);
});

test('토끼 글에 나온 피자, 뉴욕, 고양이만으로는 정답이 아니다', () => {
  for (const [id, text] of [['f4', '피자집?'], ['v', '뉴욕'], ['f1', '고양이 있는 데']]) {
    assert.equal(isAnswer(id, text), false, `${id}: ${text}`);
    assert.equal(isChat(text), false, `${text}는 틀린 장소로 답한다`);
  }
});

test('흔히 쓰는 다른 이름과 말도 정답이다', () => {
  for (const [id, text] of [['b2', '더현데 서울'], ['b2', 'The Hyundai'], ['b2', '백화점 아니야?'], ['b1', '지하 식당가'], ['f4', 'hotdog'], ['f5', '먼작귀'], ['f5', '하치와레 있는 데'], ['f5', '병원'], ['f1', '물 떨어지는 곳'], ['lk', '짐 보관소'], ['f6', '책 많은 데']]) assert.ok(isAnswer(id, text), `${id}: ${text}`);
});

test('다른 백화점이나 잡담으로 쓴 말은 정답이 아니다', () => {
  for (const [id, text, chat] of [['b2', '신세계 백화점?', false], ['b2', '롯데백화점', false], ['b1', '태국 여행 갔어?', true], ['f4', '핫도그 먹고싶다', true], ['f5', '진짜 병원 갔어?', true], ['f6', '이 책 뭐야?', true], ['f6', '무슨 책 읽어?', true]]) {
    assert.equal(isAnswer(id, text), false, `${id}: ${text}`);
    assert.equal(isChat(text), chat, text);
  }
});

test('말을 거는 댓글에는 틀렸다고 하지 않는다', () => {
  for (const text of ['힌트 줘', '야 너 어디야', '어디 있지?', '모르겠어', '선글라스 어디서 샀어?', '우리 지금 가는중', '도착했어', '점심 맛있었다', '아닌가', '맞아?', '❤️', '🌭🌭', '생일인데 봐줘', '잠깐만 화장실 좀', '오 새 글이다']) assert.ok(isChat(text), text);
  for (const text of ['코엑스', '타임스퀘어?', '화장실인가?', '맛있는 거 파는 데?', '여기 어디지 3층인가', '선글라스 매장', '영등포', '에버랜드', '중국집']) assert.equal(isChat(text), false, text);
});

test('12월 게시물마다 미리 써 둔 댓글이 세 개에서 다섯 개 있다', () => {
  for (const { user, comments } of FEED) {
    assert.ok(comments.length >= 3 && comments.length <= 5, user);
    for (const [who] of comments) assert.equal(['urabbit', 'yellny', 'hannah', 'angie', 'star', 'guest', 'host', 'rabbit'].includes(who), false);
  }
});

test('아니라고 한 곳은 정답이 아니고, 짐작해서 묻는 말은 정답이다', () => {
  for (const [id, text] of [['b2', '더현대는 아니지?'], ['b2', '더현대 말고 다른 데 같은데'], ['f4', '4층은 아닌데'], ['f4', '4층 아닌 것 같아'], ['b1', '지하 1층은 아니고'], ['lk', '사물함은 아닐 듯, 사물함은 아님']]) assert.ok(!isAnswer(id, text), text);
  for (const [id, text] of [['b2', '더현대 아니야?'], ['b2', '더현대 아님?'], ['f4', '4층 아닌가'], ['f4', '3층은 아니고 4층'], ['f5', '4층 말고 5층!'], ['f1', '지하는 아니고 1층'], ['f4', '4층이야, 5층은 아니고']]) assert.ok(isAnswer(id, text), text);
});

test('크리스마스 인사는 빌리지의 정답이 아니다', () => {
  for (const text of ['메리 크리스마스', '크리스마스 분위기 좋다']) assert.ok(!isAnswer('v', text), text);
  for (const text of ['크리스마스 빌리지', '크리스마스 마을', '메리 크리스마스 빌리지', '크리스마스 트리 있는 데']) assert.ok(isAnswer('v', text), text);
  assert.ok(isChat('메리 크리스마스!'));
});

test('도착했다는 말은 "도착했어"와 "도착함"만 알아듣는다', () => {
  for (const text of ['도착했어', '도착함', '도착했어!', ' 도착 했어 ']) assert.ok(isArrival(text), text);
  for (const text of ['도착했어?', '도착함?', '언제 도착해', '아직 도착 안 함', '도착했는데 어디야', '도착']) assert.ok(!isArrival(text), text);
});

// 2026-12-23 테스트에서 실제로 쓴 댓글
test('연습 때 쓴 댓글에 알맞은 종류로 답한다', () => {
  const kind = (id, text) => (isAnswer(id, text) ? 'right' : moodOf(id, text, true) ?? (isChat(text) ? 'chat' : 'wrong'));
  for (const [id, text, want] of [
    ['b2', '더현대 여의도', 'right'], ['b2', '웅', 'yes'], ['b2', '잡으러 간다', 'chase'], ['b2', '도망가지맛!', 'flee'],
    ['b1', '오디야', 'where'], ['b1', '자고있다고?', 'sleep'], ['b1', '푸드코트로 간다', 'right'],
    ['f4', '나 여기 찾을 수 있오', 'find'], ['f4', '4층이구나??', 'right'], ['f5', '먼작귀!', 'right'], ['f5', 'ㅇㅇ', 'short'],
    ['v', '열쇠 힌트 티난다', 'obvious'], ['v', '뉴욕', 'newyork'], ['v', '옥상', 'wrong'], ['v', '크리스마스 빌리지', 'right'],
    ['f6', '카페?', 'wrong'], ['f6', '서점?', 'right'], ['f1', '2', 'number'], ['f1', '1층!', 'right'],
    ['lk', '교보문고', 'wrong'], ['lk', '물품보관소', 'right'],
    ['lk', '지하 1층', 'floor'], ['lk', 'B1', 'floor'], ['lk', '지하 2층', 'wrong'], ['f1', '두 마리', 'number'], ['v', '16번', 'number'],
    ['b1', '모르겠어', 'lost'], ['b1', '못찾겠다', 'lost'], ['b1', '졸려?', 'sleep'], ['b1', '도망가지 마', 'flee'], ['b1', '열쇠 내놔', 'key'], ['f4', '뉴욕', 'wrong'],
  ]) assert.equal(kind(id, text), want, `${id} ${text}`);
  for (const text of ['코엑스', '타임스퀘어?', '화장실인가?', '맛있는 거 파는 데?', '여기 어디지 3층인가', '선글라스 매장', '영등포', '에버랜드', '중국집', '오디오 매장', '여자 옷 가게', '3층에 있지', '뷰티 나라']) {
    assert.equal(kind('f4', text), 'wrong', `${text}는 틀린 장소로 답한다`);
  }
  for (const id of ['b2', 'b1', 'v', 'f1']) assert.equal(moodOf(id, String('0'.repeat(POSTS[id].key.digits)), true), 'number');
});

test('정답 여부나 숫자를 답글로 흘리지 않는다', () => {
  for (const line of REPLIES.number) assert.doesNotMatch(line, /정답|틀림|땡|[0-9]/);
  for (const kind of ['where', 'lost', 'yes', 'short', 'chase', 'flee', 'find', 'sleep', 'key', 'obvious']) {
    for (const line of REPLIES[kind]) assert.doesNotMatch(line, /^(정답|맞음|땡|아님|틀림)/, line);
  }
});

test('비밀번호가 틀렸을 때 놀리는 말은 맞았는지 헷갈리게 하지 않는다', () => {
  assert.match(CODE_WRONG, /틀렸/);
  assert.equal(new Set(REPLIES.code).size, 8);
  for (const line of REPLIES.code) assert.doesNotMatch(line, /가까|맞음|맞았|열림|정답/);
});
