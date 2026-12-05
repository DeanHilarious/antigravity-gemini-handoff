import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface EnvironmentStatus {
  platform: NodeJS.Platform;
  geminiAppInstalled: boolean;
  geminiAppPath: string | null;
  accessibilityGranted: boolean | null;
}

export interface DeliveryOptions {
  prompt: string;
  autoSend: boolean;
  newChat: boolean;
  pasteDelayMs: number;
  dryRun?: boolean;
}

export interface DeliveryResult {
  delivered: boolean;
  deliveryMode: 'auto_send' | 'clipboard_only' | 'dry_run';
  clipboardCopied: boolean;
  appActivated: boolean;
  needsAccessibilityPermission: boolean;
  message: string;
  errorDetail?: string;
}

export function findGeminiAppPath(): string | null {
  const candidates = [
    '/Applications/Gemini.app',
    path.join(os.homedir(), 'Applications', 'Gemini.app'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function checkAccessibilityGranted(): boolean | null {
  if (process.platform !== 'darwin') return null;
  try {
    const out = execFileSync(
      'osascript',
      ['-e', 'tell application "System Events" to get UI elements enabled'],
      { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
    return out === 'true';
  } catch {
    return false;
  }
}

export function checkEnvironment(): EnvironmentStatus {
  const geminiAppPath = findGeminiAppPath();
  return {
    platform: process.platform,
    geminiAppInstalled: geminiAppPath !== null,
    geminiAppPath,
    accessibilityGranted: checkAccessibilityGranted(),
  };
}

export function openAccessibilitySettings(): { opened: boolean; message: string } {
  if (process.platform !== 'darwin') {
    return {
      opened: false,
      message: '当前系统不是 macOS，无需开启 macOS 辅助功能权限。',
    };
  }
  const url = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';
  const res = spawnSync('open', [url], { encoding: 'utf8', timeout: 5000 });
  if (res.status === 0) {
    return {
      opened: true,
      message: '已打开「系统设置 → 隐私与安全性 → 辅助功能」，勾选 Antigravity 后回到本面板即可生效。',
    };
  }
  return {
    opened: false,
    message: '无法自动打开系统设置，请手动前往「系统设置 → 隐私与安全性 → 辅助功能」勾选 Antigravity。',
  };
}

export function copyToClipboard(text: string): void {
  const res = spawnSync('pbcopy', [], {
    input: text,
    encoding: 'utf8',
    timeout: 3000,
  });
  if (res.status !== 0) {
    throw new Error(res.stderr || 'pbcopy failed');
  }
}

function isAccessibilityError(stderr: string): boolean {
  const lower = stderr.toLowerCase();
  return (
    lower.includes('not allowed to send keystrokes') ||
    lower.includes('not allowed assistive access') ||
    lower.includes('1002') ||
    lower.includes('-1719') ||
    lower.includes('-25211')
  );
}

export function deliverToGeminiApp(options: DeliveryOptions): DeliveryResult {
  if (options.dryRun) {
    return {
      delivered: true,
      deliveryMode: 'dry_run',
      clipboardCopied: false,
      appActivated: false,
      needsAccessibilityPermission: false,
      message: 'Dry-run 模式：已生成接力内容，未操作剪贴板或桌面窗口。',
    };
  }

  if (process.platform !== 'darwin') {
    return {
      delivered: false,
      deliveryMode: 'clipboard_only',
      clipboardCopied: false,
      appActivated: false,
      needsAccessibilityPermission: false,
      message: '当前插件的桌面自动投递仅支持 macOS（/Applications/Gemini.app）。',
    };
  }

  const appPath = findGeminiAppPath();
  if (!appPath) {
    return {
      delivered: false,
      deliveryMode: 'clipboard_only',
      clipboardCopied: false,
      appActivated: false,
      needsAccessibilityPermission: false,
      message: '未在本机找到 /Applications/Gemini.app，请先安装 Gemini macOS 客户端。',
    };
  }

  // 1. Copy UTF-8 prompt cleanly via pbcopy
  copyToClipboard(options.prompt);

  // 2. Activate Gemini desktop app
  const openRes = spawnSync('open', ['-a', appPath], {
    encoding: 'utf8',
    timeout: 5000,
  });
  if (openRes.status !== 0) {
    return {
      delivered: false,
      deliveryMode: 'clipboard_only',
      clipboardCopied: true,
      appActivated: false,
      needsAccessibilityPermission: false,
      message: '口令已复制到剪贴板，但唤起 Gemini 客户端失败，请手动打开并粘贴。',
      errorDetail: openRes.stderr?.trim(),
    };
  }

  if (!options.autoSend) {
    return {
      delivered: true,
      deliveryMode: 'clipboard_only',
      clipboardCopied: true,
      appActivated: true,
      needsAccessibilityPermission: false,
      message: '已写入剪贴板并拉起 Gemini 客户端，按 ⌘V + 回车即可发送。',
    };
  }

  // 3. Full-auto paste + Return via AppleScript System Events
  const pasteDelaySec = Math.max(0.15, Math.min(2.0, (options.pasteDelayMs || 300) / 1000));
  const scriptLines = [
    'tell application "Gemini" to activate',
    'tell application "System Events"',
    '  set waited to 0',
    '  repeat until (name of first application process whose frontmost is true) is "Gemini" or waited > 25',
    '    delay 0.1',
    '    set waited to waited + 1',
    '  end repeat',
    '  delay 0.3',
    ...(options.newChat ? ['  keystroke "n" using {command down}', '  delay 0.4'] : []),
    '  try',
    '    tell process "Gemini"',
    '      set focused of first text area of front window to true',
    '    end tell',
    '  end try',
    '  delay 0.1',
    '  keystroke "v" using {command down}',
    `  delay ${pasteDelaySec.toFixed(2)}`,
    '  key code 36',
    'end tell',
  ];

  const osaRes = spawnSync('osascript', ['-e', scriptLines.join('\n')], {
    encoding: 'utf8',
    timeout: 12000,
  });

  if (osaRes.status === 0) {
    return {
      delivered: true,
      deliveryMode: 'auto_send',
      clipboardCopied: true,
      appActivated: true,
      needsAccessibilityPermission: false,
      message: '已全自动粘贴并发送到 Gemini 客户端！',
    };
  }

  const stderr = (osaRes.stderr || '').trim();
  const needsPerm = isAccessibilityError(stderr);
  return {
    delivered: false,
    deliveryMode: 'auto_send',
    clipboardCopied: true,
    appActivated: true,
    needsAccessibilityPermission: needsPerm,
    message: needsPerm
      ? '口令已复制并已拉起 Gemini 客户端，但 macOS 尚未授权键盘自动化：请到「系统设置 → 隐私与安全性 → 辅助功能」勾选 Antigravity（当前直接按 ⌘V + 回车即可发送）。'
      : '口令已复制并已拉起 Gemini 客户端，但自动按键发送失败，请直接按 ⌘V + 回车发送。',
    errorDetail: stderr,
  };
}
