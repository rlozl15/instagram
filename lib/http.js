import { createHash, timingSafeEqual } from 'node:crypto';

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

export function isHost(request) {
  const expected = process.env.CONTROL_KEY;
  const given = request.headers.get('x-control-key');
  return Boolean(expected && given) && timingSafeEqual(digest(expected), digest(given));
}
