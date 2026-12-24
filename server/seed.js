const NOW = () => Date.now();
const isoAgo = (now, msAgo) => new Date(now - msAgo).toISOString();

const DAY = 24 * 60 * 60 * 1000;

/**
 * Schema 5 makes the execution engine a workspace-level setting. Existing
 * workspaces are upgraded in place; their current engine selection is kept
 * (the old DeepSeek provider is renamed to DeepSeek Harness).
 * Schemas 1 and 2 were seeded demo companies, so loading one starts fresh.
 */
export const GLOBAL_ENGINE_ID = 'deepseek-harness';

export function migrateState(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.schema === 5) return parsed;
  if (parsed.schema === 3 || parsed.schema === 4) {
    const providers = (Array.isArray(parsed.providers) ? parsed.providers : []).map((provider) =>
      provider.id === 'deepseek'
        ? {
            ...provider,
            id: GLOBAL_ENGINE_ID,
            name: 'DeepSeek Harness',
            vendor: 'DeepSeek',
            model: 'deepseek-harness',
            transport: 'cli',
            command: 'dsh',
            endpoint: '',
            description: '本机接入的 DeepSeek Harness 执行引擎。',
            mark: 'DH',
            accent: '#00a19c',
          }
        : provider,
    );
    const oldEngine = parsed.company?.defaultProviderId;
    const defaultProviderId = oldEngine === 'deepseek' ? GLOBAL_ENGINE_ID : oldEngine;
    return {
      ...parsed,
      schema: 5,
      providers,
      company: { ...parsed.company, defaultProviderId },
      nodes: (Array.isArray(parsed.nodes) ? parsed.nodes : []).map((node) => {
        const { providerId: _retiredProvider, ...rest } = node;
        return rest;
      }),
      cliCatalog: parsed.cliCatalog ?? seedCliCatalog(),
      cliTools: parsed.cliTools ?? [],
    };
  }
  if (parsed.schema === 1 || parsed.schema === 2) return createInitialState();
  return null;
}

function seedProviders() {
  return [
    {
      id: GLOBAL_ENGINE_ID,
      name: 'DeepSeek Harness',
      vendor: 'DeepSeek',
      model: 'deepseek-harness',
      transport: 'cli',
      command: 'dsh',
      endpoint: '',
      description: '本机接入的 DeepSeek Harness 执行引擎。',
      accent: '#00a19c',
      mark: 'DH',
      configured: true,
      credentialConfigured: true,
      adapter: 'demo-runtime',
    },
    {
      id: 'claude',
      name: 'Claude Code',
      vendor: 'Anthropic',
      model: 'claude-sonnet-4-5',
      transport: 'cli',
      command: 'claude -p',
      endpoint: '',
      description: '适合长上下文规划、设计与代码审阅的智能体运行时。',
      accent: '#e7a56b',
      mark: 'C',
      configured: true,
      credentialConfigured: true,
      adapter: 'demo-runtime',
    },
    {
      id: 'codex',
      name: 'Codex',
      vendor: 'OpenAI',
      model: 'gpt-5-codex',
      transport: 'cli',
      command: 'codex exec',
      endpoint: '',
      description: '擅长代码生成、重构与工程任务执行。',
      accent: '#7bd8c5',
      mark: 'CX',
      configured: true,
      credentialConfigured: true,
      adapter: 'demo-runtime',
    },
    {
      id: 'gemini',
      name: 'Gemini CLI',
      vendor: 'Google',
      model: 'gemini-2.5-pro',
      transport: 'cli',
      command: 'gemini',
      endpoint: '',
      description: '超长上下文，多模态理解与终端执行。',
      accent: '#b99cff',
      mark: 'G',
      configured: false,
      credentialConfigured: false,
      adapter: 'demo-runtime',
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      vendor: 'OpenCode',
      model: 'auto',
      transport: 'cli',
      command: 'opencode run',
      endpoint: '',
      description: '开源、可自托管的终端智能体运行时。',
      accent: '#f7a1b5',
      mark: 'OC',
      configured: false,
      credentialConfigured: false,
      adapter: 'demo-runtime',
    },
  ];
}

