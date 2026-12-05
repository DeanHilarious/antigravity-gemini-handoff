import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { DeliveryOptions, DeliveryResult, EnvironmentStatus } from './macos.js';

export function findWindowsGeminiAppPath(): string | null {
  const localAppData = process.env.LOCALAPPDATA || '';
  const programFiles = process.env.PROGRAMFILES || 'C:\\Program Files';
  const programFilesX86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';

  const candidates = [
    localAppData ? path.win32.join(localAppData, 'Programs', 'Gemini', 'Gemini.exe') : '',
    localAppData ? path.win32.join(localAppData, 'Google', 'Gemini', 'Gemini.exe') : '',
    path.win32.join(programFiles, 'Google', 'Gemini', 'Gemini.exe'),
    path.win32.join(programFiles, 'Gemini', 'Gemini.exe'),
    path.win32.join(programFilesX86, 'Google', 'Gemini', 'Gemini.exe'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function checkWindowsGeminiProtocol(): boolean {
  if (process.platform !== 'win32') return false;
  const res = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "if ((Test-Path 'HKCU:\\Software\\Classes\\googlegemini') -or (Test-Path 'Registry::HKEY_CLASSES_ROOT\\googlegemini')) { 'true' } else { 'false' }",
    ],
    { encoding: 'utf8', timeout: 3000 },
  );
  return res.status === 0 && res.stdout.trim() === 'true';
}

export function checkWindowsEnvironment(): EnvironmentStatus {
  const exePath = findWindowsGeminiAppPath();
  const hasProtocol = exePath ? true : checkWindowsGeminiProtocol();
  return {
    platform: 'win32',
    geminiAppInstalled: exePath !== null || hasProtocol,
    geminiAppPath: exePath || (hasProtocol ? 'googlegemini:' : null),
    // Windows does not require a macOS-style Accessibility toggle for same-elevation SendKeys
    accessibilityGranted: true,
  };
}

export function copyToWindowsClipboard(text: string): void {
  const res = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-STA',
      '-Command',
      '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; $txt = [Console]::In.ReadToEnd(); Set-Clipboard -Value $txt',
    ],
    {
      input: text,
      encoding: 'utf8',
      timeout: 5000,
    },
  );
  if (res.status !== 0) {
    throw new Error((res.stderr || res.stdout || 'PowerShell Set-Clipboard failed').trim());
  }
}

function psSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function buildWindowsDeliveryScript(options: {
  exePath: string | null;
  autoSend: boolean;
  newChat: boolean;
  pasteDelayMs: number;
}): string {
  const pasteDelayMs = Math.max(150, Math.min(2000, options.pasteDelayMs || 300));
  const launchTarget = options.exePath ? psSingleQuote(options.exePath) : "'googlegemini:'";

  const lines = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public class WinFocus {',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
    '}',
    '"@',
    'function Find-GeminiWindow {',
    '  Get-Process | Where-Object {',
    '    $_.MainWindowHandle -ne 0 -and (',
    '      $_.ProcessName -match "Gemini" -or $_.MainWindowTitle -match "Gemini"',
    '    )',
    '  } | Select-Object -First 1',
    '}',
    '$proc = Find-GeminiWindow',
    'if (-not $proc) {',
    `  Start-Process -FilePath ${launchTarget}`,
    '  for ($i = 0; $i -lt 40; $i++) {',
    '    Start-Sleep -Milliseconds 150',
    '    $proc = Find-GeminiWindow',
    '    if ($proc) { break }',
    '  }',
    '}',
    'if (-not $proc) {',
    '  Write-Error "GEMINI_WINDOW_NOT_FOUND"',
    '  exit 2',
    '}',
    '[WinFocus]::ShowWindow($proc.MainWindowHandle, 9) | Out-Null',
    '[WinFocus]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null',
    'Start-Sleep -Milliseconds 350',
  ];

  if (options.autoSend) {
    if (options.newChat) {
      lines.push('[System.Windows.Forms.SendKeys]::SendWait("^n")');
      lines.push('Start-Sleep -Milliseconds 350');
    }
    lines.push('[System.Windows.Forms.SendKeys]::SendWait("^v")');
    lines.push(`Start-Sleep -Milliseconds ${pasteDelayMs}`);
    lines.push('[System.Windows.Forms.SendKeys]::SendWait("{ENTER}")');
  }

  return lines.join('\n');
}

export function deliverToWindowsGeminiApp(options: DeliveryOptions): DeliveryResult {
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

  copyToWindowsClipboard(options.prompt);

  const exePath = findWindowsGeminiAppPath();
  const script = buildWindowsDeliveryScript({
    exePath,
    autoSend: options.autoSend,
    newChat: options.newChat,
    pasteDelayMs: options.pasteDelayMs,
  });

  const res = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-STA', '-Command', script],
    { encoding: 'utf8', timeout: 15000 },
  );

  if (res.status === 0) {
    return {
      delivered: true,
      deliveryMode: options.autoSend ? 'auto_send' : 'clipboard_only',
      clipboardCopied: true,
      appActivated: true,
      needsAccessibilityPermission: false,
      message: options.autoSend
        ? '已全自动粘贴并发送到 Windows Gemini 窗口！'
        : '已写入剪贴板并拉起 Windows Gemini 窗口，按 Ctrl+V + 回车即可发送。',
    };
  }

  const stderr = (res.stderr || res.stdout || '').trim();
  const notFound = stderr.includes('GEMINI_WINDOW_NOT_FOUND');
  return {
    delivered: false,
    deliveryMode: options.autoSend ? 'auto_send' : 'clipboard_only',
    clipboardCopied: true,
    appActivated: false,
    needsAccessibilityPermission: false,
    message: notFound
      ? '口令已复制到剪贴板，但未检测到正在运行或已安装的 Gemini 窗口。请打开 Gemini 客户端或网页窗口后按 Ctrl+V + 回车发送。'
      : '口令已复制到剪贴板，但自动粘贴失败（若目标程序以管理员身份运行会导致 Windows 拦截按键）。请手动切到 Gemini 窗口按 Ctrl+V + 回车发送。',
    errorDetail: stderr,
  };
}
