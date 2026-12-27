import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCodexArgs } from './agent.js';

test('Codex disables host MCPs and only enables globally assigned public remote MCPs', () => {
  const servers = [
    { name: 'host-server', transport: { command: 'npx', args: ['host-mcp'] } },
  ];
  const { args, selectedServers } = buildCodexArgs({
    servers,
    capabilities: {
      mcp: [{ catalogId: 'mcp-registry:mcp:team/tools', scope: 'global',
        remoteUrl: 'https://mcp.example.com/mcp', transportType: 'streamable-http' }],
      cli: [{ name: 'gh', scope: 'global' }],
    },
    model: 'gpt-6.3-astra',
  });

  assert.equal(selectedServers.length, 1);
  assert.equal(selectedServers[0].name, 'mcp_team_tools');
  assert.equal(selectedServers[0].generated, true);
  assert.equal(selectedServers[0].transport.url, 'https://mcp.example.com/mcp');
  assert.ok(args.includes('--sandbox') && args.includes('danger-full-access'));
  assert.ok(args.includes('--enable') && args.includes('shell_tool'));
  assert.ok(args.includes('--enable') && args.includes('unified_exec'));
  assert.ok(args.includes('mcp_servers.mcp_team_tools.url="https://mcp.example.com/mcp"'));
  assert.ok(args.includes('mcp_servers.mcp_team_tools.enabled=true'));
  assert.ok(args.includes('mcp_servers.host-server.enabled=false'));
  assert.ok(args.includes('approval_policy="never"'));
  assert.ok(args.includes('--disable') && args.includes('multi_agent'));
  assert.ok(args.includes('--disable') && args.includes('browser_use_external'));
});

test('MCP names are validated before they reach Codex config overrides', () => {
  assert.throws(() => buildCodexArgs({
    servers: [{ name: 'bad.name', transport: { command: 'npx', args: [] } }],
  }), /隔离本机 MCP/);
});

test('globally assigned remote MCP works without host config and ignores non-https or personal entries', () => {
  const { args, selectedServers } = buildCodexArgs({
    servers: [],
    capabilities: {
      mcp: [
        { catalogId: 'mcp-registry:mcp:acme/tools', scope: 'global',
          remoteUrl: 'https://mcp.example.com/mcp', transportType: 'http' },
        { catalogId: 'mcp-registry:mcp:local', scope: 'global', remoteUrl: 'http://localhost:3000/mcp' },
        { catalogId: 'mcp-registry:mcp:personal', scope: 'personal', remoteUrl: 'https://personal.example.com/mcp' },
      ],
    },
  });

  assert.equal(selectedServers.length, 1);
  assert.equal(selectedServers[0].name, 'mcp_acme_tools');
  assert.equal(selectedServers[0].transport.type, 'http');
  assert.ok(args.includes('mcp_servers.mcp_acme_tools.url="https://mcp.example.com/mcp"'));
  assert.ok(args.includes('mcp_servers.mcp_acme_tools.enabled=true'));
  assert.ok(!args.some(item => item.includes('personal')));
  assert.ok(!args.some(item => item.includes('localhost')));
});
