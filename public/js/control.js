// 내가 쓰는 조종 페이지. 열쇠는 이 휴대폰에만 저장한다.
import { h } from './dom.js';
import { current, phase, press, villageDue } from './engine.js';

const NAMES = { b2: '지하 2층 입구', b1: '지하 1층 태국 음식', f4: '4층 핫도그', f5: '치이카와', v: '크리스마스 빌리지', f6: '6층 책', f1: '1층 폭포', lk: '지하 1층 사물함' };
const clock = (at) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' }).format(at);
const root = document.getElementById('app');
const buzz = (pattern) => navigator.vibrate?.(pattern);

let key = '';
try { key = localStorage.getItem('control-key') ?? ''; } catch { /* 저장 못 하면 매번 입력한다 */ }
let game = null;
let devices = [];
let message = '';
let busy = false;
let timer;
let sure = false;
let touchedAt = Date.now();
let blackOpen = false;
let held = 0; // 서버에 맡긴 예약 글의 시각

async function call(body, query = '') {
  const response = await fetch(`/api/control${query}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-control-key': key, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (response.status === 401) throw Object.assign(new Error('열쇠가 맞지 않아요.'), { locked: true });
  if (response.status === 409) throw Object.assign(new Error('그사이 상태가 바뀌었어요. 화면을 새로 맞췄으니 확인하고 다시 눌러 주세요.'), { stale: true });
  if (!response.ok) throw new Error('서버가 답하지 않아요. 잠시 뒤 다시 눌러 주세요.');
  return response.json();
}

async function refresh(withDevices = false) {
  clearTimeout(timer);
  if (document.hidden || !key) return;
  try {
    const next = await call(null, withDevices ? '?devices=1' : '');
    if (next.devices) devices = next.devices;
    game = next;
    hold();
    draw();
  } catch (error) {
    if (error.locked) return askKey(error.message);
    message = '신호가 약해요. 다시 연결하는 중이에요.';
    draw();
  }
  // 켜 둔 채 잊은 화면이 무료 저장소의 읽기 횟수를 다 쓰지 않게 한다.
  const idle = !blackOpen && Date.now() - touchedAt > 20 * 60000;
  timer = setTimeout(refresh, idle ? 120000 : 8000);
}

// 2분 뒤 글을 서버에 맡긴다. 맡긴 뒤에는 이 화면이 꺼져도 올라간다.
function hold() {
  const due = game.state.pending?.at;
  if (!due || due === held) return;
  held = due;
  call({ command: 'wait' }).then(() => refresh(), () => { held = 0; });
}

async function run(command) {
  if (busy || !game) return false;
  busy = true;
  message = '보내는 중';
  draw();
  try {
    const result = await call({ command, step: game.state.step });
    game = result;
    hold();
    message = result.push?.off ? '올렸어요. 알림은 아직 설정되지 않았어요.'
      : result.push ? `${command === 'ping' ? '테스트 알림을 보냈어요' : '올렸어요'}. 알림 ${result.push.sent}대${result.push.failed ? `, 실패 ${result.push.failed}대` : ''}`
        : '됐어요.';
    return true;
  } catch (error) {
    message = error instanceof TypeError ? '신호가 끊겨 보내지 못했을 수 있어요. 화면을 확인하고 다시 눌러 주세요.' : error.message;
    if (error.stale) refresh();
    return false;
  } finally {
    busy = false;
    draw();
  }
}

// 지금 누르면 무슨 일이 생기는지 미리 계산한다.
function preview() {
  const event = press(structuredClone(game.state), Date.now(), game.config);
  if (!event) return null;
  const place = NAMES[event.id];
  if (event.type === 'resume' && !event.id) return '추격 시작 (스토리 먼저, 2분 뒤 새 글)';
  if (game.state.pending) return `기다리지 않고 바로 올리기 (${place})`;
  return {
    start: `게임 시작 (${place})`,
    open: `다음 게시글 올리기 (${place})`,
    resume: `추격 시작 (${place})`,
    rush: `빌리지로 보내기`,
    rest: '토끼 쉬는 스토리 올리기',
    dm: '사물함 번호 메시지 보내기',
  }[event.type];
}

function situation() {
  const { state } = game;
  const place = NAMES[current(state) ?? state.feed.at(-1)];
  return {
    waiting: ['아직 시작 전이에요', '친구가 앱을 설치했는지 확인하고 시작하세요.'],
    guessing: [`친구가 "${place}"를 맞히는 중`, '맞히면 아래 버튼이 켜져요.'],
    chasing: [`맞혔어요! "${place}"로 쫓아가는 중`, '도착하면 버튼을 누르세요.'],
    lunch: ['점심시간이에요', '밥을 다 먹어 갈 때 누르세요.'],
    soon: ['스토리를 올렸어요', `${state.pending ? clock(state.pending.at) : ''}에 새 게시글이 자동으로 올라가요.`],
    rest: ['토끼가 쉬는 중이에요', '2시 20분쯤 누르면 빌리지가 열려요.'],
    code: ['친구가 비밀번호를 누르는 중', '이제 할 일이 없어요.'],
    done: ['사물함을 열었어요! 생일 축하해요', '게임이 끝났어요.'],
  }[phase(state)];
}

function askKey(note = '') {
  key = '';
  const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', id: 'key' });
  root.replaceChildren(h('h1', {}, '토끼 조종'), h('section', {},
    h('form', {
      onsubmit: (event) => {
        event.preventDefault();
        const typed = input.value.trim();
        if (!/^[\x21-\x7e]+$/.test(typed)) return askKey('열쇠는 영문과 숫자로 되어 있어요.');
        key = typed;
        try { localStorage.setItem('control-key', key); } catch { /* 저장 못 하면 매번 입력한다 */ }
        return refresh(true);
      },
    }, h('label', {}, '조종 열쇠', input), h('p', { class: 'warn', role: 'alert' }, note), h('button', { type: 'submit' }, '들어가기'))));
}

let layout = null;
function build() {
  const field = (name, label, props) => {
    const input = h('input', { id: name, autocomplete: 'off', ...props });
    input.value = String(game.config[name] ?? '');
    return [h('label', {}, label, input), input];
  };
  const [lockerLabel, locker] = field('locker', '사물함 번호 (오늘 받은 번호)', { type: 'text', maxlength: '20' });
  const [nameLabel, name] = field('name', '친구 이름 (비워도 됨)', { type: 'text', maxlength: '20' });
  const [villageLabel, villageAt] = field('villageAt', '빌리지로 갈 시각', { type: 'time' });
  const [minutesLabel, minutes] = field('minutes', '한 곳에 걸리는 시간(분)', { type: 'number', min: '1', max: '60' });
  const save = async () => {
    try {
      game = await call({ config: { locker: locker.value, name: name.value, villageAt: villageAt.value, minutes: Number(minutes.value) } });
      message = '저장했어요.';
    } catch (error) {
      message = error instanceof TypeError ? '신호가 끊겨 저장하지 못했어요.' : error.message;
    }
    draw();
  };
  const extra = (command, label) => h('button', { onclick: () => run(command) }, label);
  layout = {
    now: h('p', { class: 'now' }), tip: h('p', { class: 'soft' }), alert: h('p', { class: 'warn', role: 'alert' }),
    go: h('button', { class: 'go', onclick: () => run('next') }),
    message: h('p', { id: 'message', role: 'status' }),
    phones: h('div', { class: 'soft' }),
    reset: h('button', { onclick: () => { if (sure) { sure = false; run('reset'); } else { sure = true; draw(); setTimeout(() => { sure = false; draw(); }, 5000); } } }),
    village: extra('village', '빌리지 바로 열기'), defer: extra('defer', '지금 장소 미루기'), pass: extra('pass', '맞힌 것으로 하기'), ping: extra('ping', '테스트 알림'),
  };
  root.replaceChildren(h('h1', {}, '토끼 조종'),
    h('section', {}, layout.now, layout.tip, layout.alert, layout.go, h('button', { onclick: openBlack }, '검은 화면으로 몰래 누르기'), layout.message),
    h('section', {}, h('h2', {}, '오늘 정할 것'), lockerLabel, nameLabel, h('div', { class: 'two' }, villageLabel, minutesLabel), h('button', { onclick: save }, '저장')),
    h('section', {}, h('h2', {}, '비상 버튼'), h('div', { class: 'two' }, layout.village, layout.defer, layout.pass, layout.ping), layout.reset),
    h('section', {}, h('h2', {}, '접속한 휴대폰'), layout.phones, h('button', { onclick: () => refresh(true) }, '새로 확인')),
    h('section', {}, h('h2', {}, '다른 친구와 내가 볼 주소'), h('p', {}, h('a', { href: '/friend' }, `${location.origin}/friend`)), h('p', { class: 'soft' }, '생일 주인공에게는 이 주소 말고 기본 주소를 보내세요.')));
}

function draw() {
  if (!game) return;
  if (!layout?.go.isConnected) build();
  const { state, config } = game;
  const [now, tip] = situation();
  const next = preview();
  layout.now.textContent = now;
  layout.tip.textContent = tip;
  const alerts = [];
  if (villageDue(state, Date.now(), config)) alerts.push('빌리지로 갈 시간이에요!');
  if (state.started && !config.locker && (state.openedAt.f1 || state.openedAt.v)) alerts.push('사물함 번호를 아직 안 넣었어요.');
  layout.alert.textContent = alerts.join(' ');
  layout.go.textContent = next ?? (phase(state) === 'guessing' ? '친구가 맞히면 켜져요' : '끝');
  layout.go.disabled = busy || !next;
  layout.message.textContent = message;
  layout.village.disabled = busy || !state.started || Boolean(state.openedAt.v);
  layout.defer.disabled = busy || !['f4', 'f5', 'f6'].includes(current(state));
  layout.pass.disabled = busy || !current(state);
  layout.reset.disabled = busy;
  layout.reset.textContent = sure ? '정말 처음부터? 한 번 더 누르세요' : '처음부터 다시 하기 (초기화)';
  layout.phones.replaceChildren(...(devices.length
    ? devices.map((d) => h('p', {}, `${d.guest ? '친구' : '생일 주인공'} · ${d.installed ? '앱으로 열음' : '브라우저로 열음'} · 알림 ${d.push ? '켜짐' : '꺼짐'} · ${Math.max(0, Math.round((Date.now() - d.seenAt) / 60000))}분 전`))
    : [h('p', {}, '아직 접속한 휴대폰이 없어요.')]));
}

// ---------- 검은 화면: 두 번 톡톡 = 다음, 2초 길게 = 나가기 ----------
async function openBlack() {
  blackOpen = true;
  const tip = h('p', {}, '두 번 톡톡 누르면 다음으로 넘어가요. 성공하면 짧게 한 번, 못 했으면 세 번 진동해요. 나가려면 2초 동안 길게 누르세요.');
  let last = 0;
  let hold;
  let lock = null;
  const el = h('div', { class: 'black', role: 'button', 'aria-label': '검은 화면. 두 번 누르면 다음' }, tip);
  const keepAwake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } };
  const awakeAgain = () => !document.hidden && keepAwake();
  const close = () => {
    blackOpen = false;
    clearTimeout(hold);
    document.removeEventListener('visibilitychange', awakeAgain);
    lock?.release();
    if (document.fullscreenElement) document.exitFullscreen();
    el.remove();
    buzz(30);
  };
  el.addEventListener('pointerdown', async (event) => {
    clearTimeout(hold);
    hold = setTimeout(close, 2000);
    if (event.timeStamp - last > 450) {
      last = event.timeStamp;
      return;
    }
    last = 0;
    const ok = !preview() ? false : await run('next');
    buzz(ok ? 120 : [80, 80, 80, 80, 80]);
  });
  for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, () => clearTimeout(hold));
  el.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('visibilitychange', awakeAgain);
  document.body.append(el);
  setTimeout(() => { tip.style.opacity = 0; }, 5000);
  el.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  keepAwake();
}

document.addEventListener('visibilitychange', () => refresh());
document.addEventListener('pointerdown', () => {
  const idle = Date.now() - touchedAt > 20 * 60000;
  touchedAt = Date.now();
  if (idle) refresh();
});
if (key) refresh(true);
else askKey();
