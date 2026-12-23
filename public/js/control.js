// 내가 쓰는 조종 페이지. 열쇠는 이 휴대폰에만 저장한다.
import { h } from './dom.js';
import { current, phase, villageDue } from './engine.js';
import { call, clock, getKey, hold, NAMES, nextEvent, place, REST, sentMessage, setKey } from './remote.js';

const root = document.getElementById('app');
const buzz = (pattern) => navigator.vibrate?.(pattern);

let game = null;
let devices = [];
let links = {};
let message = '';
let busy = false;
let restUntil = 0; // 방금 진행했으면 잠깐 잠근다.
let timer;
let sure = false;
let touchedAt = Date.now();
let blackOpen = false;

async function refresh(withDevices = false) {
  clearTimeout(timer);
  if (document.hidden || !getKey()) return;
  try {
    const next = await call(null, withDevices ? '?devices=1' : '');
    if (next.devices) devices = next.devices;
    if (next.links) links = next.links;
    game = next;
    hold(game, () => refresh());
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

async function run(command) {
  if (busy || !game || (command === 'next' && Date.now() < restUntil)) return false;
  busy = true;
  message = '보내는 중';
  draw();
  try {
    const result = await call({ command, step: game.state.step });
    game = result;
    hold(game, () => refresh());
    if (command === 'next') {
      restUntil = Date.now() + REST;
      setTimeout(draw, REST);
    }
    message = sentMessage(result.push, command === 'ping' ? '테스트 알림을 보냈어요' : '올렸어요');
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

// 친구 화면만 따로 돌아가는 테스트 게임을 켜고 끈다.
async function toggleTrial() {
  if (busy || !game) return;
  busy = true;
  const on = !game.trialOn;
  message = '보내는 중';
  draw();
  try {
    game = await call({ trial: on });
    message = on ? '테스트 모드를 켰어요.' : '테스트 모드를 껐어요.';
  } catch (error) {
    message = error instanceof TypeError ? '신호가 끊겼어요. 화면을 확인하고 다시 눌러 주세요.' : error.message;
    if (error.stale) refresh();
  }
  busy = false;
  draw();
}

// 지금 누르면 무슨 일이 생기는지 미리 계산한다.
function preview() {
  const event = nextEvent(game);
  if (!event) return null;
  const target = NAMES[event.id];
  if (event.type === 'resume' && !event.id) return '추격 시작 (스토리 먼저, 2분 뒤 새 글)';
  if (game.state.pending) return `기다리지 않고 바로 올리기 (${target})`;
  return {
    start: `게임 시작 (${target})`,
    open: `다음 게시글 올리기 (${target})`,
    resume: `추격 시작 (${target})`,
    rush: `빌리지로 보내기`,
    rest: '토끼 쉬는 스토리 올리기',
    dm: '사물함 번호 메시지 보내기',
  }[event.type];
}

function situation() {
  const { state } = game;
  const spot = place(game);
  return {
    waiting: ['아직 시작 전이에요', '친구가 앱을 설치했는지 확인하고 시작하세요.'],
    guessing: [`친구가 "${spot}"를 맞히는 중`, '맞히면 아래 버튼이 켜져요.'],
    chasing: [`맞혔어요! "${spot}"로 쫓아가는 중`, '도착하면 버튼을 누르세요.'],
    lunch: ['점심시간이에요', '밥을 다 먹어 갈 때 누르세요.'],
    soon: ['스토리를 올렸어요', `${state.pending ? clock(state.pending.at) : ''}에 새 게시글이 자동으로 올라가요.`],
    rest: ['토끼가 쉬는 중이에요', '2시 20분쯤 누르면 빌리지가 열려요.'],
    code: ['친구가 비밀번호를 누르는 중', '이제 할 일이 없어요.'],
    done: ['사물함을 열었어요! 생일 축하해요', '게임이 끝났어요.'],
  }[phase(state)];
}

const title = () => h('h1', {}, h('img', { src: '/icons/logo.svg', alt: '', width: '32', height: '32' }), '조종 설정');

function askKey(note = '') {
  setKey('');
  const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', id: 'key' });
  root.replaceChildren(title(), h('section', {},
    h('form', {
      onsubmit: (event) => {
        event.preventDefault();
        const typed = input.value.trim();
        if (!/^[\x21-\x7e]+$/.test(typed)) return askKey('열쇠는 영문과 숫자로 되어 있어요.');
        setKey(typed);
        // 인스타 모드를 열려다 온 것이면 열쇠를 넣은 뒤 그 화면으로 돌아간다.
        return refresh(true).then(() => { if (getKey() && game && location.hash === '#me') location.replace('/me'); });
      },
    }, h('label', {}, '조종 열쇠', input), h('p', { class: 'warn', role: 'alert' }, note), h('button', { type: 'submit' }, '들어가기'))));
}

async function copy(button, text) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = '복사됨';
  } catch {
    button.textContent = '길게 눌러 복사';
  }
  setTimeout(() => { button.textContent = label; }, 2000);
}

// 토끼 답변을 다듬을 때 쓰도록 주고받은 댓글을 글로 모은다. 복사가 막힌 휴대폰을 위해 화면에도 보여 준다.
async function copyTalk(button) {
  try {
    const talk = await call(null, '?talk=1');
    const part = (name, comments) => [`[${name}] 댓글 ${comments.length}개`, ...comments.map((c) => `${NAMES[c.post] ?? c.post} | ${c.who === 'rabbit' ? '토끼' : game.config.names[c.who]}: ${c.text.replace(/\n/g, ' / ')}${c.right ? ' (정답)' : ''}`)].join('\n');
    layout.talk.value = `${part('테스트', talk.trial)}\n\n${part('실제 게임', talk.real)}`;
    layout.talk.hidden = false;
    await copy(button, layout.talk.value);
  } catch (error) {
    message = error instanceof TypeError ? '신호가 끊겨 댓글을 가져오지 못했어요.' : error.message;
    draw();
  }
}

let layout = null;
function build() {
  const field = (name, label, props) => {
    const input = h('input', { id: name, autocomplete: 'off', ...props });
    input.value = String(game.config[name] ?? game.config.names[name] ?? '');
    return [h('label', {}, label, input), input];
  };
  const [lockerLabel, locker] = field('locker', '사물함 번호 (오늘 받은 번호)', {
    type: 'text', inputmode: 'numeric', maxlength: '20', placeholder: '숫자만', oninput: () => { locker.value = locker.value.replace(/\D/g, ''); },
  });
  const [starLabel, star] = field('star', '생일 주인공 아이디', { type: 'text', maxlength: '20' });
  const [guestLabel, guest] = field('guest', '친구 아이디', { type: 'text', maxlength: '20' });
  const [hostLabel, host] = field('host', '내 아이디', { type: 'text', maxlength: '20' });
  const [villageLabel, villageAt] = field('villageAt', '빌리지로 갈 시각', { type: 'time' });
  const [minutesLabel, minutes] = field('minutes', '한 곳에 걸리는 시간(분)', { type: 'number', min: '1', max: '60' });
  const save = async () => {
    try {
      game = await call({ config: { locker: locker.value, names: { star: star.value, guest: guest.value, host: host.value }, villageAt: villageAt.value, minutes: Number(minutes.value) } });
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
    trial: h('button', { onclick: toggleTrial }), trialTip: h('p', { class: 'soft' }),
    phones: h('div', { class: 'soft' }),
    talk: h('textarea', { readonly: '', rows: '8', hidden: true, 'aria-label': '주고받은 댓글' }),
    reset: h('button', { onclick: () => { if (sure) { sure = false; run('reset'); } else { sure = true; draw(); setTimeout(() => { sure = false; draw(); }, 5000); } } }),
    village: extra('village', '빌리지 바로 열기'), defer: extra('defer', '지금 장소 미루기'), pass: extra('pass', '맞힌 것으로 하기'), ping: extra('ping', '테스트 알림'),
  };
  const mode = (name, tip) => [h('strong', {}, name), h('small', {}, tip)];
  root.replaceChildren(title(),
    h('section', {}, h('h2', {}, '진행 화면 고르기'),
      h('a', { class: 'mode main', href: '/me' }, mode('인스타 모드 (메인)', '피드를 보면서 아래 버튼으로 진행해요')),
      h('button', { class: 'mode', onclick: openBlack }, mode('검은 모드 (보조)', '꺼진 화면처럼 보여요. 두 번 톡톡 누르면 진행돼요'))),
    h('section', {}, layout.now, layout.tip, layout.alert, layout.go, layout.message),
    h('section', {}, h('h2', {}, '오늘 정할 것'), lockerLabel, h('div', { class: 'two' }, villageLabel, minutesLabel, starLabel, guestLabel, hostLabel), h('button', { onclick: save }, '저장')),
    h('section', {}, h('h2', {}, '테스트 모드'), layout.trialTip, layout.trial,
      h('button', { onclick: (event) => copyTalk(event.target) }, '댓글 복사'), layout.talk,
      h('p', { class: 'soft' }, '테스트를 꺼도 마지막 댓글은 남아 있어요. 다시 켜면 지워져요.')),
    h('section', {}, h('h2', {}, '비상 버튼'), h('div', { class: 'two' }, layout.village, layout.defer, layout.pass, layout.ping), layout.reset),
    h('section', {}, h('h2', {}, '접속한 휴대폰'), layout.phones, h('button', { onclick: () => refresh(true) }, '새로 확인')),
    h('section', {}, h('h2', {}, '들어오는 주소'), Object.entries(links).map(([who, path]) => h('div', { class: 'invite' },
      h('p', {}, h('strong', {}, game.config.names[who]), h('a', { href: path }, location.origin + path)),
      who !== 'host' && h('button', { onclick: (event) => copy(event.target, location.origin + path) }, '복사'))),
    h('p', { class: 'soft' }, '링크마다 그 사람의 열쇠가 들어 있으니 본인에게만 보내세요. 내 주소는 조종 열쇠를 넣은 휴대폰에서만 열려요.')));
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
  layout.go.disabled = busy || Date.now() < restUntil || !next;
  layout.message.textContent = message;
  layout.village.disabled = busy || !state.started || Boolean(state.openedAt.v);
  layout.defer.disabled = busy || !['f4', 'f5', 'f6'].includes(current(state));
  layout.pass.disabled = busy || !current(state);
  const playing = state.started && !state.doneAt;
  const friend = config.names.guest;
  layout.trial.disabled = busy || (playing && !game.trialOn);
  layout.trial.textContent = game.trialOn ? '테스트 모드 끄기' : '테스트 모드 켜기';
  layout.trialTip.textContent = game.trialOn
    ? `켜져 있어요. ${friend} 화면과 내 화면에서만 테스트 게임이 진행돼요. 게임을 시작하면 저절로 꺼져요.`
    : playing ? '실제 게임을 초기화한 뒤에 켤 수 있어요.' : `켜면 ${friend} 링크에서 주인공처럼 끝까지 해 볼 수 있고, 내 화면에도 함께 보여요. 실제 게임과 주인공 화면에는 영향이 없어요.`;
  layout.reset.disabled = busy;
  layout.reset.textContent = sure ? '정말 처음부터? 한 번 더 누르세요' : '처음부터 다시 하기 (초기화)';
  layout.phones.replaceChildren(...(devices.length
    ? devices.map((d) => h('p', {}, `${game.config.names[d.role]} · ${d.installed ? '앱으로 열음' : '브라우저로 열음'} · 알림 ${d.push ? '켜짐' : '꺼짐'} · ${Math.max(0, Math.round((Date.now() - d.seenAt) / 60000))}분 전`))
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
if (getKey()) refresh(true);
else askKey();
