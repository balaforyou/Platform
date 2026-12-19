// Minimal stand-in for the Caddyfile routing, for a local rehearsal without Docker/Caddy:
// :8080 -> /api/<svc>/* to the service ports, everything else to the guest PWA's Vite on 5173.
import http from 'node:http';
const ROUTES = { 'slot-engine': 3001, identity: 3002, tenant: 3003, payment: 3004, notification: 3005 };
http
  .createServer((req, res) => {
    const m = req.url.match(/^\/api\/([a-z-]+)(\/.*)?$/);
    const svc = m && ROUTES[m[1]];
    const port = svc || 5173;
    const path = svc ? m[2] || '/' : req.url;
    const up = http.request({ host: '127.0.0.1', port, path, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${port}` } }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    up.on('error', () => { res.writeHead(502); res.end('bad gateway'); });
    req.pipe(up);
  })
  .listen(8080, () => console.log('proxy on 8080'));
