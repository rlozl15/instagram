const CACHE = 'urabbit-v1';
const PHOTOS = ['b2-1', 'b2-2', 'b2-3', 'b1-1', 'b1-2', 'b1-3', 'f4-1', 'f4-2', 'f5-1', 'f5-2', 'v-1', 'v-2', 'v-3', 'f6-1', 'f6-2', 'f1-1', 'f1-2', 'lk-1', 'lk-2', 'pizza-1', 'star-1', 'star-2', 'cat-1', 'cat-2', 'record-1', 'neon-1', 'bird-1', 'garden-1', 'sunset-1'];
const SHELL = ['/', '/friend', '/style.css', ...['main', 'app', 'content', 'dom', 'engine', 'feed', 'fireworks', 'host', 'remote', 'save', 'talk', 'time'].map((name) => `/js/${name}.js`), '/manifest.webmanifest', '/friend.webmanifest', '/icons/icon-192.png', '/icons/logo.svg', ...['star', 'guest', 'host'].map((who) => `/people/${who}.webp`)];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 초대 링크 화면을 아직 저장하지 못했으면 열쇠 없는 같은 화면을 쓴다.
const plainPath = (path) => (path.endsWith('/hannah') ? '/friend' : path.endsWith('/yellny') ? '/' : path);

// 새 버전을 먼저 받고, 신호가 약하면 저장해 둔 것을 쓴다. 사진은 바뀌지 않으니 저장본을 먼저 쓴다.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/control') || url.pathname.startsWith('/js/control')) return;
  if (url.pathname.startsWith('/photos/')) {
    event.respondWith(caches.match(event.request).then((hit) => hit ?? fetch(event.request)));
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(url.pathname, copy)));
        }
        return response;
      })
      .catch(async () => (await caches.match(url.pathname)) ?? (await caches.match(plainPath(url.pathname))) ?? Response.error()),
  );
});

// 사진은 양이 많아 알림 준비를 늦추지 않게 나중에 따로 받아 둔다.
async function savePhotos() {
  const cache = await caches.open(CACHE);
  for (const name of PHOTOS) {
    const url = `/photos/${name}.webp`;
    if (!(await cache.match(url))) await cache.add(url).catch(() => {});
  }
}
self.addEventListener('message', (event) => event.data === 'photos' && event.waitUntil(savePhotos()));

self.addEventListener('push', (event) => {
  const message = event.data?.json() ?? { title: 'urabbit', body: '새 게시물 올림' };
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(message.title, { body: message.body, icon: '/icons/icon-192.png', tag: 'tokki', renotify: true, data: message.url }),
      self.clients.matchAll({ type: 'window' }).then((all) => all.forEach((client) => client.postMessage('sync'))),
    ]),
  );
});

// 브라우저 탭 말고 설치한 앱으로 열린 화면인지 물어본다. 잠든 화면은 답하지 않는다.
const isApp = (client) => new Promise((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }) => done(data === true);
  setTimeout(() => done(false), 300);
  client.postMessage('app?', [port2]);
});

async function openApp(url) {
  const all = await self.clients.matchAll({ type: 'window' });
  const answers = await Promise.all(all.map(isApp));
  const open = all[answers.indexOf(true)];
  return open ? open.focus() : self.clients.openWindow(url);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openApp(event.notification.data ?? '/'));
});
