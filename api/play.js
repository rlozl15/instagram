// 댓글, 힌트, 좋아요, 비밀번호를 풀었을 때
import { updateGame } from '../lib/due.js';
import { cleanComment, Conflict, publicView, runPlay } from '../lib/game.js';
import { json, readJson, roleOf } from '../lib/http.js';

export async function POST(request) {
  const role = roleOf(request);
  if (!role) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(request);
  if (!body || !Number.isInteger(body.gameId)) return json({ error: 'bad request' }, 400);
  const comment = body.comment === undefined ? undefined : cleanComment({ ...body.comment, who: role });
  if (comment === null) return json({ error: 'bad comment' }, 400);
  if ((body.hint || body.done) && role !== 'star') return json({ error: 'forbidden' }, 403);
  try {
    return json(publicView(await updateGame((game) => runPlay(game, { ...body, role, comment }, Date.now()))));
  } catch (error) {
    if (error instanceof Conflict) return json({ error: error.message }, 409);
    throw error;
  }
}
