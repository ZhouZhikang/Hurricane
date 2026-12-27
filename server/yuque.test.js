import test from 'node:test';
import assert from 'node:assert/strict';
import { parseYuqueUrl, syncYuqueDocument } from './adapters/yuque.js';

test('parses only supported Yuque document URLs', () => {
  assert.deepEqual(parseYuqueUrl('https://www.yuque.com/acme/handbook/start'), {
    url: new URL('https://www.yuque.com/acme/handbook/start'),
    owner: 'acme', repo: 'handbook', slug: 'start',
  });
  assert.throws(() => parseYuqueUrl('http://www.yuque.com/acme/handbook/start'), /https/);
  assert.throws(() => parseYuqueUrl('https://example.com/acme/handbook/start'), /yuque/);
  assert.throws(() => parseYuqueUrl('https://www.yuque.com/acme'), /知识库和文档/);
});

test('syncs a Yuque API document without persisting the token', async () => {
  let request;
  const result = await syncYuqueDocument({
    url: 'https://www.yuque.com/acme/handbook/start',
    token: 'secret-token',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return new Response(JSON.stringify({ data: {
        title: '团队手册', body: '# 交付规范\n\n先确认目标。', description: '交付规范摘要',
      } }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  assert.equal(result.title, '团队手册');
  assert.equal(result.content, '# 交付规范\n\n先确认目标。');
  assert.equal(result.summary, '交付规范摘要');
  assert.equal(request.options.headers.Authorization, 'Bearer secret-token');
  assert.ok(!JSON.stringify(result).includes('secret-token'));
});

test('falls back to public page text when the Yuque API needs authentication', async () => {
  const calls = [];
  const result = await syncYuqueDocument({
    url: 'https://www.yuque.com/acme/handbook/start',
    fetchImpl: async (url) => {
      calls.push(String(url));
      if (calls.length === 1) return new Response('{}', { status: 401 });
      return new Response('<html><head><meta property="og:title" content="公开手册"></head><body><article>第一段<br>第二段</article></body></html>', { status: 200 });
    },
  });
  assert.equal(result.title, '公开手册');
  assert.match(result.content, /第一段/);
  assert.equal(calls.length, 2);
});
