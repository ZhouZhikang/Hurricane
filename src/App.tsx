import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BookOpenText,
  CircleAlert,
  CircleCheck,
  Cpu,
  Info,
  LayoutDashboard,
  Network,
  Plug,
  Plus,
  RotateCcw,
  Sparkles,
  SquareTerminal,
  Store,
  Wifi,
  WifiOff,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { ActivityEvent, AppState, GoalPrefill, NodeStatus, Task, ToastTone } from './types';
import type { AppActions } from './lib/actions';
import { getBootstrap, resetDemo } from './lib/api';
import { isActiveStatus } from './lib/format';
import { GoalComposer } from './components/GoalComposer';
import { OverviewPage } from './pages/OverviewPage';
import { OrgPage } from './pages/OrgPage';
import { TasksPage } from './pages/TasksPage';
import { SkillsPage } from './pages/SkillsPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { EnginesPage } from './pages/EnginesPage';
import { MarketsPage } from './pages/MarketsPage';
import { McpPage } from './pages/McpPage';
import { CliPage } from './pages/CliPage';

interface ParsedRoute {
  path: string;
  rootId?: string;
}

type SseStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

interface StreamPayload {
  type: 'full' | 'snapshot';
  state?: AppState;
  tasks?: Task[];
  events?: ActivityEvent[];
  nodeStatus?: Record<string, NodeStatus>;
}

const NAV_GROUPS: {
  label: string;
  items: { path: string; label: string; icon: LucideIcon; matches: (path: string) => boolean }[];
}[] = [
  {
    label: '公司指挥',
    items: [
      { path: '/', label: '公司总览', icon: LayoutDashboard, matches: (path) => path === '/' },
      { path: '/org', label: '组织架构', icon: Network, matches: (path) => path === '/org' },
      { path: '/tasks', label: '任务中心', icon: Workflow, matches: (path) => path === '/tasks' },
    ],
  },
  {
    label: '能力底座',
    items: [
      { path: '/skills', label: 'Skill', icon: Sparkles, matches: (path) => path === '/skills' },
      { path: '/mcp', label: 'MCP', icon: Plug, matches: (path) => path === '/mcp' },
      { path: '/cli', label: 'CLI', icon: SquareTerminal, matches: (path) => path === '/cli' },
      { path: '/knowledge', label: '知识库', icon: BookOpenText, matches: (path) => path === '/knowledge' },
      { path: '/engines', label: '执行引擎', icon: Cpu, matches: (path) => path === '/engines' },
      { path: '/markets', label: '能力市场', icon: Store, matches: (path) => path === '/markets' },
    ],
  },
];

function parseRoute(): ParsedRoute {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw.startsWith('/')) return { path: '/' };
  const clean = raw.split('?')[0];
  if (clean === '/tasks' || clean === '/tasks/') return { path: '/tasks' };
  if (clean.startsWith('/tasks/')) {
    const segment = clean.slice('/tasks/'.length);
    if (segment && !segment.includes('/')) return { path: '/tasks', rootId: decodeURIComponent(segment) };
  }
  return { path: clean.replace(/\/+$/, '') || '/' };
}

