// 친구 화면이 읽는 게임 상태. 휴대폰이 가진 것과 같으면 짧게 답한다.
import { loadSettled } from '../lib/due.js';
import { publicView } from '../lib/game.js';
import { json, roleOf } from '../lib/http.js';

export async function GET(request) {
  if (!roleOf(request)) return json({ error: 'unauthorized' }, 401);
  const game = await loadSettled();
  if (new URL(request.url).searchParams.get('have') === `${game.gameId}.${game.rev}`) return json({ same: true });
  return json({ ...publicView(game), pushKey: process.env.VAPID_PUBLIC_KEY ?? null });
}