function seedSkillCatalog() {
  return [
    {
      id: 'skill-research',
      name: '深度研究',
      category: '研究',
      description: '多源检索、交叉验证并产出带引用的研究简报。',
      icon: 'telescope',
      sourceId: 'skills-sh',
    },
    {
      id: 'skill-data',
      name: '数据分析',
      category: '数据',
      description: '清洗数据、发现指标异常并生成可复用的分析结论。',
      icon: 'chart',
      sourceId: 'skills-sh',
    },
    {
      id: 'skill-web',
      name: '网页抓取',
      category: '自动化',
      description: '提取网页正文、表格与链接，整理成结构化信息。',
      icon: 'globe',
      sourceId: 'skills-sh',
    },
    {
      id: 'skill-slides',
      name: '幻灯片生成',
      category: '效率',
      description: '把大纲与素材转成结构清晰的演示文稿。',
      icon: 'slides',
      sourceId: 'clawhub',
    },
    {
      id: 'skill-voice',
      name: '品牌语调',
      category: '内容',
      description: '以统一的品牌语气润色文案并检查表达一致性。',
      icon: 'feather',
      sourceId: 'anthropic-skills',
    },
    {
      id: 'skill-code-review',
      name: '代码审查',
      category: '工程',
      description: '按团队规范检查变更、识别风险并给出修改建议。',
      icon: 'code',
      sourceId: 'anthropic-skills',
    },
    {
      id: 'skill-figma',
      name: '设计交接',
      category: '设计',
      description: '读取 Figma 设计稿并转换为组件规范与实现说明。',
      icon: 'pen',
      sourceId: 'clawhub',
    },
    {
      id: 'skill-seo',
      name: 'SEO 关键词研究',
      category: '增长',
      description: '挖掘搜索意图、聚类关键词并规划内容矩阵。',
      icon: 'search',
      sourceId: 'clawhub',
    },
    {
      id: 'skill-interview',
      name: '用户访谈',
      category: '研究',
      description: '生成访谈提纲，提炼原话、标签与关键洞察。',
      icon: 'chat',
      sourceId: 'skills-sh',
    },
    {
      id: 'skill-sql',
      name: 'SQL 分析',
      category: '数据',
      description: '编写并解释 SQL，生成分析查询与结果校验。',
      icon: 'database',
      sourceId: 'skills-sh',
    },
    {
      id: 'skill-competitor',
      name: '竞品监控',
      category: '研究',
      description: '持续追踪竞品更新与定价变化，输出周度简报。',
      icon: 'radar',
      sourceId: 'clawhub',
    },
    {
      id: 'skill-qa',
      name: '测试用例生成',
      category: '工程',
      description: '根据需求与边界条件生成回归测试用例。',
      icon: 'check',
      sourceId: 'anthropic-skills',
    },
  ];
}

function seedMarketplaces() {
  return [
    {
      id: 'skills-sh',
      name: 'Skills.sh',
      type: 'skills',
      adapter: 'skills-manifest-v1',
      endpoint: 'https://skills.sh/api/catalog',
      description: '社区驱动的智能体 Skill 开放目录。',
      color: '#d9f56b',
      mark: 'S',
      status: 'connected',
      addedAt: isoAgo(NOW(), 20 * DAY),
    },
    {
      id: 'clawhub',
      name: 'ClawHub',
      type: 'skills',
      adapter: 'clawhub-api',
      endpoint: 'https://clawhub.ai/api/v1/skills',
      description: '面向个人的智能体 Skill 与工作流集市。',
      color: '#ffac62',
      mark: 'CL',
      status: 'connected',
      addedAt: isoAgo(NOW(), 16 * DAY),
    },
    {
      id: 'anthropic-skills',
      name: 'Anthropic Skill 仓库',
      type: 'skills',
      adapter: 'anthropic-skills',
      endpoint: 'https://github.com/anthropics/skills',
      description: 'Anthropic 官方 Skill 仓库与规范。',
      color: '#e7a56b',
      mark: 'A',
      status: 'connected',
      addedAt: isoAgo(NOW(), 13 * DAY),
    },
    {
      id: 'smithery',
      name: 'Smithery',
      type: 'mcp',
      adapter: 'mcp-registry-v1',
      endpoint: 'https://registry.smithery.ai/servers',
      description: '发现并接入可直接使用的 MCP 服务。',
      color: '#8bafff',
      mark: 'SM',
      status: 'connected',
      addedAt: isoAgo(NOW(), 10 * DAY),
    },
  ];
}

