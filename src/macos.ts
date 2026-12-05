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
  workspacePath?: string;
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
  workspaceAttached?: boolean;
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

function resolveWorkspaceDir(workspacePath?: string): string | null {
  const trimmed = workspacePath?.trim();
  if (!trimmed) return null;
  const expanded =
    trimmed === '~'
      ? os.homedir()
      : trimmed.startsWith('~/')
      ? path.join(os.homedir(), trimmed.slice(2))
      : path.resolve(trimmed);
  try {
    if (fs.existsSync(expanded) && fs.statSync(expanded).isDirectory()) {
      return expanded;
    }
  } catch {
    return null;
  }
  return null;
}

function escapeAppleScriptString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function runOsascript(lines: string[], timeout = 12000) {
  return spawnSync('osascript', ['-e', lines.join('\n')], {
    encoding: 'utf8',
    timeout,
  });
}

function buildWaitForGeminiFrontmostLines(): string[] {
  return [
    'tell application "Gemini" to activate',
    'tell application "System Events"',
    '  set waited to 0',
    '  repeat until (name of first application process whose frontmost is true) is "Gemini" or waited > 25',
    '    delay 0.1',
    '    set waited to waited + 1',
    '  end repeat',
    '  delay 0.25',
  ];
}

function buildStartNewChatLines(): string[] {
  return [
    '  tell process "Gemini"',
    '    try',
    '      if (count of sheets of front window) > 0 then',
    '        key code 53',
    '        delay 0.2',
    '      end if',
    '    end try',
    '    set startedNewChat to false',
    '    try',
    '      click menu item 1 of menu 1 of menu bar item 3 of menu bar 1',
    '      set startedNewChat to true',
    '    end try',
    '    if not startedNewChat then',
    '      keystroke "o" using {command down, shift down}',
    '    end if',
    '  end tell',
    '  delay 0.45',
  ];
}

function checkFolderAlreadySolelyAttached(folderName: string): boolean {
  const escapedName = escapeAppleScriptString(folderName);
  const res = runOsascript(
    [
      'tell application "System Events"',
      '  tell process "Gemini"',
      '    if (count of windows) = 0 then return "no"',
      '    try',
      '      repeat with e in (entire contents of front window)',
      '        set r to ""',
      '        try',
      '          set r to role of e',
      '        end try',
      '        if r is "AXButton" then',
      '          set h to ""',
      '          try',
      '            set h to (help of e as text)',
      '          end try',
      `          if h is "${escapedName}" then return "yes"`,
      '        end if',
      '      end repeat',
      '    end try',
      '    return "no"',
      '  end tell',
      'end tell',
    ],
    4000,
  );
  return res.status === 0 && (res.stdout || '').trim() === 'yes';
}

