import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function readJson(request, limit = 8000) {
  const text = await request.text();
  if (text.length > limit) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

const digest = (value) => createHash('sha256').update(value).digest();

const matches = (expected, given) => Boolean(expected && given) && timingSafeEqual(digest(expected), digest(given));

export const isHost = (request) => matches(process.env.CONTROL_KEY, request.headers.get('x-control-key'));

// 초대 링크에 든 열쇠. 조종 열쇠에서 만들어 내므로 따로 저장하지 않는다. 거꾸로 조종 열쇠를 알아낼 수는 없다.
// 한 사람의 링크만 바꾸려면 그 사람의 번호를 올린다. 예전 링크는 바로 막힌다.
const INVITES = { star: 1, guest: 2 };
export const inviteOf = (role) => INVITES[role] ?? 1;

const inviteKey = (role) =>
  process.env.CONTROL_KEY && createHmac('sha256', process.env.CONTROL_KEY).update(inviteOf(role) === 1 ? `invite:${role}` : `invite:${role}:${inviteOf(role)}`).digest('hex').slice(0, 16);

const PLACES = { star: 'yellny', guest: 'hannah' };

// 사람마다 들어오는 주소
export const homeOf = (role) => (PLACES[role] ? `/${inviteKey(role)}/${PLACES[role]}` : '/me');

// 요청한 사람이 누구인지는 본문이 아니라 열쇠로만 정한다. 열쇠가 없거나 틀리면 null.
export function roleOf(request) {
  if (isHost(request)) return 'host';
  const given = request.headers.get('x-invite-key');
  return Object.keys(PLACES).find((role) => matches(inviteKey(role), given)) ?? null;
}
