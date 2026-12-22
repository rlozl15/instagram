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
  const found = await get(`${name}.json`, { access: 'private', useCache: false });
  if (!found?.stream) return { value: null };
  return { value: await new Response(found.stream).json(), etag: found.blob.etag };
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

export async function load(name, fallback) {
  return (await read(name)).value ?? fallback;
}

// 동시에 저장해도 서로 덮어쓰지 않게, 충돌하면 다시 읽고 시도한다.
export async function update(name, fallback, change) {
  for (let attempt = 0; ; attempt += 1) {
    const { value, etag } = await read(name);
    const nextValue = change(value ?? structuredClone(fallback));
    try {
      await write(name, nextValue, etag);
      return nextValue;
    } catch (error) {
      const conflict = error instanceof BlobPreconditionFailedError || !etag;
      if (!conflict || attempt >= 4) throw error;
    }
  }
}
