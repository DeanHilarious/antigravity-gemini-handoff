import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

interface HandoffPrefs {
  workspacePath: string;
  writeHandoff: boolean;
  inlineContext: boolean;
  autoSend: boolean;
  newChat: boolean;
  pasteDelayMs: number;
}

interface SuggestedTask {
  id: string;
  title: string;
  tag?: string;
  taskPrompt: string;
}

interface HandoffHistoryItem {
  id: string;
  createdAt: string;
  workspacePath: string;
  taskTitle: string;
  taskPrompt: string;
  handoffPath?: string;
  deliveryMode: string;
  delivered: boolean;
}

interface EnvironmentStatus {
  platform: string;
  geminiAppInstalled: boolean;
  geminiAppPath: string | null;
  accessibilityGranted: boolean | null;
}

interface HandoffResultStatus {
  status: 'idle' | 'done' | 'changes_detected';
  resultPath: string | null;
  updatedAt: string | null;
  summary: string;
  changedFiles: string[];
  gitChangedFiles: string[];
}

interface PanelPayload {
  draft?: {
    workspacePath?: string;
    taskTitle?: string;
    taskPrompt?: string;
    completedSummary?: string;
    changedFiles?: string[];
    notes?: string;
  };
  suggestedTasks?: SuggestedTask[];
  prefs?: HandoffPrefs;
  history?: HandoffHistoryItem[];
  env?: EnvironmentStatus;
  resultStatus?: HandoffResultStatus;
  delivery?: {
    delivered: boolean;
    message: string;
    needsAccessibilityPermission?: boolean;
  };
  handoffPath?: string | null;
}

const DEFAULT_SUGGESTIONS: SuggestedTask[] = [
  {
    id: 'preset-docs',
    tag: '文档',
    title: '整理并补齐 README 文档',
    taskPrompt: '请结合当前项目代码，整理并更新 README.md，补齐安装步骤、核心用法和常见问题。',
  },
  {
    id: 'preset-tests',
    tag: '测试',
    title: '补充边界单元测试',
    taskPrompt: '请检查当前项目的核心模块，补充遗漏的边界条件单元测试并确保测试通过。',
  },
  {
    id: 'preset-polish',
    tag: '优化',
    title: '检查代码注释与报错日志',
    taskPrompt: '请排查当前目录的潜在报错或边界隐患，并优化关键函数注释与错误提示文案。',
  },
];

const el = {
  geminiBadge: document.getElementById('badge-gemini') as HTMLSpanElement,
  accessBadge: document.getElementById('badge-access') as HTMLButtonElement,
  suggestTitle: document.getElementById('suggest-title') as HTMLSpanElement,
  suggestList: document.getElementById('suggest-list') as HTMLDivElement,
  workspace: document.getElementById('workspace-input') as HTMLInputElement,
  taskTitle: document.getElementById('title-input') as HTMLInputElement,
  taskPrompt: document.getElementById('prompt-input') as HTMLTextAreaElement,
  completed: document.getElementById('completed-input') as HTMLTextAreaElement,
  changedFiles: document.getElementById('files-input') as HTMLInputElement,
  notes: document.getElementById('notes-input') as HTMLInputElement,
  writeHandoff: document.getElementById('opt-handoff') as HTMLInputElement,
  inlineContext: document.getElementById('opt-inline') as HTMLInputElement,
  autoSend: document.getElementById('opt-autosend') as HTMLInputElement,
  newChat: document.getElementById('opt-newchat') as HTMLInputElement,
  newChatLabel: document.getElementById('label-newchat') as HTMLSpanElement,
  sendBtn: document.getElementById('btn-send') as HTMLButtonElement,
  clipBtn: document.getElementById('btn-clip') as HTMLButtonElement,
  banner: document.getElementById('status-banner') as HTMLDivElement,
  resultCard: document.getElementById('result-card') as HTMLDivElement,
  resultTitle: document.getElementById('result-title') as HTMLSpanElement,
  resultSummary: document.getElementById('result-summary') as HTMLDivElement,
  resultFiles: document.getElementById('result-files') as HTMLDivElement,
  refreshResultBtn: document.getElementById('btn-refresh-result') as HTMLButtonElement,
  ackResultBtn: document.getElementById('btn-ack-result') as HTMLButtonElement,
  historyList: document.getElementById('history-list') as HTMLDivElement,
};

