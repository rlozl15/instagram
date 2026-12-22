// 댓글, 힌트, 비밀번호를 풀었을 때
import { updateGame } from '../lib/due.js';
import { cleanComment, Conflict, publicView, runPlay } from '../lib/game.js';
import { isHost, json, readJson } from '../lib/http.js';

export async function POST(request) {
  const body = await readJson(request);
  if (!body || !Number.isInteger(body.gameId)) return json({ error: 'bad request' }, 400);
  const comment = body.comment === undefined ? undefined : cleanComment(body.comment);
  if (comment === null) return json({ error: 'bad comment' }, 400);
  if (comment?.who === 'host' && !isHost(request)) return json({ error: 'unauthorized' }, 401);
  try {
    return json(publicView(await updateGame((game) => runPlay(game, { ...body, comment }, Date.now()))));
  } catch (error) {
    if (error instanceof Conflict) return json({ error: error.message }, 409);
    throw error;
  }
}
