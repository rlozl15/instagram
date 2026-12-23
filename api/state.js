// 친구 화면이 읽는 게임 상태. 휴대폰이 가진 것과 같으면 짧게 답한다.
import { loadFor } from '../lib/due.js';
import { publicView } from '../lib/game.js';
import { json, roleOf } from '../lib/http.js';

export async function GET(request) {
  const role = roleOf(request);
  if (!role) return json({ error: 'unauthorized' }, 401);
  const have = new URL(request.url).searchParams.get('have');
  let game = await loadFor(role);
  // 다른 게임으로 바뀐 것 같으면 기억해 둔 옛 값이 아닌지 저장소에서 다시 확인한다.
  if (have && !have.startsWith(`${game.gameId}.`)) game = await loadFor(role, true);
  if (have === `${game.gameId}.${game.rev}`) return json({ same: true });
  return json({ ...publicView(game), pushKey: process.env.VAPID_PUBLIC_KEY ?? null });
}
