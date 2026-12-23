// 피드 화면. 게임 상태와 댓글은 link(서버 또는 미리보기)에서 받고, 수첩은 휴대폰에 남긴다.
// user.role: star는 생일 주인공, guest는 친구, host는 나
import { CODE_HASH, CODE_OPEN, CODE_RIGHT, CODE_WRONG, DM, ENDING, POSTS, REPLIES, STORIES } from './content.js';
import { h, icon } from './dom.js';
import { current } from './engine.js';
import { FEED } from './feed.js';
import { startFireworks } from './fireworks.js';
import { draw, openSave } from './save.js';
import { leadOf, MAX_TEXT } from './talk.js';
import { isPast, postTime } from './time.js';

const RABBIT = 'urabbit';
// 초대 링크처럼 주소가 깊어도, 미리보기 폴더에서도 같은 파일을 찾는다.
const file = (path) => new URL(`../${path}`, import.meta.url).href;
const AVATAR = file('icons/icon-192.png');
const CLUES = Object.entries(POSTS).filter(([, post]) => post.key);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const newId = () => crypto.randomUUID();

async function sha256(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function createApp(root, link, { user, now = Date.now, banner } = {}) {
  let game = null;
  let save = null;
  let view = 'home';
  let sheet = null; // {el, refresh}
  let typing = []; // 토끼의 답을 기다리는 댓글과 힌트 {post, to, slow}
  const cards = new Map();

  const when = (at) => postTime(at, now());

  // ---------- 틀 ----------
  const feedEl = h('div', { class: 'feed' });
  const screen = h('main', { class: 'screen' });
  const nav = h('nav', { class: 'nav', 'aria-label': '메뉴' });
  root.append(h('p', { class: 'trialbar' }, '테스트 중'), screen, nav);

  const isStar = () => user.role === leadOf(game); // 테스트 모드에서는 친구
  const isMine = (c) => c.who === user.role;
  // who: 토끼, 세 사람(star, guest, host), 또는 일반 계정 이름
  const PEOPLE = ['star', 'guest', 'host'];
  const nameOf = (who) => game.config.names[who] ?? (who === 'rabbit' ? RABBIT : who);
  const photoOf = (who) => (who === 'rabbit' ? AVATAR : PEOPLE.includes(who) ? file(`people/${who}.webp`) : null);
  const avatar = (who, size = 'md') => photoOf(who)
    ? h('img', { class: `avatar ${size}`, src: photoOf(who), alt: '' })
    : h('span', { class: `avatar ${size} letter`, style: `--hue:${[...who].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360}` }, who[0].toUpperCase());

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
    if (PEOPLE.includes(view)) renderPerson(view);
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
      h('button', { class: view === user.role ? 'on' : '', 'aria-label': '내 프로필', 'aria-current': view === user.role ? 'page' : null, onclick: () => go(user.role) }, avatar(user.role, 'xs')),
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
        h('span', { class: 'ring' }, avatar('rabbit', 'lg')), h('span', {}, RABBIT)),
    );
  }

  function carousel(photos, label) {
    const track = h('div', { class: 'track', tabindex: '0', 'aria-label': `${label} 사진 ${photos.length}장` },
      photos.map((p, i) => h('img', { src: file(`photos/${p}.webp`), alt: `${label} 사진 ${i + 1}`, loading: i === 0 ? 'eager' : 'lazy', width: '1080', height: '1080' })));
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

  // 세 사람이 누른 하트를 합친다. 방금 누른 것은 서버에 닿기 전에도 바로 보여 준다.
  const liked = (id) => save.data.likes[id] ?? Boolean(game.likes?.[id]?.includes(user.role));
  const others = (id) => (game.likes?.[id] ?? []).filter((who) => who !== user.role).length;

  // 여러 번 눌러도 저장 횟수가 늘지 않게, 손을 멈춘 뒤 마지막 상태만 보낸다.
  const sending = new Set();
  async function sendLike(id) {
    const mine = save;
    if (sending.has(id)) return;
    sending.add(id);
    while (id in mine.data.likes) {
      await wait(1000);
      const on = mine.data.likes[id];
      const next = await link.like(id, on);
      if (mine.data.likes[id] === on) {
        delete mine.data.likes[id];
        mine.commit();
      }
      apply(next);
    }
    sending.delete(id);
    render();
  }

  function likes(id, post) {
    const button = h('button', { class: 'act like', 'aria-label': '좋아요' }, icon('heart'));
    const line = h('p', { class: 'likes' });
    const refresh = () => {
      button.setAttribute('aria-pressed', String(liked(id)));
      line.textContent = `좋아요 ${post.likes + (post.fixedLikes ? 0 : others(id) + (liked(id) ? 1 : 0))}개`;
    };
    button.addEventListener('click', () => {
      save.data.likes[id] = !liked(id);
      save.commit();
      refresh();
      sendLike(id);
    });
    return { button, line, refresh };
  }

  const personLink = (who) => h('button', { class: 'user', 'aria-label': `${nameOf(who)} 프로필`, onclick: () => go(who === 'rabbit' ? 'profile' : who) }, avatar(who), h('strong', {}, nameOf(who)));

  function rabbitCard(id) {
    const post = POSTS[id];
    const heart = likes(id, post);
    const talk = h('div', { class: 'talk' });
    const time = h('time', { class: 'when' });
    const el = h('article', { class: 'post rabbit', id: `post-${id}` },
      h('header', {}, personLink('rabbit')),
      carousel(post.photos, '토끼'),
      h('div', { class: 'body' },
        h('div', { class: 'acts' }, heart.button, commentButton(id),
          post.key && h('button', { class: 'act clue', 'aria-label': '열쇠 수첩 열기', onclick: openNotebook }, '🔑')),
        heart.line,
        h('p', { class: 'caption' }, h('strong', {}, RABBIT), ' ', post.caption.join('\n')),
        talk, time));
    const refresh = () => {
      time.textContent = when(game.state.openedAt[id]);
      heart.refresh();
      fillTalk(talk, id);
    };
    return { el, refresh };
  }

  function fillTalk(talk, id) {
    const list = commentsOn(id);
    talk.replaceChildren(
      ...list.slice(-2).map((c) => h('p', {}, h('strong', {}, nameOf(c.who)), ' ', c.text)),
      list.length > 2 ? h('button', { class: 'more', onclick: () => openComments(id) }, `댓글 ${list.length}개 모두 보기`) : '',
    );
  }

  const commentButton = (id) => h('button', { class: 'act', 'aria-label': '댓글', onclick: () => openComments(id) }, icon('comment'));

  function plainCard(post) {
    const talk = h('div', { class: 'talk' });
    const heart = likes(post.user, post);
    const el = h('article', { class: 'post' },
      h('header', {}, avatar(post.user), h('strong', {}, post.user)),
      carousel(post.photos, post.user),
      h('div', { class: 'body' },
        h('div', { class: 'acts' }, heart.button, commentButton(post.user)),
        heart.line,
        h('p', { class: 'caption' }, h('strong', {}, post.user), ' ', post.caption),
        talk,
        h('time', { class: 'when' }, post.date)));
    return { el, refresh: () => { heart.refresh(); fillTalk(talk, post.user); } };
  }

  // ---------- 아래에서 올라오는 창 ----------
  // 아이폰은 키보드가 올라와 있으면 overflow: hidden을 무시하고 뒤의 게시글을 움직인다. 창 안의 목록만 움직이게 막는다.
  function holdPage(el) {
    let from = 0;
    el.addEventListener('touchstart', (event) => { from = event.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchmove', (event) => {
      if (event.touches.length > 1 || !event.cancelable) return;
      const list = event.target.closest('.comments, .notebook, .guide');
      const down = event.touches[0].clientY > from;
      const room = list && (down ? list.scrollTop > 0 : list.scrollTop + list.clientHeight < list.scrollHeight - 1);
      if (!room) event.preventDefault();
    }, { passive: false });

    // 키보드에 가리지 않게, 키보드가 있는 동안 창을 보이는 화면에 맞춘다.
    const seen = window.visualViewport;
    const fit = () => {
      const covered = seen.scale === 1 && window.innerHeight - seen.height > 120;
      el.style.top = covered ? `${seen.offsetTop}px` : '';
      el.style.bottom = covered ? `${window.innerHeight - seen.offsetTop - seen.height}px` : '';
    };
    seen?.addEventListener('resize', fit);
    seen?.addEventListener('scroll', fit);
    if (seen) fit();
    return () => {
      seen?.removeEventListener('resize', fit);
      seen?.removeEventListener('scroll', fit);
    };
  }

  function openSheet(title, body, refresh, className = '') {
    closeSheet();
    const el = h('div', { class: `sheet ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('button', { class: 'dim', 'aria-label': '닫기', onclick: closeSheet }),
      h('section', {}, h('header', {}, h('h2', {}, title), h('button', { class: 'act', 'aria-label': '닫기', onclick: closeSheet }, icon('close'))), body));
    sheet = { el, refresh, release: holdPage(el) };
    document.body.classList.add('locked');
    root.append(el);
    refresh?.();
  }
  function closeSheet() {
    sheet?.release();
    sheet?.el.remove();
    sheet = null;
    document.body.classList.remove('locked');
  }
  window.addEventListener('keydown', (event) => event.key === 'Escape' && closeSheet());

  // ---------- 댓글 ----------
  // 서버에 있는 댓글 뒤에 아직 보내는 중인 내 댓글을 붙인다. 토끼가 입력 중이면 그 답은 잠시 가린다.
  // 12월 게시물에는 미리 써 둔 댓글이 맨 앞에 온다.
  const commentsOn = (id) => [
    ...(FEED.find((p) => p.user === id)?.comments.map(([who, text]) => ({ who, text })) ?? []),
    ...game.comments.filter((c) => c.post === id && !typing.some((t) => t.to === c.to)),
    ...save.data.drafts.filter((d) => d.post === id && !game.comments.some((c) => c.id === d.id)),
  ];

  // 토끼가 잠깐 뜸을 들인 뒤 답하는 것처럼 보여 준다.
  async function withTyping(post, to, request) {
    const entry = { post, to, slow: false };
    typing.push(entry);
    render();
    const late = setTimeout(() => { entry.slow = true; render(); }, 4000);
    const [next] = await Promise.all([request, wait(1100)]);
    clearTimeout(late);
    typing = typing.filter((t) => t !== entry);
    apply(next);
    render();
  }

  let outbox = Promise.resolve();
  async function deliver(draft) {
    const answered = isStar() && draft.post in POSTS;
    const mine = save;
    // 신호가 끊긴 동안 여러 개를 써도 쓴 순서대로 올라가게 한 줄로 보낸다.
    const sent = (outbox = outbox.then(() => (save === mine ? link.comment(draft) : null)).then((next) => {
      mine.data.drafts = mine.data.drafts.filter((d) => d.id !== draft.id);
      mine.commit();
      return next;
    }));
    if (answered) return withTyping(draft.post, draft.id, sent);
    render();
    apply(await sent);
    return render();
  }

  function comment(post, text) {
    const draft = { id: newId(), post, who: user.role, text, at: now() };
    save.data.drafts.push(draft);
    save.commit();
    deliver(draft);
  }

  const hintsUsed = (post) => game.hints[post] ?? 0;
  const hint = (post) => withTyping(post, `hint:${post}:${hintsUsed(post)}`, link.hint(post, hintsUsed(post)));

  function openComments(id) {
    const rabbitPost = POSTS[id];
    const plain = FEED.find((p) => p.user === id);
    const list = h('div', { class: 'comments', 'aria-live': 'polite' });
    const input = h('input', { type: 'text', placeholder: isStar() ? '댓글 달기' : '댓글 달기 (주인공도 봐요)', 'aria-label': '댓글', maxlength: String(MAX_TEXT), autocomplete: 'off', enterkeyhint: 'send' });
    const hintButton = h('button', { type: 'button', class: 'hint', onclick: () => hint(id) });
    const form = h('form', {
      class: 'write',
      onsubmit: (event) => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        comment(id, text);
      },
    }, input, h('button', { type: 'submit' }, '게시'));
    let shown = -1;
    const line = (who, text, at, right) => h('div', { class: 'line' }, avatar(who, 'sm'),
      h('div', {}, h('p', {}, h('strong', {}, nameOf(who)), ' ', text, right && h('span', { class: 'right' }, '정답')), h('time', {}, at)));
    if (id === game.state.feed.at(-1)) clearPill();
    openSheet('댓글', h('div', { class: 'talkbox' }, list, hintButton, form), () => {
      const items = commentsOn(id);
      const busy = typing.filter((t) => t.post === id);
      const guessing = isStar() && current(game.state) === id;
      const left = (rabbitPost?.hints.length ?? 0) - hintsUsed(id);
      const atEnd = shown < 0 || list.scrollHeight - list.scrollTop - list.clientHeight < 60;
      list.replaceChildren(
        rabbitPost ? line('rabbit', rabbitPost.caption.join('\n'), when(game.state.openedAt[id])) : line(id, plain.caption, plain.date),
        ...items.map((c) => line(c.who, c.text, c.at ? when(c.at) : plain.date, c.right)),
        busy.length > 0 ? h('p', { class: 'typing' }, busy.some((t) => t.slow) ? '전송이 늦어지고 있어요. 다시 보내는 중' : `${RABBIT}님이 입력 중`) : '',
      );
      hintButton.hidden = !guessing;
      hintButton.disabled = typing.length > 0 || left === 0;
      hintButton.textContent = left > 0 ? `힌트 보기 (${left}번 남음)` : '힌트를 다 썼음';
      // 위쪽 댓글을 읽는 중에 다른 친구 댓글이 와도 화면을 끌어내리지 않는다.
      if (busy.length > 0 || (items.length !== shown && (atEnd || isMine(items.at(-1))))) list.scrollTop = list.scrollHeight;
      shown = items.length;
    }, 'tall');
    sheet.post = id;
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
      h('img', { src: file(`photos/${photo}.webp`), alt: '' }), bars,
      h('div', { class: 'who' }, avatar('rabbit', 'sm'), h('strong', {}, RABBIT), h('time', {}, when(story.at))),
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
    const face = h('div', { class: 'face' }, avatar('rabbit', 'xl'));
    // 비상용: 길게 누르면 조종 페이지로 간다. 열쇠를 모르면 쓸 수 없다.
    face.addEventListener('pointerdown', () => { hold = setTimeout(() => link.openControl?.(), 1500); });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) face.addEventListener(type, () => clearTimeout(hold));
    face.addEventListener('contextmenu', (event) => event.preventDefault());
    screen.replaceChildren(
      h('header', { class: 'top', 'data-view': 'profile' }, h('h1', {}, RABBIT)),
      h('section', { class: 'profile' }, face,
        counts([['게시물', feed.length], ['팔로워', PEOPLE.length], ['팔로잉', 0]]),
        h('p', {}, h('strong', {}, '유래빗'), '\n', game.state.started ? '도망 중임 찾지 마셈\n(찾아도 됨)' : '아직 아무 짓도 안 함')),
      feed.length
        ? h('div', { class: 'grid' }, [...feed].reverse().map((id) => h('button', { 'aria-label': `${when(game.state.openedAt[id])} 게시물 보기`, onclick: () => { go('home'); document.getElementById(`post-${id}`)?.scrollIntoView(); } },
          h('img', { src: file(`photos/${POSTS[id].photos[0]}.webp`), alt: '' }), icon('layers'))))
        : h('p', { class: 'empty' }, '게시물 없음'),
    );
  }

  // 세 사람은 서로 팔로잉하고 토끼도 함께 팔로잉한다. 토끼는 아무도 팔로잉하지 않는다.
  function renderPerson(who) {
    const friends = PEOPLE.filter((p) => p !== who);
    screen.replaceChildren(
      h('header', { class: 'top', 'data-view': who }, h('h1', {}, nameOf(who))),
      h('section', { class: 'profile' }, avatar(who, 'xl'), counts([['게시물', 0], ['팔로워', friends.length], ['팔로잉', friends.length + 1]])),
      h('section', { class: 'follows' }, h('h2', {}, '팔로잉'), [...friends, 'rabbit'].map(personLink)),
      h('p', { class: 'empty' }, '아직 올린 게시물이 없어요'),
    );
  }

  // ---------- DM, 사물함, 엔딩 ----------
  let code = '';
  let codeNote = '';
  let checking = false;
  let verdict = ''; // 다 누른 뒤 잠깐: 'wrong' | 'open'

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
      h('header', { class: 'top', 'data-view': 'dm' }, avatar('rabbit', 'sm'), h('h1', {}, RABBIT)),
      open
        ? h('section', { class: 'dm' }, lines.map((line) => h('p', { class: 'bubble' }, line)), state.doneAt && !verdict ? h('button', { class: 'ask', onclick: showEnding }, '토끼의 편지 다시 보기') : isStar() ? lock() : h('p', { class: 'wait' }, '비밀번호는 생일 주인공만 누를 수 있어요.'))
        : h('p', { class: 'empty' }, '메시지 없음'),
    );
  }

  function clearCode() {
    code = '';
    verdict = '';
  }

  function lock() {
    const press = (key) => {
      if (checking) return;
      if (verdict) clearCode(); // 빨간 칸이 지워지기 전에 눌러도 새로 입력된다.
      if (key === 'del') code = code.slice(0, -1);
      else if (code.length < 6) code += key;
      codeNote = '';
      if (code.length === 6) check();
      renderDm();
    };
    return h('div', { class: 'lock' },
      h('h2', {}, '사물함 비밀번호'),
      h('div', { class: `cells ${verdict}`, role: 'status', 'aria-label': `${code.length}자리 입력함` }, Array.from({ length: 6 }, (_, i) => h('b', { class: i < code.length ? 'on' : '' }, code[i] ?? ''))),
      h('p', { class: `note ${verdict === 'open' ? 'open' : ''}`, role: 'alert' }, codeNote && [h('strong', {}, verdict === 'open' ? CODE_RIGHT : CODE_WRONG), codeNote]),
      h('div', { class: 'pad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((key) =>
        key ? h('button', { 'aria-label': key === 'del' ? '지우기' : key, onclick: () => press(key) }, key === 'del' ? icon('back') : key) : h('span'))),
      h('button', { class: 'more', onclick: openNotebook }, '열쇠 수첩 보기'));
  }

  async function check() {
    checking = true;
    const right = (await sha256(`tokki:${code}`)) === CODE_HASH;
    await wait(300);
    verdict = right ? 'open' : 'wrong';
    codeNote = right ? CODE_OPEN : draw(save.data.bags, 'code', REPLIES.code);
    if (!right) {
      checking = false;
      save.commit();
      renderDm();
      const shown = codeNote;
      await wait(1100);
      if (verdict !== 'wrong' || codeNote !== shown) return; // 그새 새로 누르기 시작함
      clearCode();
      if (view === 'dm') renderDm();
      return;
    }
    renderDm();
    const done = link.done();
    await wait(1300);
    checking = false;
    codeNote = '';
    clearCode();
    if (view === 'dm') renderDm();
    showEnding();
    apply(await done);
  }

  // 새 문구는 화면 가운데에 나타나고 지난 문구는 위로 올라간다. 손으로 끌면 다시 볼 수 있다.
  async function showEnding() {
    const list = h('div', { class: 'letters', 'aria-live': 'polite', tabindex: '0', 'aria-label': '토끼의 편지' }, avatar('rabbit', 'xl'));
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
      current = h('p', { class: `bubble ${birthday ? 'big' : ''}` }, birthday ? `${game.config.names.star} 생일 축하함` : line);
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
  function apply(next) {
    if (!next) return;
    const fresh = !game || next.gameId !== game.gameId;
    if (!fresh && next.rev <= game.rev) return; // 이미 가진 것이거나 늦게 도착한 옛 답
    const before = fresh ? [] : game.state.feed;
    const doneBefore = !fresh && game.state.doneAt;
    const storyBefore = game?.state.story?.at;
    const dmBefore = !fresh && game.state.arrivedAt.lk;
    game = next;
    if (fresh) {
      save = openSave(next.gameId, user.role);
      cards.clear();
      feedEl.replaceChildren();
      closeSheet();
      root.querySelectorAll('.viewer, .ending, .pill').forEach((el) => el.remove());
      view = 'home'; // 다른 게임으로 바뀌면 첫 화면부터 다시 본다.
      document.body.classList.toggle('trial', game.trial === true);
    }
    // 미룬 글은 피드에서 빠지므로 그 글의 댓글 창도 닫는다. 열어 두면 쓴 댓글이 사라진다.
    if (sheet?.post in POSTS && !game.state.feed.includes(sheet.post)) closeSheet();
    const opened = game.state.feed.filter((id) => !before.includes(id));
    render();
    if (fresh) {
      // 지난번에 신호가 끊겨 못 보낸 댓글과 좋아요를 마저 보낸다.
      for (const draft of [...save.data.drafts]) deliver(draft);
      for (const id of Object.keys(save.data.likes)) sendLike(id);
      return;
    }
    if (!isStar() && game.state.doneAt && !doneBefore) announce('토끼의 편지', showEnding);
    else if (game.state.arrivedAt.lk && !dmBefore) announce('새 메시지', () => go('dm'));
    else if (opened.length > 0) announce('새 게시물', () => go('home'));
    else if (game.state.story && game.state.story.at !== storyBefore) announce('새 스토리', openStory);
  }

  const clearPill = () => root.querySelectorAll('.pill').forEach((p) => p.remove());

  function announce(label, action) {
    clearPill();
    if (label === '새 게시물' && view === 'home' && window.scrollY < 40 && !sheet) {
      cards.get(game.state.feed.at(-1))?.el.classList.add('arrive');
      return;
    }
    const button = h('button', { class: 'pill' }, label);
    button.addEventListener('click', () => { button.remove(); action(); });
    root.append(button);
  }

  // 'N분 전'이 멈춰 있지 않게 가끔 시간만 새로 적는다.
  setInterval(() => {
    if (!game || document.hidden) return;
    if (view === 'home') renderHome();
    sheet?.refresh?.();
  }, 30000);

  return { apply, render, openSheet, closeSheet };
}
