export type Scope = 'global' | 'personal';
export type NodeType = 'ceo' | 'dept' | 'lead' | 'employee';
export type NodeStatus = 'online' | 'working';
export type TaskStatus = 'queued' | 'planning' | 'running' | 'summarizing' | 'done' | 'failed';
export type Priority = 'low' | 'medium' | 'high';
export type EventKind = 'assign' | 'delegate' | 'report' | 'summary' | 'complete' | 'failed';
export type MarketplaceType = 'skills' | 'mcp' | 'both';

export interface OrgNode {
  id: string;
  parentId: string | null;
  name: string;
  role: string;
  type: NodeType;
  department: string;
  unit: string;
  avatarHue: number;
  order: number;
  status: NodeStatus;
}

export interface Provider {
  id: string;
  name: string;
  vendor: string;
  model: string;
  models?: string[];
  transport: 'cli' | 'api';
  command: string;
  endpoint: string;
  description: string;
  accent: string;
  mark: string;
  installation: {
    path: string;
    version: string;
    source: 'app' | 'cli';
  } | null;
  adapter: string;
}

export interface CatalogSkill {
  version?: string;
  id: string;
  name: string;
  category: string;
  description: string;
  icon: string;
  sourceId: string;
  installs?: number;
  homepage?: string;
  license?: string;
}

export interface InstalledSkill extends CatalogSkill {
  catalogId: string;
  id: string;
  scope: Scope;
  ownerId: string | null;
  installedAt: string;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  type: 'note' | 'doc';
  source?: 'manual' | 'yuque';
  sourceUrl?: string;
  syncedAt?: string;
  scope: Scope;
  ownerId: string | null;
  summary: string;
  content: string;
  tags: string[];
  tokens: number;
  updatedAt: string;
}

export interface Marketplace {
  id: string;
  name: string;
  type: MarketplaceType;
  adapter: string;
  endpoint: string;
  description: string;
  color: string;
  mark: string;
  status: string;
  addedAt: string;
}

export interface McpCatalogItem {
  version?: string;
  id: string;
  name: string;
  category: string;
  icon: string;
  sourceId: string;
  description: string;
  tools?: number;
  installs?: number;
  remoteUrl?: string;
  transportType?: string;
  homepage?: string;
  repositoryUrl?: string;
  requiresAuth?: boolean;
}

export interface InstalledMcp extends McpCatalogItem {
  catalogId: string;
  id: string;
  scope: 'global';
  ownerId: null;
  installedAt: string;
}

export interface CliCatalogItem {
  version?: string;
  id: string;
  name: string;
  category: string;
  description: string;
  icon: string;
  sourceId: string;
  command: string;
  installs?: number;
  homepage?: string;
  license?: string;
}

export interface InstalledCli extends CliCatalogItem {
  catalogId: string;
  id: string;
  scope: 'global';
  ownerId: null;
  installedAt: string;
}

export interface Task {
  threadId?: string;
  turnId?: string;
  providerId?: string;
  model?: string;
  summaryOnlySkills?: string[];
  messages?: ChatMessage[];
  id: string;
  parentId: string | null;
  rootId: string;
  nodeId: string;
  title: string;
  brief: string;
  priority: Priority;
  status: TaskStatus;
  depth: number;
  order: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  result: string | null;
  error?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface ActivityEvent {
  id: string;
  kind: EventKind;
  actorId: string | null;
  targetId: string | null;
  taskId: string | null;
  rootId: string | null;
  message: string;
  at: string;
}

export interface RuntimeAdapterMeta {
  id: string;
  label: string;
}

export interface MarketAdapterMeta {
  id: string;
  label: string;
  description: string;
  supports: string[];
}

export interface Company {
  name: string;
  ceoId: string;
  defaultProviderId: string;
  tagline: string;
}

export interface AppState {
  schema: number;
  company: Company;
  nodes: OrgNode[];
  providers: Provider[];
  agentScan: {
    checkedAt: string;
    missing: string[];
    failed: string[];
  };
  skillCatalog: CatalogSkill[];
  skills: InstalledSkill[];
  knowledge: KnowledgeDoc[];
  marketplaces: Marketplace[];
  mcpCatalog: McpCatalogItem[];
  mcpServers: InstalledMcp[];
  cliCatalog: CliCatalogItem[];
  cliTools: InstalledCli[];
  tasks: Task[];
  events: ActivityEvent[];
  meta: {
    product: string;
    version: string;
    demo: boolean;
    runtimeMode: string;
    serverTime: string;
    revision: number;
  };
  runtimeAdapters: RuntimeAdapterMeta[];
  marketplaceAdapters: MarketAdapterMeta[];
}

export interface GoalPrefill {
  threadId?: string;
  nodeId?: string;
}

export type ToastTone = 'success' | 'error' | 'info';
