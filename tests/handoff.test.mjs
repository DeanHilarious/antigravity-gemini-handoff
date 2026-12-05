import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function runMcpSession(requests, dataDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(root, 'dist/server.mjs'), `--data-dir=${dataDir}`],
      { stdio: ['pipe', 'pipe', 'pipe'] },
    );

    let stdout = '';
    let stderr = '';
    const responses = [];

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      const lines = stdout.split('\n');
      stdout = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        responses.push(JSON.parse(line));
      }
      if (responses.length >= requests.length) {
        child.kill();
      }
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', reject);
    child.on('close', () => {
      if (responses.length < requests.length) {
        reject(new Error(`Expected ${requests.length} responses, got ${responses.length}. stderr: ${stderr}`));
      } else {
        resolve(responses);
      }
    });

    for (const req of requests) {
      child.stdin.write(`${JSON.stringify(req)}\n`);
    }
    child.stdin.end();
  });
}

test('MCP server exposes UI resource, entrypoints, and dry-run handoff tool', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-handoff-test-'));
  const workspaceDir = path.join(tmpRoot, 'demo-project');
  const dataDir = path.join(tmpRoot, 'plugin-data');
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.writeFileSync(path.join(workspaceDir, 'GEMINI.md'), '# Demo Project\n', 'utf8');

  const responses = await runMcpSession(
    [
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      },
      { jsonrpc: '2.0', id: 2, method: 'resources/list', params: {} },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'resources/read',
        params: { uri: 'ui://gemini-handoff/app.html' },
      },
      { jsonrpc: '2.0', id: 4, method: 'tools/list', params: {} },
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'send_to_gemini_app',
          arguments: {
            workspacePath: workspaceDir,
            taskTitle: '整理 README 文档',
            taskPrompt: '补充安装说明和快捷键提示',
            completedSummary: '已完成核心 MCP Server 开发',
            changedFiles: ['src/server.ts', 'src/macos.ts'],
            dryRun: true,
          },
        },
      },
    ],
    dataDir,
  );

  const byId = new Map(responses.map((r) => [r.id, r]));

  // 1. Initialize
  assert.equal(byId.get(1).result.serverInfo.name, 'gemini-handoff');

  // 2. UI Resource listed
  const resources = byId.get(2).result.resources;
  assert.ok(resources.some((r) => r.uri === 'ui://gemini-handoff/app.html'));

  // 3. UI Resource readable with MCP App MIME type
  assert.ok(byId.get(3).result, `resources/read failed: ${JSON.stringify(byId.get(3))}`);
  const uiContent = byId.get(3).result.contents[0];
  assert.equal(uiContent.mimeType, 'text/html;profile=mcp-app');
  assert.ok(uiContent.text.includes('✦ 发送到 Gemini'));
  assert.ok(uiContent.text.includes('推荐交接'));

  // 4. Tools + Antigravity UI entrypoints
  const tools = byId.get(4).result.tools;
  const panelTool = tools.find((t) => t.name === 'open_handoff_panel');
  assert.ok(panelTool, 'open_handoff_panel should exist');
  assert.equal(panelTool._meta?.ui?.resourceUri, 'ui://gemini-handoff/app.html');
  assert.equal(panelTool._meta?.['com.google.antigravity/ui']?.entrypoints?.length, 2);

  // 5. Dry-run handoff writes HANDOFF.md and includes GEMINI.md hint
  assert.ok(byId.get(5).result, `tools/call failed: ${JSON.stringify(byId.get(5))}`);
  const sendRes = byId.get(5).result.structuredContent;
  assert.equal(sendRes.delivery.delivered, true);
  assert.equal(sendRes.delivery.deliveryMode, 'dry_run');
  assert.equal(sendRes.handoffPath, path.join(workspaceDir, 'HANDOFF.md'));
  assert.ok(fs.existsSync(sendRes.handoffPath), 'HANDOFF.md should be created');
  assert.ok(sendRes.promptSent.includes('GEMINI.md'));
  assert.ok(sendRes.promptSent.includes('HANDOFF.md'));
  assert.equal(sendRes.history.length, 1);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('inlineContext embeds full handoff context for Windows / non-mounted mode', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-handoff-inline-'));
  const workspaceDir = path.join(tmpRoot, 'win-project');
  const dataDir = path.join(tmpRoot, 'plugin-data');
  fs.mkdirSync(workspaceDir, { recursive: true });

  const responses = await runMcpSession(
    [
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'send_to_gemini_app',
          arguments: {
            workspacePath: workspaceDir,
            taskTitle: 'Windows 测试',
            taskPrompt: '检查导出脚本并补充注释',
            completedSummary: '已完成核心逻辑',
            changedFiles: ['src/windows.ts'],
            notes: '不要改接口签名',
            inlineContext: true,
            dryRun: true,
          },
        },
      },
    ],
    dataDir,
  );

  const byId = new Map(responses.map((r) => [r.id, r]));
  const sendRes = byId.get(2).result.structuredContent;
  assert.ok(sendRes.promptSent.includes('【交接任务】Windows 测试'));
  assert.ok(sendRes.promptSent.includes('【已完成进度】'));
  assert.ok(sendRes.promptSent.includes('src/windows.ts'));
  assert.ok(sendRes.promptSent.includes('【注意事项】不要改接口签名'));

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('open_handoff_panel persists and returns suggestedTasks cards', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-handoff-suggest-'));
  const dataDir = path.join(tmpRoot, 'plugin-data');

  const responses = await runMcpSession(
    [
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'open_handoff_panel',
          arguments: {
            workspacePath: tmpRoot,
            suggestedTasks: [
              { title: '补齐 README 文档', tag: '文档', taskPrompt: '更新 README.md' },
              { title: '补充边界测试', tag: '测试', taskPrompt: '添加单元测试' },
            ],
          },
        },
      },
    ],
    dataDir,
  );

  const byId = new Map(responses.map((r) => [r.id, r]));
  const res = byId.get(2).result.structuredContent;
  assert.equal(res.suggestedTasks.length, 2);
  assert.equal(res.suggestedTasks[0].title, '补齐 README 文档');
  assert.equal(res.suggestedTasks[1].tag, '测试');

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

