// Minimal stand-in for the Caddyfile routing, for a local rehearsal without Docker/Caddy:
// :8080 -> /api/<svc>/* to the service ports, everything else to the guest PWA's Vite on 5173.
import http from 'node:http';
const ROUTES = new Map([
  ['slot-engine', 3001],
  ['identity', 3002],
  ['tenant', 3003],
  ['payment', 3004],
  ['notification', 3005],
]);
const FRONTEND_PORT = 5173;
http
  .createServer((req, res) => {
    // Only same-origin paths are forwarded, and only to fixed localhost ports chosen from the table
    // above; the client never decides the host or port.
    if (!req.url.startsWith('/') || req.url.startsWith('//')) {
      res.writeHead(400);
      res.end('bad request');
      return;
    }
    const [, first, second] = req.url.split('?')[0].split('/');
    const apiPort = first === 'api' ? ROUTES.get(second) : undefined;
    const port = apiPort ?? FRONTEND_PORT;
    const path = apiPort ? req.url.slice(`/api/${second}`.length) || '/' : req.url;
    const up = http.request({ host: '127.0.0.1', port, path, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${port}` } }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    up.on('error', () => { res.writeHead(502); res.end('bad gateway'); });
    req.pipe(up);
  })
  .listen(8080, '127.0.0.1', () => console.log('proxy on 127.0.0.1:8080'));
