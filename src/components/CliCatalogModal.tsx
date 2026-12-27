import { useState, type FormEvent } from 'react';
import type { AppState } from '../types';
import { createCliCatalog } from '../lib/api';
import { Modal } from './Modal';

export function CliCatalogModal({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [command, setCommand] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSubmit = name.trim().length > 0 && command.trim().length > 0 && !submitting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const nextState = await createCliCatalog({
        name: name.trim(),
        command: command.trim(),
        category: category.trim() || undefined,
        description: description.trim() || undefined,
      });
      onDone(nextState, `已为全员添加「${name.trim()}」`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '新增失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="新增 CLI"
      subtitle="保存后加入 CLI 目录，所有成员共享。"
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="cli-catalog-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '登记中…' : '添加并共享'}
          </button>
        </>
      }
    >
      <form id="cli-catalog-form" className="form-stack" onSubmit={handleSubmit}>
        <label className="field">
          <span>CLI 名称</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            placeholder="例如：ffmpeg"
            autoFocus
            required
          />
        </label>
        <label className="field">
          <span>启动命令</span>
          <input
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            maxLength={80}
            placeholder="例如：ffmpeg -i"
            required
          />
          <small className="field-help">只记录命令与说明，当前不会真的执行命令。</small>
        </label>
        <label className="field">
          <span>类别 <em>可选</em></span>
          <input
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            maxLength={20}
            placeholder="例如：研发、数据、设计"
          />
        </label>
        <label className="field">
          <span>说明 <em>可选</em></span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={160}
            rows={2}
            placeholder="这个 CLI 能帮员工完成什么？"
          />
        </label>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