function seedMcpCatalog() {
  return [
    {
      id: 'mcp-github',
      name: 'GitHub',
      category: '研发',
      icon: 'git',
      sourceId: 'smithery',
      description: '读写仓库、议题、合并请求与搜索代码。',
      tools: 14,
    },
    {
      id: 'mcp-browser',
      name: 'Browserbase',
      category: '自动化',
      icon: 'globe',
      sourceId: 'smithery',
      description: '云端浏览器，执行网页访问与信息提取。',
      tools: 10,
    },
    {
      id: 'mcp-notion',
      name: 'Notion',
      category: '知识',
      icon: 'book',
      sourceId: 'smithery',
      description: '检索团队文档与知识库页面。',
      tools: 8,
    },
    {
      id: 'mcp-figma',
      name: 'Figma',
      category: '设计',
      icon: 'pen',
      sourceId: 'smithery',
      description: '读取设计稿、图层与设计规范。',
      tools: 6,
    },
    {
      id: 'mcp-postgres',
      name: 'PostgreSQL',
      category: '数据',
      icon: 'database',
      sourceId: 'smithery',
      description: '只读查询业务数据库与数据字典。',
      tools: 5,
    },
    {
      id: 'mcp-slack',
      name: 'Slack',
      category: '协作',
      icon: 'megaphone',
      sourceId: 'smithery',
      description: '读取频道上下文并发送协作消息。',
      tools: 7,
    },
  ];
}

function seedCliCatalog() {
  return [
    {
      id: 'cli-git',
      name: 'Git',
      category: '版本控制',
      icon: 'git',
      sourceId: 'builtin',
      command: 'git',
      description: '检查代码变更、查看提交历史并管理分支。',
    },
    {
      id: 'cli-gh',
      name: 'GitHub CLI',
      category: '研发',
      icon: 'git',
      sourceId: 'builtin',
      command: 'gh',
      description: '在终端查看议题、合并请求和发布记录。',
    },
    {
      id: 'cli-npm',
      name: 'npm',
      category: '工程',
      icon: 'code',
      sourceId: 'builtin',
      command: 'npm',
      description: '安装依赖、执行脚本并构建前端项目。',
    },
    {
      id: 'cli-python',
      name: 'Python',
      category: '数据',
      icon: 'terminal',
      sourceId: 'builtin',
      command: 'python3',
      description: '运行数据处理脚本并验证分析结果。',
    },
    {
      id: 'cli-rg',
      name: 'ripgrep',
      category: '研发',
      icon: 'search',
      sourceId: 'builtin',
      command: 'rg',
      description: '在项目资料和代码中快速搜索文本。',
    },
    {
      id: 'cli-curl',
      name: 'curl',
      category: '接口',
      icon: 'globe',
      sourceId: 'builtin',
      command: 'curl',
      description: '调用接口并保存或检查返回内容。',
    },
    {
      id: 'cli-jq',
      name: 'jq',
      category: '数据',
      icon: 'chart',
      sourceId: 'builtin',
      command: 'jq',
      description: '筛选和整理 JSON 数据中的关键字段。',
    },
    {
      id: 'cli-docker',
      name: 'Docker',
      category: '工程',
      icon: 'layers',
      sourceId: 'builtin',
      command: 'docker',
      description: '构建镜像并在隔离环境中运行服务。',
    },
  ];
}

export function createInitialState() {
  return {
    schema: 5,
    company: {
      name: '未命名公司',
      ceoId: 'ceo',
      defaultProviderId: GLOBAL_ENGINE_ID,
      tagline: '设置 CEO 与团队，把目标逐级拆解，把汇报逐级汇总。',
    },
    nodes: [
      {
        id: 'ceo',
        parentId: null,
        name: '待任命的 CEO',
        role: '首席执行官',
        type: 'ceo',
        department: '全公司',
        unit: '',
        avatarHue: 214,
        order: 0,
        status: 'online',
      },
    ],
    providers: seedProviders(),
    skillCatalog: seedSkillCatalog(),
    skills: [],
    knowledge: [],
    marketplaces: seedMarketplaces(),
    mcpCatalog: seedMcpCatalog(),
    mcpServers: [],
    cliCatalog: seedCliCatalog(),
    cliTools: [],
    tasks: [],
    events: [],
  };
}