let isSending = false;
let accessibilityGranted: boolean | null = null;

async function openAccessibilityPane() {
  try {
    const res = await app.callServerTool({
      name: 'open_accessibility_settings',
      arguments: {},
    });
    const sc = res.structuredContent as { opened?: boolean; message?: string; env?: EnvironmentStatus } | undefined;
    if (sc?.env) renderEnv(sc.env);
    showBanner(sc?.opened ? 'warn' : 'danger', sc?.message || '请前往系统设置 → 辅助功能勾选 Antigravity');
  } catch (err) {
    showBanner('danger', '打开系统设置失败', err instanceof Error ? err.message : String(err));
  }
}

function showBanner(
  kind: 'ok' | 'warn' | 'danger',
  title: string,
  detail?: string,
  showAccessibilityButton = false,
) {
  el.banner.className = `status-banner show ${kind}`;
  el.banner.innerHTML = '';
  const strong = document.createElement('strong');
  strong.textContent = title;
  el.banner.appendChild(strong);
  if (detail) {
    const span = document.createElement('span');
    span.className = 'mono';
    span.textContent = detail;
    el.banner.appendChild(span);
  }
  if (showAccessibilityButton) {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'banner-action';
    action.textContent = '打开辅助功能设置 ↗';
    action.addEventListener('click', () => {
      void openAccessibilityPane();
    });
    el.banner.appendChild(action);
  }
}

function renderEnv(env?: EnvironmentStatus) {
  if (!env) return;
  accessibilityGranted = env.accessibilityGranted;
  const isWin = env.platform === 'win32';

  el.newChatLabel.textContent = isWin ? '新建对话 (Ctrl+N)' : '新建对话 (⇧⌘O)';

  if (env.geminiAppInstalled) {
    el.geminiBadge.className = 'badge ok';
    el.geminiBadge.textContent = '✓ 客户端';
  } else {
    el.geminiBadge.className = isWin ? 'badge warn' : 'badge danger';
    el.geminiBadge.textContent = '未检测到客户端';
  }

  if (isWin) {
    el.accessBadge.className = 'badge badge-btn ok';
    el.accessBadge.textContent = '✓ 免授权';
    el.accessBadge.title = 'Windows 同权限免授权';
  } else if (env.accessibilityGranted === true) {
    el.accessBadge.className = 'badge badge-btn ok';
    el.accessBadge.textContent = '✓ 已授权';
    el.accessBadge.title = '辅助功能权限已开启';
  } else if (env.accessibilityGranted === false) {
    el.accessBadge.className = 'badge badge-btn warn';
    el.accessBadge.textContent = '⚠ 辅助功能 ↗';
    el.accessBadge.title = '点击打开系统设置 → 隐私与安全性 → 辅助功能';
  } else {
    el.accessBadge.className = 'badge badge-btn';
    el.accessBadge.textContent = '自动化';
    el.accessBadge.title = '';
  }
}

function renderSuggestions(tasks?: SuggestedTask[]) {
  const list = tasks && tasks.length > 0 ? tasks : DEFAULT_SUGGESTIONS;
  el.suggestTitle.textContent = tasks && tasks.length > 0 ? '推荐交接（基于当前任务）' : '快捷交接';
  el.suggestList.innerHTML = '';

  for (const item of list) {
    const card = document.createElement('div');
    card.className = 'suggest-card';

    const main = document.createElement('div');
    main.className = 'suggest-main';

    const tag = document.createElement('span');
    tag.className = 'suggest-tag';
    tag.textContent = item.tag || '推荐';

    const name = document.createElement('span');
    name.className = 'suggest-name';
    name.textContent = item.title;
    name.title = item.taskPrompt;

    main.appendChild(tag);
    main.appendChild(name);

    const actions = document.createElement('div');
    actions.className = 'suggest-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn-mini btn-mini-edit';
    editBtn.textContent = '填入';
    editBtn.addEventListener('click', () => {
      el.taskTitle.value = item.title;
      el.taskPrompt.value = item.taskPrompt;
      el.taskPrompt.focus();
    });

    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'btn-mini btn-mini-send';
    sendBtn.textContent = '一键发送 ↗';
    sendBtn.addEventListener('click', () => {
      el.taskTitle.value = item.title;
      el.taskPrompt.value = item.taskPrompt;
      void triggerSend(undefined, true);
    });

    actions.appendChild(editBtn);
    actions.appendChild(sendBtn);

    card.appendChild(main);
    card.appendChild(actions);
    el.suggestList.appendChild(card);
  }
}

