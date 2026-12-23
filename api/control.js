// 조종 페이지 전용. CONTROL_KEY를 아는 사람만 쓸 수 있다.
import { cleanConfig, COMMANDS, Conflict, newGame, notice, runCommand } from '../lib/game.js';
import { holdUntilDue, loadFor, loadSettled, setTrial, updateGame } from '../lib/due.js';
import { homeOf, isHost, json, readJson } from '../lib/http.js';
import { canPush, pushToAll } from '../lib/push.js';
import { load } from '../lib/store.js';

const links = () => ({ star: homeOf('star'), guest: homeOf('guest'), host: homeOf('host') });

export async function GET(request) {
  if (!isHost(request)) return json({ error: 'unauthorized' }, 401);
  const query = new URL(request.url).searchParams;
  const have = query.get('have');
  // 테스트를 끈 뒤에도 마지막 테스트의 댓글을 꺼내 볼 수 있다.
  if (query.has('talk')) {
    const [trial, real] = await Promise.all(['trial', 'game'].map((name) => load(name, { comments: [] })));
    return json({ trial: trial.comments, real: real.comments });
  }
  // 조종 설정은 늘 실제 게임을, 내 피드는 테스트 모드가 켜져 있으면 테스트 게임을 본다.
  const feed = query.has('feed');
  let game = feed ? await loadFor('host') : await loadSettled();
  if (feed && have && !have.startsWith(`${game.gameId}.`)) game = await loadFor('host', true);
  if (have === `${game.gameId}.${game.rev}`) return json({ same: true });
  if (!query.has('devices')) return json({ ...game, links: links(), pushKey: process.env.VAPID_PUBLIC_KEY ?? null });
  const { devices } = await load('devices', { devices: {} });
  const list = Object.values(devices)
    .map((device) => ({ push: canPush(device), seenAt: device.seenAt, installed: device.installed, role: device.role }))
    .sort((a, b) => b.seenAt - a.seenAt);
  return json({ ...game, devices: list, links: links() });
}

export async function POST(request) {
  if (!isHost(request)) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(request);
  if (!body) return json({ error: 'bad request' }, 400);

  if (body.config && typeof body.config === 'object') {
    return json(await updateGame((g) => ({ ...g, config: { ...g.config, ...cleanConfig(body.config, g.config) } })));
  }
  if (body.command === 'wait') return json(await holdUntilDue());
  if (typeof body.trial === 'boolean') {
    try {
      return json(await setTrial(body.trial));
    } catch (error) {
      if (error instanceof Conflict) return json({ error: error.message }, 409);
      throw error;
    }
  }
  if (!COMMANDS.includes(body.command)) return json({ error: 'bad command' }, 400);

  let event = null;
  let game;
  try {
    const run = (g) => {
      const result = runCommand(g, body.command, { step: body.step, now: Date.now() });
      event = result.event;
      return result.game;
    };
    game = body.command === 'ping' ? run(await load('game', newGame())) : await updateGame(run);
  } catch (error) {
    if (error instanceof Conflict) return json({ error: error.message }, 409);
    throw error;
  }

  // 알림이 실패해도 게시글은 이미 올라갔으므로 명령은 성공으로 답한다.
  const message = notice(event);
  const push = message ? await pushToAll(message).catch(() => ({ sent: 0, failed: 1 })) : null;
  return json({ ...game, event, push });
}