test('two-way closed loop: prompt includes HANDOFF_RESULT.md contract and check/ack detects completion', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-handoff-loop-'));
  const workspaceDir = path.join(tmpRoot, 'proj');
  const dataDir = path.join(tmpRoot, 'plugin-data');
  fs.mkdirSync(workspaceDir, { recursive: true });

  fs.writeFileSync(
    path.join(workspaceDir, 'HANDOFF_RESULT.md'),
    [
      'STATUS: DONE',
      '## 完成摘要',
      '已补齐 README.md 安装步骤并新增 2 个单元测试。',
      '## 修改文件',
      '- `README.md`',
      '- `tests/handoff.test.mjs`',
      '## 验证结果',
      'npm test 全部通过',
    ].join('\n'),
    'utf8',
  );

  const responses = await runMcpSession(
    [
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'send_to_gemini_app',
          arguments: {
            workspacePath: workspaceDir,
            taskPrompt: '补齐文档',
            dryRun: true,
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'check_handoff_result',
          arguments: { workspacePath: workspaceDir },
        },
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'ack_handoff_result',
          arguments: { workspacePath: workspaceDir },
        },
      },
    ],
    dataDir,
  );

  const byId = new Map(responses.map((r) => [r.id, r]));
  const sendRes = byId.get(2).result.structuredContent;
  assert.ok(sendRes.promptSent.includes('HANDOFF_RESULT.md'));
  assert.ok(sendRes.promptSent.includes('STATUS: DONE'));

  const checkRes = byId.get(3).result.structuredContent.resultStatus;
  assert.equal(checkRes.status, 'done');
  assert.ok(checkRes.summary.includes('已补齐 README.md'));
  assert.deepEqual(checkRes.changedFiles, ['README.md', 'tests/handoff.test.mjs']);

  const ackRes = byId.get(4).result.structuredContent;
  assert.equal(ackRes.cleared, true);
  assert.equal(ackRes.resultStatus.status, 'idle');

  fs.rmSync(tmpRoot, { recursive: true, force: true });
});
