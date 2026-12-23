import * as webpush from 'web-push';
import { homeOf, inviteOf } from './http.js';
import { load, update } from './store.js';

// 알려진 알림 서버로만 보낸다. 임의의 주소로 요청이 나가는 것을 막는다.
const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function isPushEndpoint(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && PUSH_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
}

// 알림에는 지금 쓰는 링크가 들어가므로, 예전 링크로 켠 휴대폰에는 보내지 않는다.
export const canPush = (device) => Boolean(device.subscription) && (device.invite ?? 1) === inviteOf(device.role);

// roles를 주면 그 사람들의 휴대폰에만 보낸다.
export async function pushToAll(message, roles) {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return { sent: 0, failed: 0, off: true };
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const { devices } = await load('devices', { devices: {} });
  const targets = Object.entries(devices).filter(([, d]) => canPush(d) && (!roles || roles.includes(d.role)));
  const results = await Promise.allSettled(
    targets.map(([, d]) => webpush.sendNotification(d.subscription, JSON.stringify({ ...message, url: homeOf(d.role) }), { TTL: 600, urgency: 'high' })),
  );

  const gone = targets.filter((_, i) => [404, 410].includes(results[i].reason?.statusCode)).map(([id]) => id);
  if (gone.length > 0) {
    await update('devices', { devices: {} }, (doc) => {
      for (const id of gone) if (doc.devices[id]) delete doc.devices[id].subscription;
      return doc;
    });
  }
  for (const { reason } of results) if (reason) console.error('push failed', reason.statusCode ?? '', String(reason.body ?? reason.message).slice(0, 200));
  const sent = results.filter((r) => r.status === 'fulfilled').length;
  return { sent, failed: results.length - sent };
}
