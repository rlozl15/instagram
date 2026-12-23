// 작은 JSON 문서 저장소. 배포 환경은 Vercel Blob, 로컬은 파일을 쓴다.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BlobPreconditionFailedError, get, put } from '@vercel/blob';

const local = process.env.LOCAL_STORE;

async function read(name) {
  if (local) {
    try {
      return { value: JSON.parse(await readFile(path.join(local, `${name}.json`), 'utf8')) };
    } catch (error) {
      if (error.code === 'ENOENT') return { value: null };
      throw error;
    }
  }
  // 1KB가 넘는 문서는 압축되어 오면서 ETag 앞에 W/가 붙는데, 그대로 ifMatch에 쓰면 저장이 늘 거절된다.
  const found = await get(`${name}.json`, { access: 'private', useCache: false, headers: { 'accept-encoding': 'identity' } });
  if (!found?.stream) return { value: null };
  return { value: await new Response(found.stream).json(), etag: found.blob.etag.replace(/^W\//, '') };
}

async function write(name, value, etag) {
  const body = JSON.stringify(value);
  if (local) {
    await mkdir(local, { recursive: true });
    await writeFile(path.join(local, `${name}.json`), body);
    return;
  }
  await put(`${name}.json`, body, {
    access: 'private',
    contentType: 'application/json',
    allowOverwrite: Boolean(etag),
    ...(etag && { ifMatch: etag }),
  });
}

const recent = new Map(); // name → {value, at}
const remember = (name, value) => recent.set(name, { value, at: Date.now() });

// freshFor(value)를 주면 그 시간(ms) 안에 읽은 값은 저장소에 다시 묻지 않고 쓴다.
export async function load(name, fallback, freshFor) {
  const hit = recent.get(name);
  if (freshFor && hit && Date.now() - hit.at < freshFor(hit.value)) return structuredClone(hit.value);
  const value = (await read(name)).value ?? fallback;
  remember(name, value);
  return structuredClone(value);
}

// 동시에 저장해도 서로 덮어쓰지 않게, 충돌하면 다시 읽고 시도한다. 바뀐 것이 없으면 저장하지 않는다.
// 한 서버 안에서는 줄을 세워 차례로 저장한다.
const queues = new Map();
export function update(name, fallback, change) {
  const turn = (queues.get(name) ?? Promise.resolve()).then(() => save(name, fallback, change));
  queues.set(name, turn.catch(() => {}));
  return turn;
}

async function save(name, fallback, change) {
  for (let attempt = 0; ; attempt += 1) {
    const { value, etag } = await read(name);
    const before = value ?? structuredClone(fallback);
    const original = JSON.stringify(before);
    const nextValue = change(before); // 받은 값을 직접 고쳐서 돌려주기도 하므로 내용으로 비교한다.
    if (value && JSON.stringify(nextValue) === original) return nextValue;
    try {
      await write(name, nextValue, etag);
      remember(name, nextValue);
      return nextValue;
    } catch (error) {
      const conflict = error instanceof BlobPreconditionFailedError || !etag;
      if (!conflict || attempt >= 7) throw error;
      await new Promise((done) => setTimeout(done, Math.random() * 120 * (attempt + 1)));
    }
  }
}
