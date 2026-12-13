import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import handler from './lib/session-handler.mjs';
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const root = resolve('public');
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    if (url.pathname === '/api/session') {
      let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 80000) { res.writeHead(413); return res.end(); } }
      try { req.body = body ? JSON.parse(body) : {}; } catch { res.writeHead(400); return res.end(); }
      res.status = s => { res.statusCode = s; return res; }; res.json = x => res.end(JSON.stringify(x));
      return await handler(req, res);
    }
    const path = resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    if (!path.startsWith(root + '/')) { res.writeHead(403); return res.end(); }
    res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store'); res.end(await readFile(path));
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(Number(process.env.PORT || 3000), '0.0.0.0');
