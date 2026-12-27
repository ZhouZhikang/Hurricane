import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { AppActions } from '../lib/actions';
import { installCli, installMcp } from '../lib/api';

interface Props {
  kind: 'mcp' | 'cli';
  item: { id: string; name: string };
  installed: boolean;
  actions: AppActions;
}

export function GlobalToolAction({ kind, item, installed, actions }: Props) {
  const [pending, setPending] = useState(false);

  async function add() {
    setPending(true);
    try {
      const install = kind === 'mcp' ? installMcp : installCli;
      actions.updateState(await install({ catalogId: item.id }));
      actions.toast(`已为全员添加「${item.name}」`);
    } catch (error) {
      actions.toast(error instanceof Error ? error.message : '添加失败，请重试。', 'error');
    } finally {
      setPending(false);
    }
  }

  if (installed) return null;
  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={add} disabled={pending}>
      <Plus size={14} />{pending ? '添加中…' : '添加'}
    </button>
  );
}
