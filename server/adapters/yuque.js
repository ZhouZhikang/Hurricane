const YUQUE_HOST = /(^|\.)yuque\.com$/i;
const MAX_CONTENT = 12000;

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function parseYuqueUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Object.assign(new Error('请输入有效的语雀文档地址。'), { status: 400 });
  }
  if (url.protocol !== 'https:' || !YUQUE_HOST.test(url.hostname)) {
    throw Object.assign(new Error('只支持 https://*.yuque.com 的语雀文档地址。'), { status: 400 });
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 3 || ['api', 'login', 'dashboard'].includes(parts[0].toLowerCase())) {
    throw Object.assign(new Error('语雀地址需要包含知识库和文档路径。'), { status: 400 });
  }
  return { url, owner: parts[0], repo: parts[1], slug: parts[2] };
}

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&#39;/g, "'").replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function pageTitle(html) {
  return html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1]
    || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    || '';
}

async function responseJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function syncYuqueDocument({ url: sourceUrl, token = '', fetchImpl = fetch, signal } = {}) {
  const parsed = parseYuqueUrl(sourceUrl);
  const headers = { Accept: 'application/json' };
  if (token.trim()) headers.Authorization = `Bearer ${token.trim()}`;
  const apiUrl = `${parsed.url.origin}/api/v2/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/docs/${encodeURIComponent(parsed.slug)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener('abort', forwardAbort, { once: true });
  try {
    const response = await fetchImpl(apiUrl, { headers, signal: controller.signal });
    const payload = await responseJson(response);
    const data = payload?.data;
    const content = cleanText(data?.body, MAX_CONTENT);
    if (response.ok && content) {
      return {
        title: cleanText(data.title, 100) || parsed.slug,
        content,
        summary: cleanText(data.description, 180),
        sourceUrl: parsed.url.toString(),
      };
    }

    // Public documents can still be readable when the API requires a token.
    if (!token.trim()) {
      const page = await fetchImpl(parsed.url, { headers: { Accept: 'text/html' }, signal: controller.signal });
      const html = await page.text();
      const pageContent = stripHtml(html).slice(0, MAX_CONTENT);
      if (page.ok && pageContent) {
        return {
          title: cleanText(pageTitle(html), 100) || parsed.slug,
          content: pageContent,
          summary: '',
          sourceUrl: parsed.url.toString(),
        };
      }
    }
    throw new Error('语雀文档无法读取，请检查地址、公开权限或 Token。');
  } catch (error) {
    if (error?.status === 400) throw error;
    if (error?.name === 'AbortError') {
      throw Object.assign(new Error('读取语雀文档超时，请稍后重试。'), { status: 504 });
    }
    if (error?.message?.startsWith('语雀文档无法读取')) {
      throw Object.assign(error, { status: 502 });
    }
    throw Object.assign(new Error('无法连接语雀，请检查内网连接和文档权限。'), { status: 502 });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', forwardAbort);
  }
}
