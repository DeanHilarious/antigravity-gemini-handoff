import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  acknowledgeHandoffResult,
  buildGeminiPrompt,
  expandHome,
  readHandoffResult,
  shouldStartNewChatForWorkspace,
  writeHandoffFile,
} from './handoff.js';
import { checkEnvironment, deliverToGeminiApp, openAccessibilitySettings } from './platform.js';
import { appendHistory, loadState, saveSuggestedTasks, updatePrefs, type SuggestedTask } from './state.js';

const APP_URI = 'ui://gemini-handoff/app.html';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseDataDir(): string {
  const arg = process.argv.find((item) => item.startsWith('--data-dir='));
  if (arg) {
    const value = arg.slice('--data-dir='.length).trim();
    if (value) return value;
  }
  return path.join(os.homedir(), '.gemini', 'config', 'plugin-data', 'gemini-handoff');
}

function loadAppHtml(): string {
  const envPath = process.env.GEMINI_HANDOFF_APP_HTML;
  const candidates = [
    ...(envPath ? [envPath] : []),
    path.resolve(__dirname, 'app.html'),
    path.resolve(__dirname, '..', 'dist', 'app.html'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      return fs.readFileSync(file, 'utf8');
    }
  }
  throw new Error(`UI bundle not found. Checked: ${candidates.join(', ')}`);
}

const dataDir = parseDataDir();

const server = new McpServer(
  {
    name: 'gemini-handoff',
    version: '0.3.0',
  },
  {
    capabilities: {
      resources: {},
      tools: {},
    },
  },
);

server.registerResource(
  'gemini-handoff-ui',
  APP_URI,
  {
    title: 'Gemini 客户端接力面板',
    description: 'Antigravity to Gemini macOS desktop app handoff UI',
    mimeType: 'text/html;profile=mcp-app',
  },
  async () => ({
    contents: [
      {
        uri: APP_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: loadAppHtml(),
        _meta: {
          ui: {
            prefersBorder: false,
          },
        },
      },
    ],
  }),
);

server.registerTool(
  'open_handoff_panel',
  {
    title: '发给 Gemini 客户端',
    description:
      'Open the Gemini Desktop App handoff panel (sidebar, side pane, or inline card) with optional prefilled task context.',
    inputSchema: {
      workspacePath: z.string().optional().describe('Local shared workspace directory path'),
      taskTitle: z.string().optional().describe('Short title for this handoff task'),
      taskPrompt: z.string().optional().describe('Instruction for the Gemini desktop app'),
      completedSummary: z.string().optional().describe('Summary of work already done in Antigravity'),
      changedFiles: z.array(z.string()).optional().describe('Modified file paths for HANDOFF.md'),
      notes: z.string().optional().describe('Extra constraints or notes for Gemini'),
      suggestedTasks: z
        .array(
          z.object({
            id: z.string().optional(),
            title: z.string().min(1).describe('Short card title, e.g. 补齐 README 文档'),
            tag: z.string().optional().describe('Short category badge, e.g. 文档 / 测试 / 文案'),
            taskPrompt: z.string().min(1).describe('Complete ready-to-send prompt for Gemini'),
          }),
        )
        .max(6)
        .optional()
        .describe('2-4 recommended follow-up tasks that the user can dispatch with one click'),
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: '发给 Gemini' },
          { type: 'global', title: 'Gemini 接力' },
        ],
      },
    },
  },
  async (args) => {
    let state = loadState(dataDir);
    const env = checkEnvironment();
    const workspacePath = args.workspacePath || state.prefs.workspacePath || process.cwd();

    if (args.suggestedTasks?.length) {
      const normalized: SuggestedTask[] = args.suggestedTasks.map((t, i) => ({
        id: t.id || `task-${Date.now()}-${i}`,
        title: t.title.trim(),
        tag: t.tag?.trim() || '推荐',
        taskPrompt: t.taskPrompt.trim(),
      }));
      state = saveSuggestedTasks(dataDir, normalized, workspacePath);
    }

    const draft = {
      workspacePath,
      taskTitle: args.taskTitle || '',
      taskPrompt: args.taskPrompt || '',
      completedSummary: args.completedSummary || '',
      changedFiles: args.changedFiles || [],
      notes: args.notes || '',
    };

    return {
      content: [
        {
          type: 'text',
          text: args.suggestedTasks?.length
            ? `已生成 ${args.suggestedTasks.length} 个推荐交接任务，点击卡片即可一键发送到 Gemini 客户端。`
            : draft.taskPrompt
            ? `已打开「Gemini 接力」面板并预填任务。`
            : `已打开「Gemini 接力」面板。`,
        },
      ],
      structuredContent: {
        draft,
        suggestedTasks: state.suggestedTasks,
        prefs: state.prefs,
        history: state.history,
        env,
        resultStatus: readHandoffResult(workspacePath),
      },
    };
  },
);

