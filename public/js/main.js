// 친구 휴대폰: 서버에서 상태를 받아 화면을 열고, 설치와 알림을 안내한다.
import { createApp } from './app.js';
import { h } from './dom.js';
import { phase } from './engine.js';
import { createBar } from './host.js';
import { getKey } from './remote.js';

const POLL = { waiting: 15000, chasing: 6000, soon: 5000, done: 60000 };
const IDLE = 20 * 60000; // 이만큼 손대지 않고 켜 두면 서버에 뜸하게 묻는다.
// 초대 링크는 /열쇠/yellny, /열쇠/hannah 모양이다. 설치한 앱도 같은 주소로 열려 열쇠가 이어진다.
const [, invite = '', place = ''] = location.pathname.match(/^\/(\w+)\/(yellny|hannah)$/) ?? [];
const role = location.pathname.startsWith('/me') ? 'host' : place === 'hannah' ? 'guest' : 'star';
const host = role === 'host';
if (host && !getKey()) location.replace('/control#me'); // 내 화면은 조종 열쇠가 있어야 열린다.
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const agent = navigator.userAgent;
const kakao = /KAKAOTALK/i.test(agent);
const iphone = /iPhone|iPad|iPod/.test(agent);
const samsung = /SamsungBrowser/.test(agent);
const pushable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let game = null;
let pushKey = null;
let timer;
let dismissed = false;
let installer = null; // 안드로이드 크롬이 주는 설치 창
let notice = '';
let waiting = false; // 알림을 켜는 중
let registered = false; // 이 휴대폰의 알림 주소를 서버에 알렸음
let touchedAt = Date.now();

const keyHeaders = () => (host ? { 'x-control-key': getKey() } : { 'x-invite-key': invite });

// 화면을 잠가도 끊기지 않게 keepalive로 보낸다.
async function send(path, body) {
  const response = await fetch(path, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', ...keyHeaders() }, body: JSON.stringify(body) });
  // 게임이 새로 시작됐거나 받아 주지 않는 내용이면 다시 보내지 않고 지금 상태를 받는다.
  if (response.status >= 400 && response.status < 500) return load();
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  const next = await response.json();
  // 내 화면은 조종에 필요한 설정까지 갖고 있으므로 친구용 답으로 덮지 않는다.
  return remember(host ? { ...next, config: game.config } : next);
}

function remember(next) {
  if ('pushKey' in next) pushKey = next.pushKey;
  if (!game || next.gameId !== game.gameId || next.rev > game.rev) game = next;
  return game;
}

async function load() {
  const response = await fetch(`/api/${host ? 'control?feed=1&' : 'state?'}${game ? `have=${game.gameId}.${game.rev}` : ''}`, { headers: keyHeaders() });
  if (response.status === 401) {
    if (host) location.replace('/control#me');
    else shut();
  }
  if (!response.ok) throw new Error(`state ${response.status}`);
  const next = await response.json();
  return next.same ? game : remember(next);
}

// 지하에서 신호가 끊겨도 정답이 사라지지 않게 될 때까지 다시 보낸다.
async function insist(body) {
  const { gameId } = game;
  for (let delay = 1500; ; delay = Math.min(delay * 1.5, 10000)) {
    try {
      return await send('/api/play', { gameId, ...body });
    } catch {
      await new Promise((done) => setTimeout(done, delay));
    }
  }
}

const link = {
  comment: ({ at, ...comment }) => insist({ comment }).then((next) => {
    schedule(); // 맞혔으면 새 글을 더 자주 확인한다.
    if (next.trial && next.state.pending) send('/api/play', { gameId: next.gameId, wait: true }).then(sync, () => {}); // 실패해도 화면이 켜지면 이어진다.
    return next;
  }),
  hint: (post, used) => insist({ hint: { post, used } }),
  like: (post, on) => insist({ like: { post, on } }),
  done: () => insist({ done: true }),
  openControl: role === 'guest' ? undefined : () => { location.href = '/control'; },
};

// ---------- 설치와 알림 ----------
function deviceId() {
  try {
    let id = localStorage.getItem('device');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('device', id);
    }
    return id;
  } catch {
    return null;
  }
}

async function hello(subscription) {
  const id = deviceId();
  if (!id) return;
  const response = await fetch('/api/device', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...keyHeaders() },
    body: JSON.stringify({ id, installed, subscription: subscription ?? undefined }),
  });
  if (!response.ok) throw new Error(`device ${response.status}`);
}

const within = (promise, ms, reason) => Promise.race([promise, new Promise((_, fail) => { setTimeout(() => fail(new Error(reason)), ms); })]);

