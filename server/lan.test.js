import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { cloudHost, createLanServer, findLanAddress } from './lan.js';

test('LAN discovery prefers verified Cloud IDE DNS, then a private IPv4 interface', async () => {
  const host = cloudHost('example.cloudide.dev.alipay.net');
  assert.equal(cloudHost('example.cloudide.dev.alipay.net.invalid'), '');
  const interfaces = {
    lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    eth0: [{ family: 'IPv4', address: '203.0.113.1' }],
    eth1: [{ family: 'IPv4', address: '192.168.1.5' }],
  };
  const matched = await findLanAddress(interfaces, host, async () => [{ address: '203.0.113.1' }]);
  assert.deepEqual(matched, { address: '203.0.113.1', host });
  const fallback = { address: '192.168.1.5', host: '192.168.1.5' };
  assert.deepEqual(await findLanAddress(interfaces, host, async () => [{ address: '203.0.113.2' }]), fallback);
  assert.deepEqual(await findLanAddress(interfaces, host, async () => { throw new Error('offline'); }), fallback);
  assert.equal(await findLanAddress({ eth0: interfaces.eth0 }, ''), undefined);
});

test('LAN entry authenticates the browser, blocks cross-origin writes and rotates on restart', async t => {
  const local = createServer((req, res) => res.end('workspace'));
  const origin = 'http://lan.test:5173';
  const { server, url } = createLanServer(local, origin);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = async (path, headers = {}, method = 'GET') => {
    const req = httpRequest(base + path, {
      method, headers: { host: new URL(origin).host, ...headers },
    });
    req.end();
    const [res] = await once(req, 'response');
    res.body = '';
    for await (const chunk of res) res.body += chunk;
    return res;
  };
  const expired = await request('/api/bootstrap');
  assert.equal(expired.statusCode, 403);
  assert.match(JSON.parse(expired.body).error, /凭证/);
  assert.equal(expired.headers['x-hurricane-csrf'], undefined);
  const entry = await request(new URL(url).pathname);
  assert.equal(entry.statusCode, 303);
  assert.equal(entry.headers.location, '/');
  assert.equal(entry.headers['referrer-policy'], 'no-referrer');
  const cookie = entry.headers['set-cookie'][0].split(';')[0];
  assert.equal((await request('/', { cookie })).statusCode, 200);
  assert.equal((await request('/', { cookie, host: 'other.test' })).statusCode, 403);
  assert.equal((await request('/api/tasks', { cookie }, 'POST')).statusCode, 403);
  assert.equal((await request('/api/tasks', { cookie, origin: 'http://other.test' }, 'POST')).statusCode, 403);
  assert.equal((await request('/api/tasks', { cookie, origin }, 'POST')).statusCode, 200);
  const bootstrap = await request('/api/bootstrap', { cookie });
  const csrf = bootstrap.headers['x-hurricane-csrf'];
  assert.ok(csrf);
  const headers = { cookie, 'x-hurricane-csrf': csrf };
  for (const [path, method] of [['/api/nodes/ceo', 'PATCH'], ['/api/marketplaces/antmcp/search', 'POST']]) {
    assert.equal((await request(path, headers, method)).statusCode, 200);
    assert.equal((await request(path, { ...headers, origin: 'null' }, method)).statusCode, 200);
    assert.equal((await request(path, { ...headers, origin: 'http://other.test' }, method)).statusCode, 403);
    assert.equal((await request(path, { ...headers, cookie: '' }, method)).statusCode, 403);
    const denied = await request(path, { cookie, origin: 'null', 'x-hurricane-csrf': 'wrong' }, method);
    assert.equal(denied.statusCode, 403);
    assert.match(JSON.parse(denied.body).error, /来源/);
  }
  const next = createLanServer(local, origin);
  assert.notEqual(next.url, url);
  assert.equal((await request(new URL(next.url).pathname)).statusCode, 403);
});
