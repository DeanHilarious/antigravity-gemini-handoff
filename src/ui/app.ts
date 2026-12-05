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

interface PanelPayload {
  draft?: {
    workspacePath?: string;
    taskTitle?: string;
    taskPrompt?: string;
    completedSummary?: string;
    changedFiles?: string[];
    notes?: string;
  };
  prefs?: HandoffPrefs;
  history?: HandoffHistoryItem[];
  env?: EnvironmentStatus;
  delivery?: {
    delivered: boolean;
    message: string;
    needsAccessibilityPermission?: boolean;
  };
  handoffPath?: string | null;
}

const el = {
  geminiBadge: document.getElementById('badge-gemini') as HTMLSpanElement,
  accessBadge: document.getElementById('badge-access') as HTMLButtonElement,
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
  shortcutHint: document.getElementById('shortcut-hint') as HTMLSpanElement,
  sendBtn: document.getElementById('btn-send') as HTMLButtonElement,
  clipBtn: document.getElementById('btn-clip') as HTMLButtonElement,
  banner: document.getElementById('status-banner') as HTMLDivElement,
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
    showBanner(
      sc?.opened ? 'warn' : 'danger',
      sc?.message || '请前往「系统设置 → 隐私与安全性 → 辅助功能」勾选 Antigravity',
    );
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
    action.textContent = '打开系统设置 → 辅助功能 ↗';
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

  el.newChatLabel.textContent = isWin ? '先新建对话 (Ctrl+N)' : '先新建对话 (⌘N)';
  el.shortcutHint.textContent = isWin ? 'Ctrl + Enter 快速发送' : '⌘ + Enter 快速发送';

  if (env.geminiAppInstalled) {
    el.geminiBadge.className = 'badge ok';
    el.geminiBadge.textContent = '✓ Gemini 客户端已就绪';
  } else {
    el.geminiBadge.className = isWin ? 'badge warn' : 'badge danger';
    el.geminiBadge.textContent = isWin ? '⚠ 未检测到 Gemini 客户端' : '✕ 未找到 Gemini.app';
  }

  if (isWin) {
    el.accessBadge.className = 'badge badge-btn ok';
    el.accessBadge.textContent = '✓ Windows 免授权自动发送';
    el.accessBadge.title = 'Windows 同权限进程无需额外辅助功能授权';
  } else if (env.accessibilityGranted === true) {
    el.accessBadge.className = 'badge badge-btn ok';
    el.accessBadge.textContent = '✓ 全自动按键已授权';
    el.accessBadge.title = '已开启辅助功能权限';
  } else if (env.accessibilityGranted === false) {
    el.accessBadge.className = 'badge badge-btn warn';
    el.accessBadge.textContent = '⚠ 需开启辅助功能权限 ↗';
    el.accessBadge.title = '点击直接打开系统设置 → 隐私与安全性 → 辅助功能';
  } else {
    el.accessBadge.className = 'badge badge-btn';
    el.accessBadge.textContent = '桌面自动化';
    el.accessBadge.title = '';
  }
}

function renderHistory(history: HandoffHistoryItem[] = []) {
  el.historyList.innerHTML = '';
  if (!history.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-history';
    empty.textContent = '暂无接力记录，发送第一条任务后会保存在这里';
    el.historyList.appendChild(empty);
    return;
  }

  for (const item of history.slice(0, 6)) {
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

function applyPayload(data?: PanelPayload) {
  if (!data) return;
  if (data.env) renderEnv(data.env);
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

const app = new App({ name: 'gemini-handoff', version: '0.1.0' }, {});

app.ontoolinput = ({ arguments: args }) => {
  if (args && typeof args === 'object') {
    const draft = args as PanelPayload['draft'];
    applyPayload({ draft });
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
    // Non-fatal; state will also persist on send.
  }
}

async function triggerSend(forceAutoSend?: boolean) {
  if (isSending) return;
  const taskPrompt = el.taskPrompt.value.trim();
  if (!taskPrompt) {
    showBanner('warn', '请先填写要交给 Gemini 客户端的任务内容');
    el.taskPrompt.focus();
    return;
  }

  isSending = true;
  el.sendBtn.disabled = true;
  el.clipBtn.disabled = true;
  const originalLabel = el.sendBtn.textContent;
  el.sendBtn.textContent = '正在写入并发送到 Gemini 客户端…';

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
        newChat: el.newChat.checked,
      },
    });

    applyPayload(res.structuredContent as PanelPayload | undefined);
  } catch (err) {
    showBanner(
      'danger',
      '发送失败，请检查工作目录路径或插件服务状态',
      err instanceof Error ? err.message : String(err),
    );
  } finally {
    isSending = false;
    el.sendBtn.disabled = false;
    el.clipBtn.disabled = false;
    el.sendBtn.textContent = originalLabel || '✦ 一键发送到 Gemini 客户端';
  }
}

el.sendBtn.addEventListener('click', () => triggerSend());
el.clipBtn.addEventListener('click', () => triggerSend(false));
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

window.addEventListener('focus', () => {
  void app
    .callServerTool({ name: 'get_handoff_state', arguments: {} })
    .then((res) => {
      const sc = res.structuredContent as PanelPayload | undefined;
      if (sc?.env) renderEnv(sc.env);
    })
    .catch(() => {});
});

el.taskPrompt.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    e.preventDefault();
    triggerSend();
  }
});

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
    // Panel still usable even if initial state fetch fails.
  }
}

boot().catch((err) => {
  showBanner('danger', '连接 Antigravity 插件宿主失败', String(err));
});