async function register() {
  const registration = await within(navigator.serviceWorker.ready, 20000, '앱 준비가 끝나지 않음');
  const key = Uint8Array.from(atob(pushKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return within(registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), 20000, '알림 서버가 답하지 않음');
}

// 어디서 막혔는지 화면에 보여 준다.
async function turnOn() {
  notice = '알림을 켜는 중이에요. 잠시만 기다려 주세요.';
  waiting = true;
  app.render();
  try {
    await hello((await register()).toJSON());
    registered = true;
    notice = '알림을 켰어요. 새 게시물이 올라오면 알려 드릴게요.';
    dismissed = true;
    setTimeout(() => { notice = ''; app.render(); }, 5000);
  } catch (error) {
    notice = `알림을 켜지 못했어요. 다시 눌러 주세요. (${error.name}: ${error.message})`;
  }
  waiting = false;
  app.render();
}

// 휴대폰마다 막히는 곳이 달라, 켜는 곳과 함께 어디서 막혔는지도 적는다.
const BROWSER = samsung ? '삼성 인터넷' : '크롬';
const howToAllow = (why) => (iphone
  ? `${why} 아이폰 설정 → 알림 → 솜솜스타그램에서 알림을 켜 주세요.`
  : `${why} 앱 아이콘을 길게 눌러 앱 정보 → 알림을 켜고, ${BROWSER} 설정의 사이트 알림에서도 이 사이트를 허용해 주세요. 그래도 안 되면 앱을 지우고 다시 설치해 주세요.`);

async function subscribe() {
  if (waiting) return;
  waiting = true;
  notice = '휴대폰에 뜬 창에서 "허용"을 눌러 주세요.';
  app.render();
  // 허용 창을 띄우지도, 답하지도 않는 휴대폰이 있다.
  const asked = Notification.requestPermission();
  const answer = await Promise.race([asked, new Promise((done) => { setTimeout(() => done('silent'), 8000); })]).catch(() => 'error');
  waiting = false;
  if (answer === 'granted' || Notification.permission === 'granted') return turnOn();
  asked.then(recover, () => {}); // 늦게라도 허용하면 이어서 켠다.
  notice = howToAllow({ silent: '허용 창이 뜨지 않았어요.', denied: '알림이 차단되어 있어요.' }[answer] ?? '아직 허용되지 않았어요.');
  app.render();
}

// 설정에서 알림을 켜고 돌아왔으면 버튼을 다시 누르지 않아도 등록한다.
async function recover() {
  if (registered || waiting || !installed || !pushable || !pushKey || Notification.permission !== 'granted') return;
  await turnOn();
}

// 안드로이드 크롬에서는 메뉴를 찾지 않고 버튼으로 바로 설치한다.
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installer = event;
  if (game) app.render();
});
addEventListener('appinstalled', () => {
  installer = null;
  dismissed = true;
  app.closeSheet();
  app.render();
  openInstalled();
});

async function install() {
  const prompt = installer;
  installer = null; // 설치 창은 한 번만 쓸 수 있다.
  app.render();
  await prompt.prompt();
}

const step = (...parts) => h('li', {}, parts);
const openSteps = () => [
  step('홈 화면이나 앱 목록에 생긴 ', h('b', {}, '솜솜스타그램'), ' 아이콘으로 다시 여세요.'),
  step(h('b', {}, '알림 받기'), '를 누르고 허용하세요.'),
];
function openInstalled() {
  app.openSheet('설치했어요', h('div', { class: 'guide' }, h('ol', {}, openSteps())));
}
function openGuide() {
  const body = iphone
    ? [step('Safari 주소창 옆 ', h('b', {}, '메뉴 버튼'), '을 누르고 ', h('b', {}, '공유'), '를 누르세요. 공유 버튼이 바로 보이면 그걸 누르세요.'),
      step('목록을 아래로 내려 ', h('b', {}, '홈 화면에 추가'), '를 누르세요.'),
      step(h('b', {}, '웹 앱으로 열기'), '가 보이면 켜고, ', h('b', {}, '추가'), '를 누르세요.'),
      step('홈 화면에 생긴 ', h('b', {}, '솜솜스타그램'), ' 아이콘으로 다시 여세요.'),
      step(h('b', {}, '알림 받기'), '를 누르고 허용하세요.')]
    : [...(samsung
      ? [step('오른쪽 아래 ', h('b', {}, '메뉴(≡)'), '를 누르세요.'),
        step(h('b', {}, '현재 페이지 추가'), '를 누르고 ', h('b', {}, '홈 화면'), '을 고르세요.')]
      : [step('오른쪽 위 ', h('b', {}, '메뉴(⋮)'), '를 누르세요.'),
        step(h('b', {}, '설치 및 바로가기 만들기'), '를 누르세요. 안 보이면 ', h('b', {}, '홈 화면에 추가'), '를 찾아보세요.'),
        step('고르는 창이 나오면 바로가기 말고 ', h('b', {}, '설치'), '를 누르세요.')]),
    ...openSteps()];
  app.openSheet('홈 화면에 추가하기', h('div', { class: 'guide' }, h('p', {}, '추가하면 앱처럼 열리고, 새 게시물이 올라올 때 알림이 와요.'), h('ol', {}, body)));
}

