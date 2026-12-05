import fs from 'node:fs';
import path from 'node:path';

export interface HandoffPrefs {
  workspacePath: string;
  writeHandoff: boolean;
  inlineContext: boolean;
  autoSend: boolean;
  newChat: boolean;
  pasteDelayMs: number;
}

export interface HandoffHistoryItem {
  id: string;
  createdAt: string;
  workspacePath: string;
  taskTitle: string;
  taskPrompt: string;
  handoffPath?: string;
  deliveryMode: 'auto_send' | 'clipboard_only' | 'dry_run';
  delivered: boolean;
  needsAccessibilityPermission?: boolean;
}

export interface SuggestedTask {
  id: string;
  title: string;
  tag?: string;
  taskPrompt: string;
}

export interface PluginState {
  prefs: HandoffPrefs;
  suggestedTasks: SuggestedTask[];
  history: HandoffHistoryItem[];
}

const DEFAULT_STATE: PluginState = {
  prefs: {
    workspacePath: '',
    writeHandoff: true,
    inlineContext: process.platform === 'win32',
    autoSend: true,
    newChat: false,
    pasteDelayMs: 300,
  },
  suggestedTasks: [],
  history: [],
};

export function getStatePath(dataDir: string): string {
  return path.join(dataDir, 'state.json');
}

export function loadState(dataDir: string): PluginState {
  try {
    const file = getStatePath(dataDir);
    if (!fs.existsSync(file)) {
      return structuredClone(DEFAULT_STATE);
    }
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<PluginState>;
    return {
      prefs: {
        ...DEFAULT_STATE.prefs,
        ...(raw.prefs ?? {}),
      },
      suggestedTasks: Array.isArray(raw.suggestedTasks) ? raw.suggestedTasks.slice(0, 6) : [],
      history: Array.isArray(raw.history) ? raw.history.slice(0, 20) : [],
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

export function saveState(dataDir: string, state: PluginState): void {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = getStatePath(dataDir);
  fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf8');
}

export function updatePrefs(dataDir: string, patch: Partial<HandoffPrefs>): PluginState {
  const state = loadState(dataDir);
  state.prefs = {
    ...state.prefs,
    ...patch,
  };
  saveState(dataDir, state);
  return state;
}

export function saveSuggestedTasks(
  dataDir: string,
  tasks: SuggestedTask[],
  workspacePath?: string,
): PluginState {
  const state = loadState(dataDir);
  state.suggestedTasks = tasks.slice(0, 6);
  if (workspacePath?.trim()) {
    state.prefs.workspacePath = workspacePath.trim();
  }
  saveState(dataDir, state);
  return state;
}

export function appendHistory(dataDir: string, item: HandoffHistoryItem): PluginState {
  const state = loadState(dataDir);
  state.history = [item, ...state.history].slice(0, 20);
  if (item.workspacePath) {
    state.prefs.workspacePath = item.workspacePath;
  }
  saveState(dataDir, state);
  return state;
}
