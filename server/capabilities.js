import { randomUUID } from 'node:crypto';

export function globalTools(items) {
  const unique = new Map();
  for (const item of items) {
    const key = item.catalogId || item.id;
    if (!unique.has(key) || item.scope === 'global') unique.set(key, item);
  }
  if (unique.size === items.length && items.every(item => item.scope === 'global' && item.ownerId === null)) {
    return items;
  }
  return Array.from(unique.values(), item => ({ ...item, scope: 'global', ownerId: null }));
}

export function globalAssignment(kind, item) {
  return {
    ...item,
    id: kind + '-inst-' + randomUUID().slice(0, 8),
    catalogId: item.id,
    scope: 'global',
    ownerId: null,
    installedAt: new Date().toISOString(),
  };
}

// Keep the original Markdown as data. Only extract display labels, never run its instructions.
export function uploadedSkill({ filename, content, name }) {
  if (typeof filename !== 'string' || !/^[^/\\\x00-\x1f]+\.md$/i.test(filename)) {
    throw new Error('请选择 SKILL.md 或其他 Markdown 文件。');
  }
  if (typeof content !== 'string' || !content.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(content)) {
    throw new Error('请上传非空的 UTF-8 Markdown 文本。');
  }
  if (Buffer.byteLength(content) > 256 * 1024) throw new Error('技能文件不能超过 256 KB。');
  const text = content.trim().replace(/\r\n?/g, '\n');
  const front = text.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  const body = text.slice(front?.[0].length ?? 0).trim();
  if (!body) throw new Error('技能文件缺少正文。');
  const meta = front?.[1] ?? '';
  const field = value => value?.trim().replace(/^(['"])(.*)\1$/, '$2');
  const title = field(meta.match(/^name:[ \t]*(.+)$/m)?.[1]) || body.match(/^#\s+(.+)$/m)?.[1];
  const description = field(meta.match(/^description:[ \t]*(.+)$/m)?.[1]);
  return {
    id: 'upload-' + randomUUID(),
    sourceId: 'upload',
    category: '本地上传',
    icon: 'layers',
    name: ((typeof name === 'string' && name.trim()) || title || filename.slice(0, -3)).slice(0, 100),
    description: (description && !/^[>|][-+]?$/.test(description) ? description :
      body.replace(/^# .*(?:\n|$)/, '').trim().split('\n')[0] || filename).slice(0, 600),
    content,
  };
}
