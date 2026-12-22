// 로컬 확인용 서버: npm run dev → http://localhost:3000
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

process.env.LOCAL_STORE ??= '.data';
process.env.CONTROL_KEY ??= 'dev';
const port = Number(process.env.PORT ?? 3000);
const root = path.resolve('public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const APIS = ['state', 'play', 'device', 'control'];

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  try {
    const api = url.pathname.match(/^\/api\/(\w+)$/)?.[1];
    if (APIS.includes(api)) {
      const handler = (await import(`../api/${api}.js`))[req.method];
      if (!handler) return res.writeHead(405).end();
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
      const response = await handler(new Request(url, { method: req.method, headers: req.headers, body }));
      return res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
    }
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (url.pathname === '/') file = path.join(root, 'index.html');
    else if (!path.extname(file)) file += '.html';
    if (!file.startsWith(root)) return res.writeHead(403).end();
    const data = await readFile(file);
    return res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(data);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(error);
    return res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