server.registerTool(
  'send_to_gemini_app',
  {
    title: '一键发送到 Gemini 客户端',
    description:
      'Write HANDOFF.md to the shared workspace, build the handoff prompt, activate /Applications/Gemini.app, and auto-paste + press Return.',
    inputSchema: {
      workspacePath: z.string().optional().describe('Local shared workspace directory path'),
      taskTitle: z.string().optional().describe('Short title for HANDOFF.md'),
      taskPrompt: z.string().min(1).describe('Task instruction to send to Gemini desktop app'),
      completedSummary: z.string().optional().describe('Summary of completed work'),
      changedFiles: z.array(z.string()).optional().describe('Modified file paths'),
      notes: z.string().optional().describe('Extra constraints or reminders'),
      writeHandoff: z.boolean().optional().describe('Whether to write HANDOFF.md (default: true)'),
      inlineContext: z.boolean().optional().describe('Inline full context into pasted prompt (recommended on Windows)'),
      autoSend: z.boolean().optional().describe('Auto-paste and press Return/Enter in Gemini app (default: true)'),
      newChat: z
        .boolean()
        .optional()
        .describe('Start a new chat before pasting (Cmd+Shift+O on macOS; auto-enabled when workspace changes)'),
      pasteDelayMs: z.number().int().min(150).max(2000).optional().describe('Delay before pressing Return'),
      dryRun: z.boolean().optional().describe('Test without touching clipboard or desktop UI'),
    },
  },
  async (args) => {
    const state = loadState(dataDir);
    const rawWorkspacePath = (args.workspacePath ?? state.prefs.workspacePath ?? '').trim();
    const workspacePath = rawWorkspacePath ? expandHome(rawWorkspacePath) : '';
    const writeHandoff = args.writeHandoff ?? state.prefs.writeHandoff;
    const inlineContext = args.inlineContext ?? state.prefs.inlineContext;
    const autoSend = args.autoSend ?? state.prefs.autoSend;
    const requestedNewChat = args.newChat ?? state.prefs.newChat;
    const lastDeliveredWorkspace = state.history.find((item) => item.delivered && item.workspacePath)?.workspacePath;
    const effectiveNewChat = shouldStartNewChatForWorkspace(
      requestedNewChat,
      workspacePath,
      lastDeliveredWorkspace,
    );
    const pasteDelayMs = args.pasteDelayMs ?? state.prefs.pasteDelayMs;

    let handoffPath: string | undefined;
    if (writeHandoff && workspacePath) {
      handoffPath = writeHandoffFile({
        workspacePath,
        taskTitle: args.taskTitle,
        taskPrompt: args.taskPrompt,
        completedSummary: args.completedSummary,
        changedFiles: args.changedFiles,
        notes: args.notes,
      });
    }

    const promptSent = buildGeminiPrompt(
      {
        workspacePath,
        taskTitle: args.taskTitle,
        taskPrompt: args.taskPrompt,
        completedSummary: args.completedSummary,
        changedFiles: args.changedFiles,
        notes: args.notes,
      },
      handoffPath,
      inlineContext,
    );

    const delivery = deliverToGeminiApp({
      prompt: promptSent,
      workspacePath: workspacePath || undefined,
      autoSend,
      newChat: effectiveNewChat,
      pasteDelayMs,
      dryRun: args.dryRun,
    });

    const nextState = appendHistory(dataDir, {
      id: `${Date.now()}`,
      createdAt: new Date().toISOString(),
      workspacePath,
      taskTitle: args.taskTitle?.trim() || args.taskPrompt.trim().slice(0, 36),
      taskPrompt: args.taskPrompt.trim(),
      handoffPath,
      deliveryMode: delivery.deliveryMode,
      delivered: delivery.delivered,
      needsAccessibilityPermission: delivery.needsAccessibilityPermission,
    });

    return {
      content: [
        {
          type: 'text',
          text: [
            delivery.message,
            handoffPath ? `交接文件：${handoffPath}` : null,
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ],
      structuredContent: {
        delivery,
        handoffPath: handoffPath ?? null,
        promptSent,
        prefs: nextState.prefs,
        history: nextState.history,
        env: checkEnvironment(),
      },
    };
  },
);

server.registerTool(
  'get_handoff_state',
  {
    title: 'Get handoff state',
    description: 'Read persisted preferences, recent handoff history, and macOS Gemini app status.',
    inputSchema: {},
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async () => {
    const state = loadState(dataDir);
    const env = checkEnvironment();
    const workspacePath = state.prefs.workspacePath || process.cwd();
    return {
      content: [{ type: 'text', text: 'ok' }],
      structuredContent: {
        prefs: state.prefs,
        suggestedTasks: state.suggestedTasks,
        history: state.history,
        env,
        resultStatus: readHandoffResult(workspacePath),
      },
    };
  },
);

server.registerTool(
  'save_handoff_prefs',
  {
    title: 'Save handoff preferences',
    description: 'Persist user preferences eagerly to plugin data.',
    inputSchema: {
      workspacePath: z.string().optional(),
      writeHandoff: z.boolean().optional(),
      inlineContext: z.boolean().optional(),
      autoSend: z.boolean().optional(),
      newChat: z.boolean().optional(),
      pasteDelayMs: z.number().int().min(150).max(2000).optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const next = updatePrefs(dataDir, args);
    return {
      content: [{ type: 'text', text: 'saved' }],
      structuredContent: {
        prefs: next.prefs,
      },
    };
  },
);

server.registerTool(
  'check_handoff_result',
  {
    title: '检查 Gemini 客户端完工回传',
    description:
      'Check whether Gemini desktop app has written HANDOFF_RESULT.md (STATUS: DONE) and inspect modified files in the shared workspace.',
    inputSchema: {
      workspacePath: z.string().optional().describe('Local shared workspace directory path'),
    },
  },
  async (args) => {
    const state = loadState(dataDir);
    const workspacePath = (args.workspacePath ?? state.prefs.workspacePath ?? process.cwd()).trim();
    const resultStatus = readHandoffResult(workspacePath);
    const text =
      resultStatus.status === 'done'
        ? `✓ Gemini 客户端已完成任务。\n摘要：${resultStatus.summary}\n修改文件：${resultStatus.changedFiles.join(', ') || '（未列出）'}`
        : resultStatus.gitChangedFiles.length > 0
        ? `尚未检测到 HANDOFF_RESULT.md，但工作区已有 ${resultStatus.gitChangedFiles.length} 个变更文件：${resultStatus.gitChangedFiles.join(', ')}`
        : '尚未检测到 Gemini 客户端的完工回传文件（HANDOFF_RESULT.md）。';
    return {
      content: [{ type: 'text', text }],
      structuredContent: {
        resultStatus,
      },
    };
  },
);

server.registerTool(
  'ack_handoff_result',
  {
    title: 'Acknowledge Gemini handoff result',
    description: 'Clear HANDOFF_RESULT.md after Antigravity or the user has reviewed it.',
    inputSchema: {
      workspacePath: z.string().optional(),
    },
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async (args) => {
    const state = loadState(dataDir);
    const workspacePath = (args.workspacePath ?? state.prefs.workspacePath ?? '').trim();
    const cleared = acknowledgeHandoffResult(workspacePath);
    return {
      content: [{ type: 'text', text: cleared ? 'cleared' : 'noop' }],
      structuredContent: {
        cleared,
        resultStatus: readHandoffResult(workspacePath),
      },
    };
  },
);

server.registerTool(
  'open_accessibility_settings',
  {
    title: 'Open macOS Accessibility Settings',
    description: 'Open macOS System Settings directly to Privacy & Security -> Accessibility.',
    inputSchema: {},
    _meta: {
      ui: {
        visibility: ['app'],
      },
    },
  },
  async () => {
    const result = openAccessibilitySettings();
    return {
      content: [{ type: 'text', text: result.message }],
      structuredContent: {
        opened: result.opened,
        message: result.message,
        env: checkEnvironment(),
      },
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[gemini-handoff] fatal:', err);
  process.exit(1);
});