function sideStatus(sseStatus: SseStatus): string {
  if (sseStatus === 'live') return '实时连接已开启';
  if (sseStatus === 'reconnecting') return '正在重新连接';
  if (sseStatus === 'offline') return '实时连接已断开';
  return '正在连接';
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [sseStatus, setSseStatus] = useState<SseStatus>('connecting');
  const [route, setRoute] = useState<ParsedRoute>(() => parseRoute());
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerPrefill, setComposerPrefill] = useState<GoalPrefill | undefined>(undefined);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [resetting, setResetting] = useState(false);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    const handleHash = () => setRoute(parseRoute());
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let source: EventSource | null = null;
    setLoading(true);
    setLoadError(null);
    setSseStatus('connecting');

    getBootstrap()
      .then((initial) => {
        if (cancelled) return;
        setState(initial);
        setLoading(false);
        source = new EventSource('/api/stream');
        source.onopen = () => {
          if (!cancelled) setSseStatus('live');
        };
        source.onerror = () => {
          if (!cancelled) setSseStatus('reconnecting');
        };
        source.onmessage = (event) => {
          if (cancelled) return;
          let payload: StreamPayload;
          try {
            payload = JSON.parse(event.data) as StreamPayload;
          } catch {
            return;
          }
          if (payload.type === 'full' && payload.state) {
            setState(payload.state);
            return;
          }
          if (payload.type === 'snapshot') {
            setState((previous) => {
              if (!previous) return previous;
              const statuses = payload.nodeStatus ?? {};
              return {
                ...previous,
                tasks: payload.tasks ?? previous.tasks,
                events: payload.events ?? previous.events,
                nodes: previous.nodes.map((node) =>
                  statuses[node.id] && statuses[node.id] !== node.status
                    ? { ...node, status: statuses[node.id] }
                    : node,
                ),
              };
            });
          }
        };
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(error instanceof Error ? error.message : '无法连接本地 Hurricane 服务。');
        setSseStatus('offline');
        setLoading(false);
      });

    return () => {
      cancelled = true;
      source?.close();
    };
  }, [reloadTick]);

  useEffect(() => {
    if (!state) return;
    document.title = `${state.company.name} · Hurricane`;
  }, [state]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [route.path, route.rootId]);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const navigate = useCallback((path: string) => {
    const next = path.startsWith('/') ? path : `/${path}`;
    const target = `#${next}`;
    if (window.location.hash === target) {
      setRoute(parseRoute());
      return;
    }
    window.location.hash = next;
  }, []);

  const toastMessage = useCallback((message: string, tone: ToastTone = 'success') => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 3800);
  }, []);

  const openGoal = useCallback((prefill?: GoalPrefill) => {
    if (!state) return;
    setComposerPrefill(prefill);
    setComposerOpen(true);
  }, [state]);

  const updateState = useCallback((next: AppState) => {
    setState(next);
  }, []);

  const actions = useMemo<AppActions>(
    () => ({ navigate, openGoal, toast: toastMessage, updateState }),
    [navigate, openGoal, toastMessage, updateState],
  );

  const dismissToast = useCallback(() => {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current);
      toastTimer.current = null;
    }
    setToast(null);
  }, []);

  const handleGoalDone = useCallback(
    (nextState: AppState, taskId: string, title: string) => {
      updateState(nextState);
      setComposerOpen(false);
      setComposerPrefill(undefined);
      toastMessage(`任务已下达：${title}`, 'success');
      navigate(`/tasks/${taskId}`);
    },
    [navigate, toastMessage, updateState],
  );

  const handleReset = useCallback(async () => {
    if (resetting) return;
    if (
      !window.confirm(
        '重置工作区？这会清空任务、成员、Skill、知识、MCP、CLI、引擎与市场配置，恢复到初始状态。',
      )
    ) {
      return;
    }
    setResetting(true);
    try {
      const next = await resetDemo();
      setState(next);
      setComposerOpen(false);
      navigate('/');
      toastMessage('工作区已恢复到初始状态', 'info');
    } catch (error) {
      toastMessage(error instanceof Error ? error.message : '重置失败，请稍后重试。', 'error');
    } finally {
      setResetting(false);
    }
  }, [navigate, resetting, toastMessage]);

  if (loading) {
    return (
      <div className="boot-screen">
        <div className="brand-mark brand-mark-lg" aria-hidden="true">H</div>
        <div className="boot-copy">
          <h1>正在加载</h1>
          <p>正在准备你的工作区…</p>
        </div>
        <div className="boot-bar" aria-hidden="true"><span /></div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="boot-screen boot-error">
        <div className="boot-error-icon"><CircleAlert size={26} /></div>
        <h1>无法连接服务</h1>
        <p>{loadError ?? '请确认 Hurricane 服务已经启动，然后再试一次。'}</p>
        <div className="boot-error-actions">
          <button type="button" className="btn btn-primary" onClick={() => setReloadTick((value) => value + 1)}>
            <RotateCcw size={16} />
            重新连接
          </button>
          <code>npm run dev</code>
        </div>
      </div>
    );
  }

  const activeGoals = state.tasks.filter((task) => !task.parentId && isActiveStatus(task.status)).length;
  const liveTone = sseStatus === 'live' ? 'is-live' : sseStatus === 'offline' ? 'is-offline' : 'is-waiting';
  const ToastIcon = toast ? (toast.tone === 'success' ? CircleCheck : toast.tone === 'error' ? CircleAlert : Info) : CircleCheck;

  let page: ReactNode;
  switch (route.path) {
    case '/org':
      page = <OrgPage state={state} actions={actions} />;
      break;
    case '/tasks':
      page = <TasksPage state={state} actions={actions} selectedRootId={route.rootId} />;
      break;
    case '/skills':
      page = <SkillsPage state={state} actions={actions} />;
      break;
    case '/mcp':
      page = <McpPage state={state} actions={actions} />;
      break;
    case '/cli':
      page = <CliPage state={state} actions={actions} />;
      break;
    case '/knowledge':
      page = <KnowledgePage state={state} actions={actions} />;
      break;
    case '/engines':
      page = <EnginesPage state={state} actions={actions} />;
      break;
    case '/markets':
      page = <MarketsPage state={state} actions={actions} />;
      break;
    case '/':
      page = <OverviewPage state={state} actions={actions} />;
      break;
    default:
      page = <OverviewPage state={state} actions={actions} />;
  }

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">H</span>
          <div className="brand-copy">
            <strong>Hurricane</strong>
            <span>AI 公司工作台</span>
          </div>
        </div>

        <div className="sidebar-workspace">
          <div className="sidebar-workspace-head">
            <span className="eyebrow">工作区</span>
            <span className="demo-tag">本地模拟</span>
          </div>
          <strong>{state.company.name}</strong>
          <span>
            {state.nodes.length} 位 AI 成员
            {activeGoals > 0 ? ` · ${activeGoals} 个任务运行中` : ' · 全员待命'}
          </span>
        </div>

        <button type="button" className="btn btn-primary sidebar-goal-btn" onClick={() => openGoal()}>
          <Plus size={17} />
          布置任务
        </button>

        <nav className="app-nav" aria-label="主导航">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-group-label">{group.label}</span>
              {group.items.map((item) => {
                const active = item.matches(route.path);
                const Icon = item.icon;
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`nav-item ${active ? 'is-active' : ''}`}
                    onClick={() => navigate(item.path)}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span className="nav-icon"><Icon size={18} strokeWidth={1.8} /></span>
                    <span className="nav-label">
                      <strong>{item.label}</strong>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className={`sidebar-live ${liveTone}`}>
            <span className="sidebar-live-icon">
              {sseStatus === 'live' ? <Wifi size={15} /> : <WifiOff size={15} />}
            </span>
            <div>
              <strong>{sideStatus(sseStatus)}</strong>
              <span>本地模拟 · v{state.meta.version}</span>
            </div>
            <span className="live-dot" />
          </div>
          <button type="button" className="sidebar-reset" onClick={() => void handleReset()} disabled={resetting}>
            <RotateCcw size={14} className={resetting ? 'is-spinning' : ''} />
            {resetting ? '正在重置…' : '重置工作区'}
          </button>
          <p className="sidebar-note">任务与汇报由本地模拟生成，不会调用真实模型。</p>
        </div>
      </aside>

      <main className="app-main" id="main">
        <div className="app-content" key={route.path}>{page}</div>
      </main>

      {composerOpen ? (
        <GoalComposer
          state={state}
          prefill={composerPrefill}
          onClose={() => {
            setComposerOpen(false);
            setComposerPrefill(undefined);
          }}
          onDone={handleGoalDone}
        />
      ) : null}

      {toast ? (
        <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite" key={toast.id}>
          <span className="toast-icon"><ToastIcon size={18} /></span>
          <span className="toast-message">{toast.message}</span>
          <button type="button" className="toast-close" onClick={dismissToast} aria-label="关闭提示">
            ×
          </button>
        </div>
      ) : null}
    </div>
  );
}
