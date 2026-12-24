import type {
  AppState,
  GoalPrefill,
  Priority,
  Scope,
  Task,
} from '../types';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON error body.
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `请求失败（${response.status}）`;
    throw new Error(message);
  }
  return payload as T;
}

export async function getBootstrap(): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/bootstrap');
  return payload.state;
}

export async function createTask(input: {
  title: string;
  brief?: string;
  priority?: Priority;
  nodeId?: string;
}): Promise<{ state: AppState; taskId: string }> {
  return request('/api/tasks', { method: 'POST', body: JSON.stringify(input) });
}

export async function resetDemo(): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/reset', { method: 'POST' });
  return payload.state;
}

export async function patchNode(id: string, patch: Record<string, string>): Promise<AppState> {
  const payload = await request<{ state: AppState }>(`/api/nodes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return payload.state;
}

export async function createNode(input: {
  parentId: string;
  name: string;
  role: string;
  department?: string;
  appointment?: 'employee' | 'subdepartment';
  parentDepartment?: string;
  unit?: string;
}): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/nodes', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.state;
}

export async function patchCompany(patch: { name?: string; tagline?: string }): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/company', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return payload.state;
}

export async function installSkill(input: { catalogId: string; scope: Scope; nodeId?: string }): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/skills/install', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.state;
}

export async function uninstallSkill(id: string): Promise<AppState> {
  const payload = await request<{ state: AppState }>(`/api/skills/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return payload.state;
}

export async function createKnowledge(input: {
  title: string;
  content: string;
  scope: Scope;
  nodeId?: string;
  tags?: string[];
  summary?: string;
}): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/knowledge', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.state;
}

export async function deleteKnowledge(id: string): Promise<AppState> {
  const payload = await request<{ state: AppState }>(`/api/knowledge/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return payload.state;
}

export async function createProvider(input: {
  name: string;
  vendor?: string;
  model?: string;
  transport: 'cli' | 'api';
  command?: string;
  endpoint?: string;
  description?: string;
}): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/providers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.state;
}

export async function patchProvider(
  id: string,
  patch: {
    name?: string;
    vendor?: string;
    model?: string;
    transport?: 'cli' | 'api';
    command?: string;
    endpoint?: string;
    description?: string;
  },
): Promise<AppState> {
  const payload = await request<{ state: AppState }>(`/api/providers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return payload.state;
}

export async function setGlobalEngine(providerId: string): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/engine', {
    method: 'POST',
    body: JSON.stringify({ providerId }),
  });
  return payload.state;
}

export async function createMarketplace(input: {
  name: string;
  type: 'skills' | 'mcp' | 'both';
  adapter: string;
  endpoint: string;
  description?: string;
}): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/marketplaces', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.state;
}

export async function installMcp(input: { catalogId: string; scope: Scope; nodeId?: string }): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/mcp/install', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.state;
}

export async function uninstallMcp(id: string): Promise<AppState> {
  const payload = await request<{ state: AppState }>(`/api/mcp/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return payload.state;
}

export async function createCliCatalog(input: {
  name: string;
  command: string;
  category?: string;
  description?: string;
}): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/cli/catalog', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.state;
}

export async function installCli(input: { catalogId: string; scope: Scope; nodeId?: string }): Promise<AppState> {
  const payload = await request<{ state: AppState }>('/api/cli/install', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return payload.state;
}

export async function uninstallCli(id: string): Promise<AppState> {
  const payload = await request<{ state: AppState }>(`/api/cli/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return payload.state;
}

export type { Task, GoalPrefill };
