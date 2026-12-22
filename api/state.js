// 친구 화면이 읽는 게임 상태
import { loadSettled } from '../lib/due.js';
import { publicView } from '../lib/game.js';
import { json } from '../lib/http.js';

export async function GET() {
  const game = await loadSettled();
  return json({ ...publicView(game), pushKey: process.env.VAPID_PUBLIC_KEY ?? null });
}
