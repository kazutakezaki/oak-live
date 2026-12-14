import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { handler, VERSION } from '../connection-check/server.mjs';

const html = await readFile(new URL('../connection-check/public/index.html', import.meta.url), 'utf8');
const origin = 'http://127.0.0.1:8788';

createServer(async (request, response) => {
  try {
    const path = new URL(request.url, origin).pathname;
    if (request.method === 'GET' && path === '/') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      response.end(html);
      return;
    }
    if (request.method === 'GET' && path === '/health') {
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      response.end(JSON.stringify({ ok: true, version: VERSION, mode: 'local-stateless-review' }));
      return;
    }
    if (path !== '/mcp') {
      response.writeHead(404);
      response.end('Not found');
      return;
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > 8192) {
        response.writeHead(413);
        response.end('Request too large');
        return;
      }
      chunks.push(chunk);
    }
    const result = await handler(new Request(origin + '/mcp', {
      method: request.method,
      headers: request.headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : Buffer.concat(chunks)
    }));
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    response.writeHead(500);
    response.end('Server error');
  }
}).listen(8788, '127.0.0.1', () => console.log(`OAK LIVE review ${origin}`));
