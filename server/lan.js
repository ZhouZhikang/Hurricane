import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

const privateIPv4 = /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/;

// Cloud IDE uses a non-RFC1918 network. Only trust its domain when it resolves
// to an address actually assigned to this machine.
export function cloudHost(host = process.env.HOST) {
  return /^[a-z0-9-]+\.cloudide\.dev\.alipay\.net$/i.test(host) ? host.toLowerCase() : '';
}

export async function findLanAddress(interfaces = networkInterfaces(), host = cloudHost(), resolve = lookup) {
  const addresses = Object.values(interfaces).flat()
    .filter(item => item?.family === 'IPv4' && !item.internal)
    .map(item => item.address);
  if (host) {
    const records = await resolve(host, { family: 4, all: true }).catch(() => []);
    const match = records.find(record => addresses.includes(record.address));
    if (match) return { address: match.address, host };
  }
  const address = addresses.find(ip => privateIPv4.test(ip));
  return address && { address, host: address };
}

export function createLanServer(local, origin) {
  const token = randomBytes(24).toString('base64url');
  const csrf = randomBytes(24).toString('base64url');
  const { host: authority, port } = new URL(origin);
  const cookie = `hurricane_${port}=${token}`;
  const entry = '/open/' + token;
  function hasSession(req) {
    return req.headers.host === authority && (req.headers.cookie || '').split(/;\s*/).includes(cookie);
  }

  function validSource(req) {
    const source = req.headers.origin;
    if (source === origin) return true;
    if (source && source !== 'null') return false;
    if (['GET', 'HEAD'].includes(req.method)) return !source;
    // Some clients strip Origin. Require proof that the caller read this session's bootstrap.
    return req.url.startsWith('/api/') && req.headers['x-hurricane-csrf'] === csrf;
  }

  const server = createServer((req, res) => {
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    if (req.headers.host === authority && req.method === 'GET' && req.url === entry) {
      res.writeHead(303, {
        Location: '/', 'Referrer-Policy': 'no-referrer',
        'Set-Cookie': cookie + '; Path=/; HttpOnly; SameSite=Lax',
      });
      return res.end();
    }
    const session = hasSession(req);
    if (!session || !validSource(req)) {
      const error = session
        ? '内网请求来源校验失败，请用最新的内网链接直接打开工作台。'
        : '内网访问凭证缺失或已失效，请重新打开启动终端中最新的完整链接。';
      if (req.url.startsWith('/api/')) {
        console.warn(`[hurricane] 内网 API ${req.method} 403（${session ? '来源校验失败' : '凭证无效'}）`);
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify({ error }));
      }
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(error);
    }
    if (req.method === 'GET' && req.url === '/api/bootstrap') res.setHeader('X-Hurricane-CSRF', csrf);
    local.emit('request', req, res);
  });

  // Vite uses WebSockets for hot updates. Apply the same access checks there.
  if (local.listenerCount('upgrade')) {
    server.on('upgrade', (req, socket, head) => {
      if (!hasSession(req) || req.headers.origin !== origin) return socket.destroy();
      local.emit('upgrade', req, socket, head);
    });
  }
  return { server, url: origin + entry };
}

export function attachLan(local) {
  if (process.env.HURRICANE_LAN === '0') return;
  local.once('listening', async () => {
    const lan = await findLanAddress().catch(() => undefined);
    if (!local.listening) return;
    if (!lan) {
      console.warn('[hurricane] 未找到可用的内网地址，仅支持本机访问。');
      return;
    }
    const { port } = local.address();
    const origin = new URL(`http://${lan.host}:${port}`).origin;
    const { server, url } = createLanServer(local, origin);
    local.once('close', () => {
      server.close();
      server.closeAllConnections();
    });
    server.on('error', error => console.warn('[hurricane] 内网入口启动失败：', error.message));
    server.listen(port, lan.address, () => console.log(`[hurricane] 内网访问（含凭证，请勿公开）： ${url}`));
  });
}