function attachWorkspaceFolderInGemini(appPath: string, workspaceDir: string): {
  attached: boolean;
  needsAccessibilityPermission: boolean;
  errorDetail?: string;
} {
  const openDirRes = spawnSync('open', ['-a', appPath, workspaceDir], {
    encoding: 'utf8',
    timeout: 5000,
  });
  if (openDirRes.status !== 0) {
    return {
      attached: false,
      needsAccessibilityPermission: false,
      errorDetail: openDirRes.stderr?.trim() || 'open -a Gemini <dir> failed',
    };
  }

  const folderName = escapeAppleScriptString(path.basename(workspaceDir));
  const confirmLines = [
    ...buildWaitForGeminiFrontmostLines(),
    '  tell process "Gemini"',
    '    set sheetClicked to false',
    '    set tries to 0',
    '    repeat while tries < 16',
    '      set hasSheet to false',
    '      try',
    '        if (count of sheets of front window) > 0 then set hasSheet to true',
    '      end try',
    '      if hasSheet then',
    '        try',
    '          set s to sheet 1 of front window',
    '          set targetBtn to missing value',
    '          set fallbackBtn to missing value',
    '          repeat with b in buttons of s',
    '            set d to ""',
    '            set t to ""',
    '            try',
    '              set d to (description of b as text)',
    '            end try',
    '            try',
    '              set t to (title of b as text)',
    '            end try',
    '            set labelText to d & " " & t',
    '            if labelText contains "添加文件夹" or labelText contains "Add folder" or labelText contains "Connect folder" or labelText contains "连接文件夹" then',
    '              set targetBtn to b',
    '              exit repeat',
    '            end if',
    '            if fallbackBtn is missing value and not (labelText contains "取消" or labelText contains "Cancel" or labelText contains "ZIP" or labelText contains "zip") then',
    '              set fallbackBtn to b',
    '            end if',
    '          end repeat',
    '          if targetBtn is missing value then set targetBtn to fallbackBtn',
    '          if targetBtn is not missing value then',
    '            click targetBtn',
    '            set sheetClicked to true',
    '          end if',
    '        end try',
    '        exit repeat',
    '      end if',
    '      if tries >= 5 then',
    '        try',
    '          repeat with e in (entire contents of front window)',
    '            if (role of e) is "AXButton" then',
    '              set h to ""',
    '              try',
    '                set h to (help of e as text)',
    '              end try',
    `              if h is "${folderName}" then return "attached"`,
    '            end if',
    '          end repeat',
    '        end try',
    '      end if',
    '      delay 0.15',
    '      set tries to tries + 1',
    '    end repeat',
    '    if sheetClicked then',
    '      set closeWait to 0',
    '      repeat while closeWait < 12',
    '        set stillOpen to false',
    '        try',
    '          if (count of sheets of front window) > 0 then set stillOpen to true',
    '        end try',
    '        if not stillOpen then exit repeat',
    '        delay 0.1',
    '        set closeWait to closeWait + 1',
    '      end repeat',
    '      delay 0.25',
    '      return "attached"',
    '    end if',
    '    return "no_sheet"',
    '  end tell',
    'end tell',
  ];

  const osaRes = runOsascript(confirmLines, 12000);
  if (osaRes.status === 0) {
    return {
      attached: true,
      needsAccessibilityPermission: false,
    };
  }

  const stderr = (osaRes.stderr || '').trim();
  return {
    attached: false,
    needsAccessibilityPermission: isAccessibilityError(stderr),
    errorDetail: stderr,
  };
}

