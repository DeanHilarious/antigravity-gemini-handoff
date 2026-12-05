import {
  checkEnvironment as checkMacEnvironment,
  deliverToGeminiApp as deliverMac,
  openAccessibilitySettings as openMacAccessibility,
  type DeliveryOptions,
  type DeliveryResult,
  type EnvironmentStatus,
} from './macos.js';
import {
  checkWindowsEnvironment,
  deliverToWindowsGeminiApp,
} from './windows.js';

export type { DeliveryOptions, DeliveryResult, EnvironmentStatus };

export function checkEnvironment(): EnvironmentStatus {
  if (process.platform === 'darwin') {
    return checkMacEnvironment();
  }
  if (process.platform === 'win32') {
    return checkWindowsEnvironment();
  }
  return {
    platform: process.platform,
    geminiAppInstalled: false,
    geminiAppPath: null,
    accessibilityGranted: null,
  };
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
  if (process.platform === 'darwin') {
    return deliverMac(options);
  }
  if (process.platform === 'win32') {
    return deliverToWindowsGeminiApp(options);
  }
  return {
    delivered: false,
    deliveryMode: 'clipboard_only',
    clipboardCopied: false,
    appActivated: false,
    needsAccessibilityPermission: false,
    message: `当前平台（${process.platform}）暂不支持桌面自动投递，目前支持 macOS 与 Windows。`,
  };
}

export function openAccessibilitySettings(): { opened: boolean; message: string } {
  if (process.platform === 'darwin') {
    return openMacAccessibility();
  }
  if (process.platform === 'win32') {
    return {
      opened: false,
      message: 'Windows 同权限进程无需额外辅助功能授权，直接发送即可（注意不要以管理员身份单独运行目标窗口）。',
    };
  }
  return {
    opened: false,
    message: '当前平台无需 macOS 辅助功能权限。',
  };
}
