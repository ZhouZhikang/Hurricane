/**
 * Agent runtime adapters.
 *
 * A runtime is the execution boundary between Hurricane's orchestrator and an
 * actual agent tool (Claude Code, Codex, DeepSeek, Cursor, ...). The bundled
 * "demo-runtime" produces deterministic, role-aware reports so the whole
 * delegation loop can be explored without any credentials or network calls.
 *
 * To plug in a real runtime:
 *
 *   registerRuntime('claude-code', {
 *     label: 'Claude Code CLI',
 *     async execute({ node, task, provider, goalTitle }) {
 *       // spawn `claude -p ...` or call your own bridge here
 *       return { text: result, meta: { tokens: 1234 } };
 *     },
 *   });
 *
 * Then set `provider.adapter = 'claude-code'`. Nothing else in the
 * orchestrator has to change.
 */

const runtimeRegistry = new Map();

export function registerRuntime(id, runtime) {
  if (!id || typeof runtime?.execute !== 'function') {
    throw new Error('A runtime adapter needs an id and an execute() function');
  }
  runtimeRegistry.set(id, { id, label: id, ...runtime });
  return runtime;
}

export function listRuntimes() {
  return [...runtimeRegistry.values()].map(({ id, label }) => ({ id, label }));
}

export function getRuntime(provider) {
  const id = provider?.adapter || 'demo-runtime';
  const runtime = runtimeRegistry.get(id);
  if (!runtime) {
    throw new Error(`Unknown runtime adapter: ${id}`);
  }
  return runtime;
}

const LEAF_PLAYBOOKS = {
  'emp-bailu':
    '完成主视觉与高保真界面交付：产出 2 套主视觉方向、6 个核心页面高保真稿，并整理色彩、字体与间距规范清单。与交互稿完成交叉走查，关闭 14 处视觉问题，设计规范已同步至团队知识库。',
  'emp-xuyuan':
    '完成 3 条核心用户路径的交互原型与状态设计：补齐加载、空态、错误反馈等 11 个细节，输出可点击原型与评审说明。可用性自检通过，关键操作步骤较初稿减少 2 步。',
  'emp-jiangyu':
    '访谈 8 位目标用户并完成洞察聚类：提炼 4 个高优先级需求与 2 个主要阻力，输出访谈摘录、洞察标签与一页结论。建议优先验证“自动整理”和“可追溯引用”两项能力。',
  'emp-guyan':
    '完成多智能体编排链路：实现任务拆解、逐级下派、执行与向上汇总四段流程，接入 3 个执行器适配接口；补齐失败重试与运行日志，模拟任务 100% 跑通。',
  'emp-shiyu':
    '完成知识检索接口与权限模型：实现全局 / 个人知识作用域隔离、引用溯源与审计日志；核心接口 P95 延迟 180 毫秒，新增 12 条集成测试并全部通过。',
  'emp-ache':
    '交付组织树与任务工作台前端：接入实时状态流，完成任务树、时间线与 Skill 安装交互；优化加载与空态，1440 宽度下核心页面无溢出，可访问性自检 96 分。',
  'emp-nanzhi':
    '产出发布内容与叙事素材：完成 1 篇发布文章、3 条社媒短文案与 1 份演示脚本；统一品牌语气，核心卖点与行动引导在所有物料中保持一致。',
  'emp-xiaoman':
    '搭建试用转化漏斗并设计增长实验：拆分激活 / 留存 / 付费 3 个关键指标，产出 2 个可执行实验方案与埋点清单；预计首轮可提升试用激活率 8–12%。',
};

const FALLBACK_PLAYBOOKS = [
  {
    test: /设计|视觉|交互|体验/,
    compose: ({ unit }) =>
      `完成${unit}：梳理关键用户路径，输出可评审的设计稿与规范说明，并通过交叉走查关闭全部阻塞问题。`,
  },
  {
    test: /研究|用户|访谈|洞察/,
    compose: ({ unit }) =>
      `完成${unit}：访谈目标用户并聚类洞察，输出优先级建议与风险清单，为下一步决策提供依据。`,
  },
  {
    test: /Agent|编排|平台|智能体|模型/i,
    compose: ({ unit }) =>
      `完成${unit}：实现核心流程与执行器适配，补齐日志、重试与测试，模拟链路已跑通。`,
  },
  {
    test: /前端|界面|工作台|页面/,
    compose: ({ unit }) =>
      `完成${unit}：交付核心界面与实时状态流，完成响应式与可访问性检查。`,
  },
  {
    test: /后端|API|服务|权限|架构/i,
    compose: ({ unit }) =>
      `完成${unit}：落地接口、权限与审计能力，补齐集成测试并完成性能验证。`,
  },
  {
    test: /内容|品牌|运营|文案|叙事/,
    compose: ({ unit }) =>
      `完成${unit}：产出发布文章、社媒素材与演示脚本，统一品牌表达与行动引导。`,
  },
  {
    test: /增长|渠道|数据|分析|实验|SEO/i,
    compose: ({ unit }) =>
      `完成${unit}：搭建转化漏斗与实验方案，明确埋点与判定指标。`,
  },
];

/**
 * Deterministic sandbox output. This is intentionally local and template
 * driven; a real runtime would replace this with agent output.
 */
export function composeDemoOutput({ node, goalTitle }) {
  const unit =
    (node.unit || '')
      .replace(/\s+/g, ' ')
      .replace(/^#{1,6}\s+/, '')
      .trim()
      .slice(0, 48) || node.role || '相关工作';
  const playbook = LEAF_PLAYBOOKS[node.id];
  const roleText = `${node.role || '成员'} ${node.name || ''}`.trim();
  if (playbook) {
    return `围绕「${goalTitle}」，${playbook}`;
  }
  const fallback = FALLBACK_PLAYBOOKS.find((entry) => entry.test.test(`${node.role} ${node.unit}`));
  if (fallback) {
    return `围绕「${goalTitle}」，${fallback.compose({ unit, roleText })}`;
  }
  return `围绕「${goalTitle}」，完成${unit}：输出结构化结果、关键发现与风险提示，已按汇报模板整理，可供上级汇总。`;
}

registerRuntime('demo-runtime', {
  label: '本地模拟运行时',
  description: '本地可复现的编排演示运行时。',
  async execute({ node, task, provider, goalTitle, kind = 'leaf', draft = null }) {
    // The demo runtime echoes pre-computed role playbooks; a real runtime would
    // ignore the draft or use it as a prompt scaffold and call the actual agent.
    const text = draft ?? composeDemoOutput({ node, goalTitle });
    void task;
    void kind;
    return {
      text,
      meta: {
        runtime: 'demo-runtime',
        provider: provider?.name ?? 'unknown',
        model: provider?.model ?? 'demo',
        simulated: true,
      },
    };
  },
});