export function deliverToGeminiApp(options: DeliveryOptions): DeliveryResult {
  if (options.dryRun) {
    return {
      delivered: true,
      deliveryMode: 'dry_run',
      clipboardCopied: false,
      appActivated: false,
      workspaceAttached: false,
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
      workspaceAttached: false,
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
      workspaceAttached: false,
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
      workspaceAttached: false,
      needsAccessibilityPermission: false,
      message: '口令已复制到剪贴板，但唤起 Gemini 客户端失败，请手动打开并粘贴。',
      errorDetail: openRes.stderr?.trim(),
    };
  }

  const workspaceDir = resolveWorkspaceDir(options.workspacePath);
  let workspaceAttached = false;

  // 3. Optionally start a new chat (Cmd+Shift+O / File -> New Chat) BEFORE attaching workspace folder
  if (options.newChat) {
    const newChatRes = runOsascript(
      [...buildWaitForGeminiFrontmostLines(), ...buildStartNewChatLines(), 'end tell'],
      8000,
    );
    if (newChatRes.status !== 0) {
      const stderr = (newChatRes.stderr || '').trim();
      const needsPerm = isAccessibilityError(stderr);
      if (needsPerm && options.autoSend) {
        return {
          delivered: false,
          deliveryMode: 'auto_send',
          clipboardCopied: true,
          appActivated: true,
          workspaceAttached: false,
          needsAccessibilityPermission: true,
          message:
            '口令已复制并已拉起 Gemini 客户端，但 macOS 尚未授权键盘自动化：请到「系统设置 → 隐私与安全性 → 辅助功能」勾选 Antigravity（当前直接按 ⌘V + 回车即可发送）。',
          errorDetail: stderr,
        };
      }
    }
  }

  // 4. Attach target workspace folder so Gemini has access to the exact project directory
  if (workspaceDir) {
    const folderName = path.basename(workspaceDir);
    const alreadyAttached = !options.newChat && checkFolderAlreadySolelyAttached(folderName);
    if (alreadyAttached) {
      workspaceAttached = true;
    } else {
      const attachRes = attachWorkspaceFolderInGemini(appPath, workspaceDir);
      workspaceAttached = attachRes.attached;
      if (!attachRes.attached && attachRes.needsAccessibilityPermission && options.autoSend) {
        return {
          delivered: false,
          deliveryMode: 'auto_send',
          clipboardCopied: true,
          appActivated: true,
          workspaceAttached: false,
          needsAccessibilityPermission: true,
          message:
            '已向 Gemini 发送目标文件夹，但 macOS 尚未授权辅助功能自动点击「添加文件夹」：请在 Gemini 弹窗中点击「添加文件夹」并按 ⌘V + 回车发送。',
          errorDetail: attachRes.errorDetail,
        };
      }
    }
  }

  if (!options.autoSend) {
    return {
      delivered: true,
      deliveryMode: 'clipboard_only',
      clipboardCopied: true,
      appActivated: true,
      workspaceAttached,
      needsAccessibilityPermission: false,
      message: workspaceAttached
        ? '已切换并绑定目标工作目录、写入剪贴板，按 ⌘V + 回车即可发送。'
        : '已写入剪贴板并拉起 Gemini 客户端，按 ⌘V + 回车即可发送。',
    };
  }

  // 5. Full-auto paste + Return via AppleScript System Events
  const pasteDelaySec = Math.max(0.15, Math.min(2.0, (options.pasteDelayMs || 300) / 1000));
  const scriptLines = [
    ...buildWaitForGeminiFrontmostLines(),
    '  tell process "Gemini"',
    '    set focusedInput to false',
    '    try',
    '      set targetArea to missing value',
    '      set attachBtn to missing value',
    '      repeat with e in (entire contents of front window)',
    '        set r to ""',
    '        try',
    '          set r to role of e',
    '        end try',
    '        if r is "AXTextArea" then',
    '          set targetArea to e',
    '        else if r is "AXButton" and attachBtn is missing value then',
    '          set h to ""',
    '          try',
    '            set h to (help of e as text)',
    '          end try',
    '          if h contains "添加文件和工具" or h contains "Add files" then',
    '            set attachBtn to e',
    '          end if',
    '        end if',
    '      end repeat',
    '      if targetArea is not missing value then',
    '        try',
    '          set focused of targetArea to true',
    '          set focusedInput to true',
    '        end try',
    '        if not focusedInput then',
    '          try',
    '            click targetArea',
    '            set focusedInput to true',
    '          end try',
    '        end if',
    '      else if attachBtn is not missing value then',
    '        try',
    '          set p to position of attachBtn',
    '          click at {(item 1 of p) + 120, (item 2 of p) - 42}',
    '          set focusedInput to true',
    '        end try',
    '      end if',
    '    end try',
    '  end tell',
    '  delay 0.15',
    '  keystroke "v" using {command down}',
    `  delay ${pasteDelaySec.toFixed(2)}`,
    '  key code 36',
    'end tell',
  ];

  const osaRes = runOsascript(scriptLines, 12000);

  if (osaRes.status === 0) {
    return {
      delivered: true,
      deliveryMode: 'auto_send',
      clipboardCopied: true,
      appActivated: true,
      workspaceAttached,
      needsAccessibilityPermission: false,
      message: workspaceAttached
        ? `已自动绑定目录「${path.basename(workspaceDir!)}」并发送到 Gemini 客户端！`
        : '已全自动粘贴并发送到 Gemini 客户端！',
    };
  }

  const stderr = (osaRes.stderr || '').trim();
  const needsPerm = isAccessibilityError(stderr);
  return {
    delivered: false,
    deliveryMode: 'auto_send',
    clipboardCopied: true,
    appActivated: true,
    workspaceAttached,
    needsAccessibilityPermission: needsPerm,
    message: needsPerm
      ? '口令已复制并已拉起 Gemini 客户端，但 macOS 尚未授权键盘自动化：请到「系统设置 → 隐私与安全性 → 辅助功能」勾选 Antigravity（当前直接按 ⌘V + 回车即可发送）。'
      : '口令已复制并已拉起 Gemini 客户端，但自动按键发送失败，请直接按 ⌘V + 回车发送。',
    errorDetail: stderr,
  };
}