function banner() {
  if (notice) return h('aside', { class: 'banner' }, h('p', {}, notice), pushKey && !waiting && !dismissed && Notification.permission !== 'denied' && h('button', { class: 'ask', onclick: subscribe }, '알림 받기'));
  if (dismissed) return null;
  if (kakao) {
    return h('aside', { class: 'banner' },
      h('p', {}, `카카오톡 안에서는 설치할 수 없어요. ${iphone ? 'Safari' : '브라우저'}에서 열어 주세요. 버튼이 안 되면 오른쪽 아래 공유 버튼에서 "${iphone ? 'Safari로 열기' : '다른 브라우저로 열기'}"를 누르세요.`),
      h('button', { class: 'ask', onclick: () => { location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`; } }, `${iphone ? 'Safari' : '브라우저'}로 열기`));
  }
  if (!installed && installer) {
    return h('aside', { class: 'banner' },
      h('p', {}, '앱으로 설치하면 새 게시물 알림을 받을 수 있어요.'),
      h('div', { class: 'row' }, h('button', { class: 'more', onclick: install }, h('strong', {}, '설치하기')), h('button', { class: 'more', onclick: () => { dismissed = true; app.render(); } }, '나중에')));
  }
  if (!installed) {
    return h('aside', { class: 'banner' },
      h('p', {}, '홈 화면에 추가하면 새 게시물 알림을 받을 수 있어요.'),
      h('div', { class: 'row' }, h('button', { class: 'more', onclick: openGuide }, h('strong', {}, '추가하는 방법')), h('button', { class: 'more', onclick: () => { dismissed = true; app.render(); } }, '나중에')));
  }
  if (pushable && pushKey && Notification.permission === 'default') {
    return h('aside', { class: 'banner' }, h('p', {}, '새 게시물이 올라오면 바로 알려 드릴게요.'), h('button', { class: 'ask', onclick: subscribe }, '알림 받기'));
  }
  if (pushable && Notification.permission === 'denied') {
    return h('aside', { class: 'banner' }, h('p', {}, howToAllow('알림이 차단되어 있어요.')));
  }
  return null;
}

// ---------- 시작 ----------
const app = createApp(document.getElementById('app'), link, { user: { role }, banner });
const bar = host && createBar(document.getElementById('host'), {
  getGame: () => game,
  apply: (next) => app.apply(remember(next)),
  sync: () => sync(),
});

// 첫 화면이 준비되면 로고 화면을 걷는다. 너무 짧게 번쩍이지 않게 잠깐은 보여 준다.
const splash = document.getElementById('splash');
function reveal() {
  if (!splash || splash.dataset.done) return;
  splash.dataset.done = '1';
  const stay = Math.max(0, 900 - performance.now());
  setTimeout(() => splash.classList.add('out'), stay);
  setTimeout(() => splash.remove(), stay + 300);
}

// 열쇠가 없거나 틀린 주소로 들어온 화면
let closed = false;
function shut() {
  closed = true;
  document.getElementById('app').replaceChildren(h('p', { class: 'closed' }, '초대받은 친구만 볼 수 있어요. 받은 링크로 다시 들어와 주세요.'));
}

async function sync() {
  clearTimeout(timer);
  if (document.hidden || closed) return;
  try {
    app.apply(await load());
    bar?.draw?.();
  } catch {
    if (!game && !closed) document.getElementById('app').dataset.offline = '';
  }
  if (game) delete document.getElementById('app').dataset.offline;
  reveal();
  schedule();
}

function schedule() {
  clearTimeout(timer);
  // 테스트 모드에서는 맞힌 지 2초 뒤에 새 글이 올라온다.
  const pause = game?.trial && game.state.pending ? 2200 : game ? POLL[phase(game.state)] ?? (role === 'star' ? 15000 : 8000) : 4000;
  timer = setTimeout(sync, Date.now() - touchedAt > IDLE ? Math.max(pause, 120000) : pause);
}

document.addEventListener('visibilitychange', () => { sync(); if (!document.hidden) recover(); });
window.addEventListener('online', sync);
window.addEventListener('pointerdown', () => {
  const idle = Date.now() - touchedAt > IDLE;
  touchedAt = Date.now();
  if (idle) sync();
});
const opened = sync();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data === 'sync') sync();
    if (event.data === 'app?') event.ports[0].postMessage(installed);
  });
  navigator.serviceWorker.register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then((registration) => {
      registration.active?.postMessage('photos');
      return pushable ? registration.pushManager.getSubscription() : null;
    })
    .then(async (subscription) => {
      await hello(subscription?.toJSON());
      registered = Boolean(subscription);
      // 허용은 했는데 등록이 빠진 휴대폰은 앱을 열 때 다시 등록한다.
      await opened;
      await recover();
    })
    .catch(() => {}); // 알림 준비가 안 돼도 게임은 할 수 있다.
}
