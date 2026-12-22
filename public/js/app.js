// 친구가 보는 화면. 게임 상태는 link(서버 또는 미리보기)에서 받고, 댓글과 수첩은 휴대폰에 남긴다.
import { CODE_HASH, DM, ENDING, isAnswer, isChat, POSTS, REPLIES, STORIES } from './content.js';
import { h, icon } from './dom.js';
import { current, phase } from './engine.js';
import { FEED } from './feed.js';
import { startFireworks } from './fireworks.js';
import { draw, openSave } from './save.js';
import { isPast, postTime } from './time.js';

const RABBIT = 'urabbit';
const AVATAR = 'icons/icon-192.png';
const CLUES = Object.entries(POSTS).filter(([, post]) => post.key);
// 게임이 얼마나 나아갔는지. 늘기만 한다.
const progress = (s) => s.step + Object.keys(s.solvedAt).length + (s.doneAt ? 1 : 0);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function sha256(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function createApp(root, link, { now = Date.now, banner } = {}) {
  let game = null;
  let save = null;
  let view = 'home';
  let sheet = null; // {el, refresh}
  let typing = null; // 토끼가 답글을 쓰고 있는 게시물
  const cards = new Map();

  // ---------- 틀 ----------
  const feedEl = h('div', { class: 'feed' });
  const screen = h('main', { class: 'screen' });
  const nav = h('nav', { class: 'nav', 'aria-label': '메뉴' });
  root.append(screen, nav);

  // 게임 안에서 친구를 나타내는 계정. 사진 대신 사람 모양 아이콘을 쓴다.
  const ME = null;
  const me = () => game.config.name || '나';
  const avatar = (user, size = 'md') => user === RABBIT
    ? h('img', { class: `avatar ${size}`, src: AVATAR, alt: '' })
    : user === null ? h('span', { class: `avatar ${size} me` }, icon('person'))
      : h('span', { class: `avatar ${size} letter`, style: `--hue:${[...user].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360}` }, user[0].toUpperCase());

  function go(next) {
    view = next;
    closeSheet();
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    if (!game) return;
    renderNav();
    if (view === 'home') renderHome();
    if (view === 'profile') renderProfile();
    if (view === 'me') renderMe();
    if (view === 'dm') renderDm();
    sheet?.refresh?.();
  }

  function renderNav() {
    const dmNew = game.state.arrivedAt.lk && !save.data.dmSeen;
    const tab = (id, name, label, onclick, dot) =>
      h('button', { class: view === id ? 'on' : '', 'aria-label': label, 'aria-current': view === id ? 'page' : null, onclick }, icon(name), dot && h('i', { class: 'dot' }));
    nav.replaceChildren(
      tab('home', 'home', '홈', () => (view === 'home' ? window.scrollTo({ top: 0, behavior: 'smooth' }) : go('home'))),
      tab('key', 'key', '열쇠 수첩', openNotebook),
      tab('dm', 'send', '메시지', () => go('dm'), dmNew),
      tab('me', 'person', '내 프로필', () => go('me')),
    );
  }

  // ---------- 홈 ----------
  function renderHome() {
    if (!feedEl.isConnected || screen.firstChild?.dataset.view !== 'home') {
      screen.replaceChildren(
        h('header', { class: 'top', 'data-view': 'home' }, h('h1', { class: 'logo' }, '토끼스타그램')),
        h('div', { class: 'stories' }),
        h('div', { class: 'slot' }),
        feedEl,
      );
    }
    renderStories(screen.querySelector('.stories'));
    screen.querySelector('.slot').replaceChildren(...[banner?.()].filter(Boolean));

    const { feed } = game.state;
    const wanted = [...feed].reverse().map((id) => ({ key: id, make: () => rabbitCard(id) }));
    for (const post of FEED.filter((p) => isPast(p.date, now()))) wanted.push({ key: post.user, make: () => plainCard(post) });
    for (const [key, card] of cards) {
      if (!wanted.some((w) => w.key === key)) {
        card.el.remove();
        cards.delete(key);
      }
    }
    let previous = null;
    for (const { key, make } of wanted) {
      if (!cards.has(key)) cards.set(key, make());
      const { el, refresh } = cards.get(key);
      refresh();
      const place = previous ? previous.nextSibling : feedEl.firstChild;
      if (place !== el) feedEl.insertBefore(el, place);
      previous = el;
    }
  }

  function renderStories(el) {
    const { story } = game.state;
    if (!game.state.started) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const fresh = story && story.at > save.data.storySeen;
    el.replaceChildren(
      h('button', { class: `story ${story ? (fresh ? 'fresh' : 'seen') : 'none'}`, disabled: !story, onclick: openStory },
        h('span', { class: 'ring' }, avatar(RABBIT, 'lg')), h('span', {}, RABBIT)),
    );
  }

  function carousel(photos, label) {
    const track = h('div', { class: 'track', tabindex: '0', 'aria-label': `${label} 사진 ${photos.length}장` },
      photos.map((p, i) => h('img', { src: `photos/${p}.webp`, alt: `${label} 사진 ${i + 1}`, loading: i === 0 ? 'eager' : 'lazy', width: '1080', height: '1080' })));
    if (photos.length === 1) return h('div', { class: 'photos' }, track);
    const count = h('span', { class: 'count' }, `1/${photos.length}`);
    const dots = h('div', { class: 'dots' }, photos.map((_, i) => h('i', { class: i === 0 ? 'on' : '' })));
    track.addEventListener('scroll', () => {
      const at = Math.round(track.scrollLeft / track.clientWidth);
      count.textContent = `${at + 1}/${photos.length}`;
      [...dots.children].forEach((dot, i) => dot.classList.toggle('on', i === at));
    }, { passive: true });
    return h('div', { class: 'photos' }, track, count, dots);
  }

  const likeButton = (id, onchange) => {
    const button = h('button', { class: 'act like', 'aria-label': '좋아요', 'aria-pressed': String(Boolean(save.data.likes[id])) }, icon('heart'));
    button.addEventListener('click', () => {
      save.data.likes[id] = !save.data.likes[id];
      save.commit();
      button.setAttribute('aria-pressed', String(save.data.likes[id]));
      onchange?.();
    });
    return button;
  };

  const rabbitLink = () => h('button', { class: 'user', 'aria-label': `${RABBIT} 프로필`, onclick: () => go('profile') }, avatar(RABBIT), h('strong', {}, RABBIT));

  function rabbitCard(id) {
    const post = POSTS[id];
    const status = h('div', { class: 'status' });
    const talk = h('div', { class: 'talk' });
    const time = h('time', { class: 'when' });
    const el = h('article', { class: 'post rabbit', id: `post-${id}` },
      h('header', {}, rabbitLink()),
      carousel(post.photos, '토끼'),
      h('div', { class: 'body' },
        h('div', { class: 'acts' }, likeButton(id), h('button', { class: 'act', 'aria-label': '댓글', onclick: () => openComments(id) }, icon('comment'))),
        // 숨은 숫자라서 내가 눌러도 숫자는 바뀌지 않는다.
        h('p', { class: 'likes' }, `좋아요 ${post.likes}개`),
        h('p', { class: 'caption' }, h('strong', {}, RABBIT), ' ', post.caption.join('\n')),
        post.key && h('button', { class: 'clue', onclick: openNotebook }, icon('key'), `${post.key.order} · 숫자 ${post.key.digits}개가 숨어 있음`),
        status, talk, time));
    const refresh = () => {
      const { solvedAt, arrivedAt, openedAt } = game.state;
      const list = save.data.comments[id] ?? [];
      time.textContent = postTime(openedAt[id]);
      const guess = current(game.state) === id;
      status.replaceChildren(guess
        ? h('button', { class: 'ask', onclick: () => openComments(id) }, '여기가 어디인지 댓글로 맞혀 보기')
        : h('p', { class: 'found' }, arrivedAt[id] ? '찾았지만 도망감' : solvedAt[id] ? '맞혔다! 이제 잡으러 가자' : ''));
      talk.replaceChildren(
        ...list.slice(-2).map((c) => h('p', {}, h('strong', {}, c.who === 'me' ? me() : RABBIT), ' ', c.text)),
        list.length > 2 ? h('button', { class: 'more', onclick: () => openComments(id) }, `댓글 ${list.length}개 모두 보기`) : '',
      );
    };
    return { el, refresh };
  }

  function plainCard(post) {
    const likes = h('p', { class: 'likes' });
    const count = () => { likes.textContent = `좋아요 ${post.likes + (save.data.likes[post.user] ? 1 : 0)}개`; };
    const el = h('article', { class: 'post' },
      h('header', {}, avatar(post.user), h('strong', {}, post.user)),
      carousel(post.photos, post.user),
      h('div', { class: 'body' },
        h('div', { class: 'acts' }, likeButton(post.user, count)),
        likes,
        h('p', { class: 'caption' }, h('strong', {}, post.user), ' ', post.caption),
        h('time', { class: 'when' }, post.date)));
    return { el, refresh: count };
  }

  // ---------- 아래에서 올라오는 창 ----------
  function openSheet(title, body, refresh, className = '') {
    closeSheet();
    const el = h('div', { class: `sheet ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('button', { class: 'dim', 'aria-label': '닫기', onclick: closeSheet }),
      h('section', {}, h('header', {}, h('h2', {}, title), h('button', { class: 'act', 'aria-label': '닫기', onclick: closeSheet }, icon('close'))), body));
    sheet = { el, refresh };
    document.body.classList.add('locked');
    root.append(el);
    refresh?.();
  }
  function closeSheet() {
    sheet?.el.remove();
    sheet = null;
    document.body.classList.remove('locked');
  }
  window.addEventListener('keydown', (event) => event.key === 'Escape' && closeSheet());

  // ---------- 댓글 ----------
  function addComment(id, who, text) {
    (save.data.comments[id] ??= []).push({ who, text, at: now() });
    save.commit();
  }

  async function rabbitSays(id, lines, delay = 1100) {
    for (const line of lines) {
      typing = id;
      render();
      await wait(delay);
      typing = null;
      addComment(id, 'rabbit', line);
      render();
    }
  }

  const say = (kind) => draw(save.data.bags, kind, REPLIES[kind]);

  async function comment(id, text) {
    addComment(id, 'me', text);
    render();
    const guessing = current(game.state) === id;
    if (guessing && isAnswer(id, text)) {
      const sent = link.solve(id);
      await rabbitSays(id, [say('right')]);
      apply(await sent);
      return;
    }
    await rabbitSays(id, [say(guessing && !isChat(text) ? 'wrong' : 'chat')]);
  }

  async function hint(id) {
    const used = save.data.hints[id] ?? 0;
    const lines = POSTS[id].hints;
    if (used >= lines.length) return;
    save.data.hints[id] = used + 1;
    save.commit();
    await rabbitSays(id, [say('hint'), lines[used]], 800);
  }

  function openComments(id) {
    const list = h('div', { class: 'comments', 'aria-live': 'polite' });
    const input = h('input', { type: 'text', placeholder: '댓글 달기', 'aria-label': '댓글', maxlength: '80', autocomplete: 'off', enterkeyhint: 'send' });
    const send = h('button', { type: 'submit' }, '게시');
    const hintButton = h('button', { type: 'button', class: 'hint', onclick: () => hint(id) });
    const form = h('form', {
      class: 'write',
      onsubmit: (event) => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text || typing) return;
        input.value = '';
        comment(id, text);
      },
    }, input, send);
    let shown = -1;
    const line = (who, text, at) => h('div', { class: 'line' }, avatar(who === 'me' ? ME : RABBIT, 'sm'),
      h('div', {}, h('p', {}, h('strong', {}, who === 'me' ? me() : RABBIT), ' ', text), at && h('time', {}, postTime(at))));
    openSheet('댓글', h('div', { class: 'talkbox' }, list, hintButton, form), () => {
      const items = save.data.comments[id] ?? [];
      const guessing = current(game.state) === id;
      const left = POSTS[id].hints.length - (save.data.hints[id] ?? 0);
      list.replaceChildren(
        line('rabbit', POSTS[id].caption.join('\n'), game.state.openedAt[id]),
        ...items.map((c) => line(c.who, c.text, c.at)),
        typing === id ? h('p', { class: 'typing' }, `${RABBIT}님이 입력 중`) : '',
      );
      hintButton.hidden = !guessing;
      hintButton.disabled = Boolean(typing) || left === 0;
      hintButton.textContent = left > 0 ? `힌트 보기 (${left}번 남음)` : '힌트를 다 썼음';
      send.disabled = Boolean(typing);
      if (items.length !== shown || typing) list.scrollTop = list.scrollHeight;
      shown = items.length;
    }, 'tall');
    if (matchMedia('(hover: hover)').matches) input.focus();
  }

  // ---------- 스토리 ----------
  function openStory() {
    const { story } = game.state;
    if (!story) return;
    save.data.storySeen = Math.max(save.data.storySeen, story.at);
    save.commit();
    const { photo, lines } = STORIES[story.id];
    let at = -1;
    let timer;
    const bars = h('div', { class: 'bars' }, lines.map(() => h('i')));
    const text = h('p', { class: 'say', 'aria-live': 'polite' });
    const close = () => {
      clearTimeout(timer);
      el.remove();
      render();
    };
    const step = (by) => {
      clearTimeout(timer);
      at = Math.max(0, at + by);
      if (at >= lines.length) return close();
      text.textContent = lines[at];
      [...bars.children].forEach((bar, i) => { bar.className = i < at ? 'full' : i === at ? 'run' : ''; });
      timer = setTimeout(() => step(1), 3500);
      return undefined;
    };
    const el = h('div', { class: 'viewer', role: 'dialog', 'aria-label': '스토리' },
      h('img', { src: `photos/${photo}.webp`, alt: '' }), bars,
      h('div', { class: 'who' }, avatar(RABBIT, 'sm'), h('strong', {}, RABBIT), h('time', {}, postTime(story.at))),
      text,
      h('button', { class: 'prev', 'aria-label': '이전', onclick: () => step(-1) }),
      h('button', { class: 'next', 'aria-label': '다음', onclick: () => step(1) }),
      h('button', { class: 'act shut', 'aria-label': '닫기', onclick: close }, icon('close')));
    root.append(el);
    step(1);
  }

  // ---------- 열쇠 수첩 ----------
  const digitsRow = () => h('div', { class: 'digits', 'aria-hidden': 'true' }, CLUES.map(([id, { key }]) =>
    h('span', {}, [...(save.data.digits[id] ?? '').padEnd(key.digits, '·')].map((d) => h('b', {}, d)))));

  function openNotebook() {
    const row = digitsRow();
    const rows = CLUES.map(([id, { key }]) => {
      const open = Boolean(game.state.openedAt[id]);
      const input = h('input', {
        type: 'text', inputmode: 'numeric', maxlength: String(key.digits), placeholder: '?'.repeat(key.digits), disabled: !open,
        autocomplete: 'off', id: `digit-${id}`,
        oninput: () => {
          input.value = input.value.replace(/\D/g, '');
          save.data.digits[id] = input.value;
          save.commit();
          row.replaceChildren(...digitsRow().childNodes);
        },
      });
      input.value = save.data.digits[id] ?? '';
      return h('div', { class: 'clue-row' },
        h('label', { for: `digit-${id}` }, key.order, h('small', {}, open ? `숫자 ${key.digits}개` : '아직 못 봄')), input);
    });
    openSheet('열쇠 수첩', h('div', { class: 'notebook' },
      h('p', {}, '열쇠 표시가 있는 게시물마다 숫자가 숨어 있어요. 찾은 숫자를 적어 두세요. 적은 숫자가 맞는지는 알려 주지 않아요.'),
      row, rows));
  }

  // ---------- 프로필 ----------
  const counts = (rows) => h('dl', {}, rows.map(([k, v]) => h('div', {}, h('dd', {}, String(v)), h('dt', {}, k))));

  function renderProfile() {
    const { feed } = game.state;
    let hold;
    const face = h('div', { class: 'face' }, avatar(RABBIT, 'xl'));
    // 비상용: 길게 누르면 조종 페이지로 간다. 열쇠를 모르면 쓸 수 없다.
    face.addEventListener('pointerdown', () => { hold = setTimeout(() => link.openControl?.(), 1500); });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) face.addEventListener(type, () => clearTimeout(hold));
    face.addEventListener('contextmenu', (event) => event.preventDefault());
    screen.replaceChildren(
      h('header', { class: 'top', 'data-view': 'profile' }, h('h1', {}, RABBIT)),
      h('section', { class: 'profile' }, face,
        counts([['게시물', feed.length], ['팔로워', 1], ['팔로잉', 0]]),
        h('p', {}, h('strong', {}, '유래빗'), '\n', game.state.started ? '도망 중임 찾지 마셈\n(찾아도 됨)' : '아직 아무 짓도 안 함')),
      feed.length
        ? h('div', { class: 'grid' }, [...feed].reverse().map((id) => h('button', { 'aria-label': `${postTime(game.state.openedAt[id])} 게시물 보기`, onclick: () => { go('home'); document.getElementById(`post-${id}`)?.scrollIntoView(); } },
          h('img', { src: `photos/${POSTS[id].photos[0]}.webp`, alt: '' }), icon('layers'))))
        : h('p', { class: 'empty' }, '게시물 없음'),
    );
  }

  function renderMe() {
    screen.replaceChildren(
      h('header', { class: 'top', 'data-view': 'me' }, h('h1', {}, me())),
      h('section', { class: 'profile' }, avatar(ME, 'xl'), counts([['게시물', 0], ['팔로워', 1], ['팔로잉', 1]])),
      h('section', { class: 'follows' }, h('h2', {}, '팔로잉'), rabbitLink()),
      h('p', { class: 'empty' }, '아직 올린 게시물이 없어요'),
    );
  }

  // ---------- DM, 사물함, 엔딩 ----------
  let code = '';
  let codeNote = '';
  let checking = false;

  function renderDm() {
    const { state, config } = game;
    const open = Boolean(state.arrivedAt.lk);
    if (open && !save.data.dmSeen) {
      save.data.dmSeen = true;
      save.commit();
      renderNav();
    }
    const lines = [DM.found, config.locker ? DM.locker(config.locker) : DM.noLocker, DM.code, DM.oops];
    screen.replaceChildren(
      h('header', { class: 'top', 'data-view': 'dm' }, avatar(RABBIT, 'sm'), h('h1', {}, RABBIT)),
      open
        ? h('section', { class: 'dm' }, lines.map((line) => h('p', { class: 'bubble' }, line)), state.doneAt ? h('button', { class: 'ask', onclick: showEnding }, '토끼의 편지 다시 보기') : lock())
        : h('p', { class: 'empty' }, '메시지 없음'),
    );
  }

  function lock() {
    const press = (key) => {
      if (checking) return;
      if (key === 'del') code = code.slice(0, -1);
      else if (code.length < 6) code += key;
      codeNote = '';
      if (code.length === 6) check();
      renderDm();
    };
    return h('div', { class: 'lock' },
      h('h2', {}, '사물함 비밀번호'),
      h('div', { class: 'cells', role: 'status', 'aria-label': `${code.length}자리 입력함` }, Array.from({ length: 6 }, (_, i) => h('b', { class: i < code.length ? 'on' : '' }, code[i] ?? ''))),
      h('p', { class: 'note', role: 'alert' }, codeNote),
      h('div', { class: 'pad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((key) =>
        key ? h('button', { 'aria-label': key === 'del' ? '지우기' : key, onclick: () => press(key) }, key === 'del' ? icon('back') : key) : h('span'))),
      h('button', { class: 'more', onclick: openNotebook }, '열쇠 수첩 보기'));
  }

  async function check() {
    checking = true;
    const right = (await sha256(`tokki:${code}`)) === CODE_HASH;
    await wait(500);
    checking = false;
    code = '';
    if (!right) {
      codeNote = say('code');
      save.commit();
      renderDm();
      return;
    }
    showEnding();
    apply(await link.done());
  }

  // 새 문구는 화면 가운데에 나타나고 지난 문구는 위로 올라간다. 손으로 끌면 다시 볼 수 있다.
  async function showEnding() {
    const list = h('div', { class: 'letters', 'aria-live': 'polite', tabindex: '0', 'aria-label': '토끼의 편지' }, avatar(RABBIT, 'xl'));
    const shut = h('button', { class: 'ask', onclick: () => { el.remove(); render(); } }, '닫기');
    const foot = h('div', { class: 'foot' }, shut);
    const sky = h('canvas', { class: 'sky', 'aria-hidden': 'true' });
    const el = h('div', { class: 'ending', role: 'dialog', 'aria-label': '토끼의 편지' }, sky, list, foot);
    shut.hidden = true;
    root.append(el);
    const show = startFireworks(sky);

    let current = list.firstChild;
    const middle = () => current.offsetTop + current.offsetHeight / 2 - list.clientHeight / 2;
    list.scrollTop = middle();
    for (const line of ENDING) {
      await wait(1700);
      if (!el.isConnected) return;
      const birthday = line === '생일 축하함';
      // 지난 문구를 끌어내려 읽고 있으면 억지로 내려보내지 않는다.
      const reading = list.scrollTop < middle() - 80;
      current = h('p', { class: `bubble ${birthday ? 'big' : ''}` }, birthday && game.config.name ? `${game.config.name} 생일 축하함` : line);
      list.append(current);
      if (!reading) list.scrollTo({ top: middle(), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      if (birthday) {
        show.celebrate();
        await wait(1800);
      }
    }
    await wait(1200);
    show.calm();
    shut.hidden = false;
  }

  // ---------- 상태 받기 ----------
  // 도착한 곳에는 토끼가 도망치며 한마디 남긴다.
  function leaveWords() {
    for (const id of game.state.feed) {
      if (!game.state.arrivedAt[id] || save.data.caught[id] || id === 'lk') continue;
      save.data.caught[id] = true;
      addComment(id, 'rabbit', say('caught'));
    }
  }

  function apply(next) {
    if (!next) return;
    const fresh = !game || next.gameId !== game.gameId;
    if (!fresh && progress(next.state) < progress(game.state)) return; // 늦게 도착한 옛 답
    const before = fresh ? [] : game.state.feed;
    const storyBefore = game?.state.story?.at;
    const dmBefore = !fresh && game.state.arrivedAt.lk;
    game = next;
    if (fresh) {
      save = openSave(next.gameId);
      cards.clear();
      feedEl.replaceChildren();
    }
    leaveWords();
    const opened = game.state.feed.filter((id) => !before.includes(id));
    render();
    if (fresh) return;
    if (game.state.arrivedAt.lk && !dmBefore) announce('새 메시지', () => go('dm'));
    else if (opened.length > 0) announce('새 게시물', () => go('home'));
    else if (game.state.story && game.state.story.at !== storyBefore) announce('새 스토리', openStory);
  }

  function announce(label, action) {
    root.querySelectorAll('.pill').forEach((p) => p.remove());
    if (label === '새 게시물' && view === 'home' && window.scrollY < 40 && !sheet) {
      cards.get(game.state.feed.at(-1))?.el.classList.add('arrive');
      return;
    }
    const button = h('button', { class: 'pill' }, label);
    button.addEventListener('click', () => { button.remove(); action(); });
    root.append(button);
  }

  return { apply, render, openSheet, closeSheet, phase: () => (game ? phase(game.state) : null) };
}
