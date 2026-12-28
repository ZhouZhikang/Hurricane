import { useState, type FormEvent } from 'react';
import type { AppState } from '../types';
import { patchOrganization } from '../lib/api';
import { Modal } from './Modal';

export function OrganizationModal({
  state,
  onClose,
  onSaved,
}: {
  state: AppState;
  onClose: () => void;
  onSaved: (nextState: AppState) => void;
}) {
  const [name, setName] = useState(state.organization.name);
  const [tagline, setTagline] = useState(state.organization.tagline);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError('组织名称不能为空。');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const nextState = await patchOrganization({ name: name.trim(), tagline: tagline.trim() });
      onSaved(nextState);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '保存失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="编辑组织信息"
      subtitle="只改组织名称与标语，不会影响组织成员。"
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="organization-form" className="btn btn-primary" disabled={submitting}>
            {submitting ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <form id="organization-form" className="form-stack" onSubmit={handleSubmit}>
        <label className="field">
          <span>组织名称</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={30}
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span>一句话标语</span>
          <textarea
            value={tagline}
            onChange={(event) => setTagline(event.target.value)}
            rows={3}
            maxLength={120}
          />
        </label>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