function renderHistory(history: HandoffHistoryItem[] = []) {
  el.historyList.innerHTML = '';
  if (!history.length) {
    const empty = document.createElement('div');
    empty.className = 'history-item-meta';
    empty.textContent = '暂无记录';
    el.historyList.appendChild(empty);
    return;
  }

  for (const item of history.slice(0, 5)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'history-item';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'history-item-title';
    titleSpan.textContent = item.taskTitle || item.taskPrompt;

    const metaSpan = document.createElement('span');
    metaSpan.className = 'history-item-meta';
    const time = new Date(item.createdAt).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    metaSpan.textContent = `${item.delivered ? '已发' : '待贴'} · ${time}`;

    btn.appendChild(titleSpan);
    btn.appendChild(metaSpan);
    btn.addEventListener('click', () => {
      if (item.workspacePath) el.workspace.value = item.workspacePath;
      el.taskTitle.value = item.taskTitle || '';
      el.taskPrompt.value = item.taskPrompt || '';
      el.taskPrompt.focus();
    });

    el.historyList.appendChild(btn);
  }
}

function renderResultStatus(res?: HandoffResultStatus) {
  if (!res || res.status !== 'done') {
    el.resultCard.hidden = true;
    return;
  }
  const files = res.changedFiles.length ? res.changedFiles : res.gitChangedFiles;
  el.resultTitle.textContent = files.length
    ? `✓ Gemini 已完工 · 改动了 ${files.length} 个文件`
    : '✓ Gemini 已完工';
  el.resultSummary.textContent = res.summary || '已完成交接任务，可直接切回 Antigravity 继续。';
  el.resultFiles.innerHTML = '';
  for (const file of files.slice(0, 6)) {
    const pill = document.createElement('span');
    pill.className = 'result-file-pill';
    pill.textContent = file;
    el.resultFiles.appendChild(pill);
  }
  el.resultCard.hidden = false;
}

function applyPayload(data?: PanelPayload) {
  if (!data) return;
  if (data.env) renderEnv(data.env);
  if (data.resultStatus !== undefined) renderResultStatus(data.resultStatus);
  if (data.prefs) {
    if (!el.workspace.value && data.prefs.workspacePath) {
      el.workspace.value = data.prefs.workspacePath;
    }
    el.writeHandoff.checked = data.prefs.writeHandoff;
    el.inlineContext.checked = Boolean(data.prefs.inlineContext);
    el.autoSend.checked = data.prefs.autoSend;
    el.newChat.checked = data.prefs.newChat;
  }
  if (data.draft) {
    if (data.draft.workspacePath) el.workspace.value = data.draft.workspacePath;
    if (data.draft.taskTitle) el.taskTitle.value = data.draft.taskTitle;
    if (data.draft.taskPrompt) el.taskPrompt.value = data.draft.taskPrompt;
    if (data.draft.completedSummary) el.completed.value = data.draft.completedSummary;
    if (data.draft.changedFiles?.length) {
      el.changedFiles.value = data.draft.changedFiles.join(', ');
    }
    if (data.draft.notes) el.notes.value = data.draft.notes;
  }
  if (data.suggestedTasks !== undefined) {
    renderSuggestions(data.suggestedTasks);
  }
  if (data.history) {
    renderHistory(data.history);
  }
  if (data.delivery) {
    showBanner(
      data.delivery.delivered
        ? 'ok'
        : data.delivery.needsAccessibilityPermission
        ? 'warn'
        : 'danger',
      data.delivery.message,
      data.handoffPath ? `HANDOFF: ${data.handoffPath}` : undefined,
      Boolean(data.delivery.needsAccessibilityPermission),
    );
  }
}

const app = new App({ name: 'gemini-handoff', version: '0.3.0' }, {});

