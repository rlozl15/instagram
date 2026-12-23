// 실제 Vercel Blob처럼 답하는 가짜 저장소로 저장을 확인한다.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { beforeEach, test } from 'node:test';

delete process.env.LOCAL_STORE;
process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_teststore_secret';

const files = new Map();
let honorsIdentity = true;
const etagOf = (body) => `"${createHash('md5').update(body).digest('hex')}"`;
const refuse = (status, code) => Response.json({ error: { code, message: code } }, { status });

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  const headers = new Headers(init.headers);
  await new Promise((done) => setTimeout(done, Math.random() * 4));
  if (init.method === 'PUT') {
    const name = url.searchParams.get('pathname');
    const now = files.get(name);
    const match = headers.get('x-if-match');
    if (match && match !== (now && etagOf(now))) return refuse(412, 'precondition_failed');
    if (now && !match && headers.get('x-allow-overwrite') !== '1') return refuse(400, 'bad_request');
    files.set(name, init.body);
    return Response.json({ url: `https://teststore.private.blob.vercel-storage.com/${name}`, pathname: name, etag: etagOf(init.body) });
  }
  const body = files.get(url.pathname.slice(1));
  if (!body) return new Response(null, { status: 404 });
  // 1KB가 넘으면 압축해서 보내고, 그때는 ETag 앞에 W/가 붙는다.
  const compressed = body.length > 1024 && !(honorsIdentity && headers.get('accept-encoding') === 'identity');
  return new Response(body, { headers: { etag: `${compressed ? 'W/' : ''}${etagOf(body)}` } });
};

const { load, update } = await import('../lib/store.js');
const other = await import('../lib/store.js?other'); // 따로 켜진 다른 서버
const add = (text) => (doc) => ({ comments: [...doc.comments, text] });
const long = '가'.repeat(100);

beforeEach(() => { files.clear(); honorsIdentity = true; });

for (const identity of [true, false]) {
  test(`기록이 1KB를 넘어도 계속 저장된다 (${identity ? '압축 없이 읽기' : '그래도 압축될 때'})`, async () => {
    honorsIdentity = identity;
    for (let i = 0; i < 30; i += 1) await update('game', { comments: [] }, add(`${i} ${long}`));
    assert.equal((await load('game')).comments.length, 30);
    assert.ok(files.get('game.json').length > 1024);
  });
}

test('두 서버가 동시에 저장해도 댓글이 사라지지 않는다', async () => {
  await update('game', { comments: [] }, add(long.repeat(12)));
  await Promise.all([0, 1, 2, 3].flatMap((i) => [
    update('game', { comments: [] }, add(`a${i}`)),
    other.update('game', { comments: [] }, add(`b${i}`)),
  ]));
  assert.deepEqual((await load('game')).comments.slice(1).sort(), ['a0', 'a1', 'a2', 'a3', 'b0', 'b1', 'b2', 'b3']);
});
