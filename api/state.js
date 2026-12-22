// 친구 화면이 읽는 게임 상태
import { newGame, publicView } from '../lib/game.js';
import { json } from '../lib/http.js';
import { load } from '../lib/store.js';

export async function GET() {
  const game = await load('game', newGame());
  return json({ ...publicView(game), pushKey: process.env.VAPID_PUBLIC_KEY ?? null });
}