app.ontoolinput = ({ arguments: args }) => {
  if (args && typeof args === 'object') {
    const input = args as PanelPayload['draft'] & { suggestedTasks?: SuggestedTask[] };
    applyPayload({ draft: input, suggestedTasks: input.suggestedTasks });
  }
};

app.ontoolresult = (result) => {
  applyPayload(result.structuredContent as PanelPayload | undefined);
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function persistPrefs() {
  try {
    await app.callServerTool({
      name: 'save_handoff_prefs',
      arguments: {
        workspacePath: el.workspace.value.trim(),
        writeHandoff: el.writeHandoff.checked,
        inlineContext: el.inlineContext.checked,
        autoSend: el.autoSend.checked,
        newChat: el.newChat.checked,
      },
    });
  } catch {
    // Non-fatal
  }
}

async function triggerSend(forceAutoSend?: boolean, forceNewChat?: boolean) {
  if (isSending) return;
  const taskPrompt = el.taskPrompt.value.trim();
  if (!taskPrompt) {
    showBanner('warn', '请点击上方推荐卡片或输入任务内容');
    el.taskPrompt.focus();
    return;
  }

  isSending = true;
  el.sendBtn.disabled = true;
  el.clipBtn.disabled = true;
  el.sendBtn.textContent = '发送中…';

  try {
    const changedFiles = el.changedFiles.value
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await app.callServerTool({
      name: 'send_to_gemini_app',
      arguments: {
        workspacePath: el.workspace.value.trim() || undefined,
        taskTitle: el.taskTitle.value.trim() || undefined,
        taskPrompt,
        completedSummary: el.completed.value.trim() || undefined,
        changedFiles: changedFiles.length ? changedFiles : undefined,
        notes: el.notes.value.trim() || undefined,
        writeHandoff: el.writeHandoff.checked,
        inlineContext: el.inlineContext.checked,
        autoSend: forceAutoSend ?? el.autoSend.checked,
        newChat: forceNewChat ?? el.newChat.checked,
      },
    });

    applyPayload(res.structuredContent as PanelPayload | undefined);
  } catch (err) {
    showBanner('danger', '发送失败', err instanceof Error ? err.message : String(err));
  } finally {
    isSending = false;
    el.sendBtn.disabled = false;
    el.clipBtn.disabled = false;
    el.sendBtn.textContent = '✦ 发送到 Gemini';
  }
}

el.sendBtn.addEventListener('click', () => triggerSend());
el.clipBtn.addEventListener('click', () => triggerSend(false));
el.refreshResultBtn.addEventListener('click', () => {
  void app
    .callServerTool({
      name: 'check_handoff_result',
      arguments: { workspacePath: el.workspace.value.trim() || undefined },
    })
    .then((res) => applyPayload(res.structuredContent as PanelPayload | undefined))
    .catch(() => {});
});
el.ackResultBtn.addEventListener('click', () => {
  void app
    .callServerTool({
      name: 'ack_handoff_result',
      arguments: { workspacePath: el.workspace.value.trim() || undefined },
    })
    .then((res) => applyPayload(res.structuredContent as PanelPayload | undefined))
    .catch(() => {});
});
el.accessBadge.addEventListener('click', () => {
  if (accessibilityGranted !== true) {
    void openAccessibilityPane();
  }
});
el.writeHandoff.addEventListener('change', persistPrefs);
el.inlineContext.addEventListener('change', persistPrefs);
el.autoSend.addEventListener('change', persistPrefs);
el.newChat.addEventListener('change', persistPrefs);
el.workspace.addEventListener('blur', persistPrefs);

el.taskPrompt.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    void triggerSend();
  }
});

window.addEventListener('focus', () => {
  void app
    .callServerTool({ name: 'get_handoff_state', arguments: {} })
    .then((res) => {
      const sc = res.structuredContent as PanelPayload | undefined;
      if (sc?.env) renderEnv(sc.env);
      if (sc?.resultStatus !== undefined) renderResultStatus(sc.resultStatus);
    })
    .catch(() => {});
});

renderSuggestions();

async function boot() {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);

  try {
    const res = await app.callServerTool({
      name: 'get_handoff_state',
      arguments: {},
    });
    applyPayload(res.structuredContent as PanelPayload | undefined);
  } catch {
    // Panel remains usable
  }
}

boot().catch((err) => {
  showBanner('danger', '连接宿主失败', String(err));
});
