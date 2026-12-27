import { useMemo, useState, type FormEvent } from 'react';
import { Check, Globe, Lock } from 'lucide-react';
import type { AppState, CatalogSkill, Scope } from '../types';
import { installSkill } from '../lib/api';
import { SkillIcon } from './ui';
import { Modal } from './Modal';

export function InstallSkillModal({
  item,
  state,
  onClose,
  onDone,
}: {
  item: CatalogSkill;
  state: AppState;
  onClose: () => void;
  onDone: (nextState: AppState, message: string) => void;
}) {
  const alreadyGlobal = state.skills.some((skill) => skill.catalogId === item.id && skill.scope === 'global');
  const ownedPersonal = useMemo(
    () =>
      new Set(
        state.skills
          .filter((skill) => skill.catalogId === item.id && skill.scope === 'personal')
          .map((skill) => skill.ownerId),
      ),
    [state.skills, item.id],
  );
  const availableNodes = state.nodes.filter((node) => !ownedPersonal.has(node.id));
  const [scope, setScope] = useState<Scope>(alreadyGlobal ? 'personal' : 'global');
  const [nodeId, setNodeId] = useState(alreadyGlobal ? (availableNodes[0]?.id ?? '') : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedNode = state.nodes.find((node) => node.id === nodeId);

  const canSubmit = !submitting && (scope === 'global' ? !alreadyGlobal : Boolean(nodeId));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const nextState = await installSkill({
        catalogId: item.id,
        scope,
        nodeId: scope === 'personal' ? nodeId : undefined,
      });
      const message =
        scope === 'global'
          ? `「${item.name}」已全局分配`
          : `「${item.name}」已分配给 ${selectedNode?.name ?? '该成员'}`;
      onDone(nextState, message);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '分配失败，请重试。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`分配「${item.name}」`}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="skill-install-form" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? '分配中…' : '确认分配'}
          </button>
        </>
      }
    >
      <form id="skill-install-form" className="form-stack" onSubmit={handleSubmit}>
        <div className="install-preview">
          <span className="skill-icon skill-icon-lg"><SkillIcon name={item.icon} size={22} /></span>
          <div>
            <strong>{item.name}</strong>
            <span>{item.category} · {item.description}</span>
          </div>
        </div>
        <div className="scope-options" role="radiogroup" aria-label="分配范围">
          <label className={`scope-option ${scope === 'global' ? 'is-selected' : ''} ${alreadyGlobal ? 'is-disabled' : ''}`}>
            <input
              type="radio"
              name="skill-scope"
              checked={scope === 'global'}
              onChange={() => setScope('global')}
              disabled={alreadyGlobal}
            />
            <span className="scope-option-icon"><Globe size={18} /></span>
            <span className="scope-option-copy">
              <strong>全局 Skill</strong>
              <small>覆盖全部 {state.nodes.length} 位成员</small>
            </span>
            {alreadyGlobal ? <span className="scope-option-done">已分配</span> : scope === 'global' ? <Check size={16} /> : null}
          </label>
          <label className={`scope-option ${scope === 'personal' ? 'is-selected' : ''}`}>
            <input
              type="radio"
              name="skill-scope"
              checked={scope === 'personal'}
              onChange={() => setScope('personal')}
            />
            <span className="scope-option-icon"><Lock size={18} /></span>
            <span className="scope-option-copy">
              <strong>个人 Skill</strong>
              <small>只给指定成员</small>
            </span>
            {scope === 'personal' ? <Check size={16} /> : null}
          </label>
        </div>
        {scope === 'personal' ? (
          <label className="field">
            <span>分配给谁</span>
            <select value={nodeId} onChange={(event) => setNodeId(event.target.value)} required>
              {availableNodes.length === 0 ? <option value="">所有成员都已分配此 Skill</option> : null}
              {state.nodes.map((node) => (
                <option key={node.id} value={node.id} disabled={ownedPersonal.has(node.id)}>
                  {node.name} · {node.role}
                </option>
              ))}
            </select>
            {selectedNode ? (
              <small className="field-help">只有 {selectedNode.name} 可用「{item.name}」。</small>
            ) : null}
            {availableNodes.length === 0 ? (
              <small className="field-help field-help-warning">该 Skill 已分配给所有成员。</small>
            ) : null}
          </label>
        ) : null}
        {alreadyGlobal ? (
          <div className="form-note">
            <span>提示</span>
            <strong>该 Skill 已全局分配</strong>
            <small>仍可为某位成员单独分配。</small>
          </div>
        ) : null}
        {error ? <div className="form-error" role="alert">{error}</div> : null}
      </form>
    </Modal>
  );
}
