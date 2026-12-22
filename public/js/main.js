// 친구 휴대폰: 서버에서 상태를 받아 화면을 열고, 설치와 알림을 안내한다.
import { createApp } from './app.js';
import { h } from './dom.js';

const POLL = { waiting: 15000, chasing: 6000, soon: 4000, done: 60000 };
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const agent = navigator.userAgent;
const kakao = /KAKAOTALK/i.test(agent);
const iphone = /iPhone|iPad|iPod/.test(agent);
const pushable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let game = null;
let pushKey = null;
let timer;
let dismissed = false;
let notice = '';

async function send(path, body) {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (response.status === 409) return load();
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return remember(await response.json());
}

function remember(next) {
  game = next;
  if ('pushKey' in next) pushKey = next.pushKey;
  return next;
}

async function load() {
  const response = await fetch('/api/state');
  if (!response.ok) throw new Error(`state ${response.status}`);
  return remember(await response.json());
}

// 지하에서 신호가 끊겨도 정답이 사라지지 않게 될 때까지 다시 보낸다.
async function insist(body) {
  for (let delay = 1500; ; delay = Math.min(delay * 1.5, 10000)) {
    try {
      return await send('/api/play', { gameId: game.gameId, ...body });
    } catch {
      await new Promise((done) => setTimeout(done, delay));
    }
  }
}

const link = {
  solve: (id) => insist({ solved: id }),
  done: () => insist({ done: true }),
  openControl: () => { location.href = '/control'; },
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
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, installed, subscription: subscription ?? undefined }),
  });
  if (!response.ok) throw new Error(`device ${response.status}`);
}

async function subscribe() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    notice = '알림이 꺼져 있어요. 휴대폰 설정에서 토끼스타그램 알림을 켜 주세요.';
    app.render();
    return;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(pushKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await hello(subscription.toJSON());
    notice = '';
    dismissed = true;
  } catch {
    notice = '알림을 켜지 못했어요. 잠시 뒤 다시 눌러 주세요.';
  }
  app.render();
}

const step = (...parts) => h('li', {}, parts);
function openGuide() {
  const body = iphone
    ? [step('Safari 아래쪽(또는 주소창 옆 메뉴)에서 ', h('b', {}, '공유 버튼'), '을 누르세요.'),
      step('목록에서 ', h('b', {}, '홈 화면에 추가'), '를 누르세요. 안 보이면 목록을 아래로 내려 보세요.'),
      step('홈 화면에 생긴 ', h('b', {}, '토끼스타그램'), ' 아이콘으로 다시 여세요.'),
      step(h('b', {}, '알림 받기'), '를 누르고 허용하세요.')]
    : [step('브라우저 메뉴에서 ', h('b', {}, '홈 화면에 추가'), ' 또는 ', h('b', {}, '앱 설치'), '를 누르세요.'),
      step('홈 화면의 ', h('b', {}, '토끼스타그램'), ' 아이콘으로 다시 여세요.'),
      step(h('b', {}, '알림 받기'), '를 누르고 허용하세요.')];
  app.openSheet('홈 화면에 추가하기', h('div', { class: 'guide' }, h('p', {}, '추가하면 앱처럼 열리고, 새 게시물이 올라올 때 알림이 와요.'), h('ol', {}, body)));
}

function banner() {
  if (notice) return h('aside', { class: 'banner' }, h('p', {}, notice), pushKey && Notification.permission !== 'denied' && h('button', { class: 'ask', onclick: subscribe }, '알림 받기'));
  if (dismissed) return null;
  if (kakao) {
    return h('aside', { class: 'banner' },
      h('p', {}, `카카오톡 안에서는 설치할 수 없어요. ${iphone ? 'Safari' : '브라우저'}에서 열어 주세요. 버튼이 안 되면 오른쪽 아래 공유 버튼에서 "${iphone ? 'Safari로 열기' : '다른 브라우저로 열기'}"를 누르세요.`),
      h('button', { class: 'ask', onclick: () => { location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`; } }, `${iphone ? 'Safari' : '브라우저'}로 열기`));
  }
  if (!installed) {
    return h('aside', { class: 'banner' },
      h('p', {}, '홈 화면에 추가하면 새 게시물 알림을 받을 수 있어요.'),
      h('div', { class: 'row' }, h('button', { class: 'more', onclick: openGuide }, h('strong', {}, '추가하는 방법')), h('button', { class: 'more', onclick: () => { dismissed = true; app.render(); } }, '나중에')));
  }
  if (pushable && pushKey && Notification.permission === 'default') {
    return h('aside', { class: 'banner' }, h('p', {}, '새 게시물이 올라오면 바로 알려 드릴게요.'), h('button', { class: 'ask', onclick: subscribe }, '알림 받기'));
  }
  return null;
}

// ---------- 시작 ----------
const app = createApp(document.getElementById('app'), link, { banner });

async function sync() {
  clearTimeout(timer);
  if (document.hidden) return;
  try {
    app.apply(await load());
  } catch {
    if (!game) document.getElementById('app').dataset.offline = '';
  }
  if (game) delete document.getElementById('app').dataset.offline;
  timer = setTimeout(sync, game ? POLL[app.phase()] ?? 15000 : 4000);
}

document.addEventListener('visibilitychange', sync);
window.addEventListener('online', sync);
sync();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => event.data === 'sync' && sync());
  navigator.serviceWorker.register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then((registration) => (pushable ? registration.pushManager.getSubscription() : null))
    .then((subscription) => hello(subscription?.toJSON()))
    .catch(() => {}); // 알림 준비가 안 돼도 게임은 할 수 있다.
}
