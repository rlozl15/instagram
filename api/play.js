// 친구가 장소를 맞혔거나 비밀번호를 풀었을 때
import { Conflict, newGame, publicView, runPlay } from '../lib/game.js';
import { json, readJson } from '../lib/http.js';
import { update } from '../lib/store.js';

export async function POST(request) {
  const body = await readJson(request);
  if (!body || !Number.isInteger(body.gameId)) return json({ error: 'bad request' }, 400);
  try {
    return json(publicView(await update('game', newGame(), (game) => runPlay(game, body, Date.now()))));
  } catch (error) {
    if (error instanceof Conflict) return json({ error: error.message }, 409);
    throw error;
  }
}
