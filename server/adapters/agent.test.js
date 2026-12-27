import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCodexArgs } from './agent.js';

test('Codex receives shell access and only globally assigned MCP servers', () => {
  const servers = [
    { name: 'AntCodeMCP', transport: { command: 'npx', args: ['mcp.ant.antcodemcp.code.mcpserver'] } },
    { name: 'other-server', transport: { command: 'npx', args: ['mcp.ant.other.service'] } },
  ];
  const { args, selectedServers } = buildCodexArgs({
    servers,
    capabilities: {
      mcp: [{ catalogId: 'antmcp:mcp:mcp.ant.antcodemcp.code.mcpserver', scope: 'global' }],
      cli: [{ name: 'antlogs-cli', scope: 'global' }],
    },
    model: 'gpt-6.3-astra',
  });

  assert.deepEqual(selectedServers, [servers[0]]);
  assert.ok(args.includes('--sandbox') && args.includes('danger-full-access'));
  assert.ok(args.includes('--enable') && args.includes('shell_tool'));
  assert.ok(args.includes('--enable') && args.includes('unified_exec'));
  assert.ok(args.includes('mcp_servers.AntCodeMCP.enabled=true'));
  assert.ok(args.includes('mcp_servers.other-server.enabled=false'));
  assert.ok(args.includes('approval_policy="never"'));
  assert.ok(args.includes('--disable') && args.includes('multi_agent'));
  assert.ok(args.includes('--disable') && args.includes('browser_use_external'));
});

test('MCP names are validated before they reach Codex config overrides', () => {
  assert.throws(() => buildCodexArgs({
    servers: [{ name: 'bad.name', transport: { command: 'npx', args: [] } }],
  }), /隔离本机 MCP/);
});

test('globally assigned MCP without a host config is injected through ATC for this turn', () => {
  const { args, selectedServers } = buildCodexArgs({
    servers: [],
    capabilities: {
      mcp: [{ catalogId: 'antmcp:mcp:mcp.ant.alipaybase-antlogsmcp.mcp-server', scope: 'global' }],
    },
  });

  assert.equal(selectedServers.length, 1);
  assert.equal(selectedServers[0].transport.command, 'atc');
  assert.ok(args.includes('mcp_servers.mcp_ant_alipaybase-antlogsmcp_mcp-server.command="atc"'));
  assert.ok(args.includes('mcp_servers.mcp_ant_alipaybase-antlogsmcp_mcp-server.args=["mcp","run","mcp.ant.alipaybase-antlogsmcp.mcp-server"]'));
  assert.ok(args.includes('mcp_servers.mcp_ant_alipaybase-antlogsmcp_mcp-server.enabled=true'));
});
