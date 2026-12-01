import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import {classifyCalendar} from '../functions/calendar.mjs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('..', import.meta.url)));
const publicRoot = join(root, 'public');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';

const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml']
]);

function resolvePath(url) {
  const pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  const requested = pathname === '/' ? '/index.html' : pathname;
  const safePath = normalize(requested).replace(/^(\.\.(\/|\\|$))+/, '');
  const filePath = join(publicRoot, safePath);

  if (!filePath.startsWith(publicRoot)) {
    return null;
  }

  if (existsSync(filePath) && statSync(filePath).isFile()) {
    return filePath;
  }

  return join(publicRoot, 'index.html');
}

const server = createServer(async (req, res) => {
  if (req.url==='/api/calendar-review') {
    const localHost = ['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host);
    if (req.method!=='POST' || !localHost || req.headers.origin!=='http://'+req.headers.host) {
      res.writeHead(403).end(); return;
    }
    try {
      const {isAccountingAdmin}=await import('../functions/auth.mjs');
      if (!await isAccountingAdmin(req.headers.authorization)) {res.writeHead(403).end();return;}
      const parts=[]; let size=0;
      for await (const part of req) {
        size+=part.length; if (size>65536) {res.writeHead(413).end();return;} parts.push(part);
      }
      const {OPENAI_API_KEY}=parseEnv(readFileSync(join(root,'.env'),'utf8'));
      const indices=await classifyCalendar(JSON.parse(Buffer.concat(parts).toString()),OPENAI_API_KEY);
      res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify({indices}));
    } catch {res.writeHead(502).end();}
    return;
  }
  const filePath = resolvePath(req.url || '/');
  if (!filePath || !existsSync(filePath)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  res.writeHead(200, {
    'content-type': contentTypes.get(extname(filePath)) || 'application/octet-stream'
  });
  createReadStream(filePath).pipe(res);
});

server.listen(port, host, () => {
  console.log(`BearHigh accounting app: http://${host}:${port}`);
});
