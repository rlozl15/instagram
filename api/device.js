// 친구 화면이 열렸다는 것과 알림 주소를 알린다.
import { json, readJson } from '../lib/http.js';
import { isPushEndpoint } from '../lib/push.js';
import { update } from '../lib/store.js';

const MAX_DEVICES = 20;

export async function POST(request) {
  const body = await readJson(request);
  if (!body || !/^[a-z0-9-]{8,40}$/i.test(body.id ?? '')) return json({ error: 'bad request' }, 400);

  const device = { seenAt: Date.now(), installed: body.installed === true, role: ['guest', 'host'].includes(body.role) ? body.role : 'star' };
  if (body.subscription) {
    const { endpoint, keys } = body.subscription;
    if (!isPushEndpoint(endpoint) || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') {
      return json({ error: 'bad subscription' }, 400);
    }
    device.subscription = { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
  }

  await update('devices', { devices: {} }, (doc) => {
    doc.devices[body.id] = { ...doc.devices[body.id], ...device };
    const ids = Object.keys(doc.devices).sort((a, b) => doc.devices[b].seenAt - doc.devices[a].seenAt);
    for (const id of ids.slice(MAX_DEVICES)) delete doc.devices[id];
    return doc;
  });
  return json({ ok: true });
}
