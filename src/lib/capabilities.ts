import type {
  AppState,
  InstalledCli,
  InstalledMcp,
  InstalledSkill,
  KnowledgeDoc,
} from '../types';

export interface EffectiveCapabilities {
  skills: InstalledSkill[];
  mcp: InstalledMcp[];
  cli: InstalledCli[];
  knowledge: KnowledgeDoc[];
}

function globalFirst<T extends { scope: 'global' | 'personal' }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.scope === b.scope) return 0;
    return a.scope === 'global' ? -1 : 1;
  });
}

/** Global capabilities plus the capabilities assigned to this one member. */
export function getEffectiveCapabilities(state: AppState, nodeId: string): EffectiveCapabilities {
  return {
    skills: globalFirst(state.skills.filter((item) => item.scope === 'global' || item.ownerId === nodeId)),
    mcp: globalFirst(state.mcpServers.filter((item) => item.scope === 'global' || item.ownerId === nodeId)),
    cli: globalFirst(state.cliTools.filter((item) => item.scope === 'global' || item.ownerId === nodeId)),
    knowledge: globalFirst(
      state.knowledge.filter((item) => item.scope === 'global' || item.ownerId === nodeId),
    ),
  };
}

export function capabilityTotal(capabilities: EffectiveCapabilities): number {
  return (
    capabilities.skills.length +
    capabilities.mcp.length +
    capabilities.cli.length +
    capabilities.knowledge.length
  );
}

/** Compact labels of a member's tools, useful in a manager's team overview. */
export function capabilityLabels(capabilities: EffectiveCapabilities): string[] {
  return [
    ...capabilities.skills.map((item) => item.name),
    ...capabilities.mcp.map((item) => item.name),
    ...capabilities.cli.map((item) => item.name),
  ];
}
