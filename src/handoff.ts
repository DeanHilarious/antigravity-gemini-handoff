import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface HandoffPayload {
  workspacePath?: string;
  taskTitle?: string;
  taskPrompt: string;
  completedSummary?: string;
  changedFiles?: string[];
  notes?: string;
}

export interface HandoffResultStatus {
  status: 'idle' | 'done' | 'changes_detected';
  resultPath: string | null;
  updatedAt: string | null;
  summary: string;
  changedFiles: string[];
  gitChangedFiles: string[];
}

export const COMPLETION_REPORT_HINT = [
  '【完工回传约定】完成后，请在工作目录根目录写入 `HANDOFF_RESULT.md`（供 Antigravity 自动读取衔接），格式如下：',
  'STATUS: DONE',
  '## 完成摘要',
  '<用 1-3 句话概括你完成了什么>',
  '## 修改文件',
  '- <修改或新增的文件相对路径>',
  '## 验证结果',
  '<测试/构建/检查结果>',
].join('\n');

export function expandHome(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (!trimmed) return '';
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

export function shouldStartNewChatForWorkspace(
  requestedNewChat: boolean,
  targetWorkspace?: string,
  lastWorkspace?: string,
): boolean {
  if (requestedNewChat) return true;
  const target = targetWorkspace?.trim() ? expandHome(targetWorkspace) : '';
  if (!target) return false;
  const previous = lastWorkspace?.trim() ? expandHome(lastWorkspace) : '';
  if (!previous) return true;
  return target !== previous;
}

export function formatHandoffMarkdown(payload: HandoffPayload, timestamp = new Date()): string {
  const iso = timestamp.toISOString();
  const title = payload.taskTitle?.trim() || 'Antigravity → Gemini 客户端任务交接';
  const changed = (payload.changedFiles ?? []).map((f) => f.trim()).filter(Boolean);

  const lines: string[] = [
    `# HANDOFF · ${title}`,
    '',
    `- **更新时间**：${iso}`,
    `- **来源工具**：Antigravity`,
    `- **目标工具**：Gemini 客户端`,
  ];

  if (payload.workspacePath?.trim()) {
    lines.push(`- **工作目录**：\`${payload.workspacePath.trim()}\``);
  }

  lines.push('', '## 已完成进度');
  lines.push(payload.completedSummary?.trim() || '（暂无额外前序摘要，直接按下方下一步任务执行）');

  lines.push('', '## 涉及文件');
  if (changed.length > 0) {
    for (const file of changed) {
      lines.push(`- \`${file}\``);
    }
  } else {
    lines.push('- （未指定特定文件，请结合项目目录与 `GEMINI.md` 核对）');
  }

  lines.push('', '## 下一步任务（请 Gemini 客户端接力执行）');
  lines.push(payload.taskPrompt.trim());

  if (payload.notes?.trim()) {
    lines.push('', '## 注意事项与约束');
    lines.push(payload.notes.trim());
  }

  lines.push('', '## 完工回传约定（写回 `HANDOFF_RESULT.md`）');
  lines.push('完成后请在同一目录写入 `HANDOFF_RESULT.md`（首行 `STATUS: DONE`，附上完成摘要与修改文件列表），Antigravity 会自动读取并继续后续工作。');

  lines.push('');
  return lines.join('\n');
}

export function writeHandoffFile(payload: HandoffPayload): string | undefined {
  if (!payload.workspacePath?.trim()) {
    return undefined;
  }
  const resolvedDir = expandHome(payload.workspacePath);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new Error(`工作目录不存在或不是文件夹：${resolvedDir}`);
  }
  const target = path.join(resolvedDir, 'HANDOFF.md');
  const content = formatHandoffMarkdown({
    ...payload,
    workspacePath: resolvedDir,
  });
  fs.writeFileSync(target, content, 'utf8');
  return target;
}

export function buildGeminiPrompt(
  payload: HandoffPayload,
  handoffPath?: string,
  inlineContext = false,
): string {
  const task = payload.taskPrompt.trim();

  if (inlineContext) {
    const sections: string[] = [];
    const dir = handoffPath
      ? path.dirname(handoffPath)
      : payload.workspacePath?.trim()
      ? expandHome(payload.workspacePath)
      : '';
    if (payload.taskTitle?.trim()) {
      sections.push(`【交接任务】${payload.taskTitle.trim()}`);
    }
    if (dir) {
      sections.push(`【工作目录】${dir}`);
    }
    if (payload.completedSummary?.trim()) {
      sections.push(`【已完成进度】\n${payload.completedSummary.trim()}`);
    }
    const files = (payload.changedFiles ?? []).map((f) => f.trim()).filter(Boolean);
    if (files.length > 0) {
      sections.push(`【涉及文件】${files.join(', ')}`);
    }
    sections.push(`【请继续执行以下任务】\n${task}`);
    if (payload.notes?.trim()) {
      sections.push(`【注意事项】${payload.notes.trim()}`);
    }
    if (dir) {
      sections.push(COMPLETION_REPORT_HINT);
    }
    return sections.join('\n\n');
  }

  if (handoffPath) {
    const dir = path.dirname(handoffPath);
    const hasGeminiMd = fs.existsSync(path.join(dir, 'GEMINI.md'));
    const readHint = hasGeminiMd
      ? `请先阅读项目目录 ${dir} 下的 GEMINI.md 和 HANDOFF.md，接着完成以下任务：`
      : `请先阅读项目目录 ${dir} 下的 HANDOFF.md，接着完成以下任务：`;
    return `${readHint}\n\n${task}\n\n${COMPLETION_REPORT_HINT}`;
  }
  if (payload.workspacePath?.trim()) {
    const dir = expandHome(payload.workspacePath);
    return `请在工作目录 ${dir} 中完成以下任务：\n\n${task}\n\n${COMPLETION_REPORT_HINT}`;
  }
  return task;
}

function getGitChangedFiles(dir: string): string[] {
  try {
    const out = execFileSync('git', ['status', '--short'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 2000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line.replace(/^[A-Z?]{1,2}\s+/, '').trim())
      .filter((f) => f && f !== 'HANDOFF.md' && f !== 'HANDOFF_RESULT.md');
  } catch {
    return [];
  }
}

function extractSection(markdown: string, heading: string): string {
  const re = new RegExp(`^##\\s+${heading}\\s*$([\\s\\S]*?)(?=^##\\s+|\\Z)`, 'm');
  const match = markdown.match(re);
  if (!match) return '';
  return match[1].trim();
}

export function readHandoffResult(workspacePath?: string): HandoffResultStatus {
  const empty: HandoffResultStatus = {
    status: 'idle',
    resultPath: null,
    updatedAt: null,
    summary: '',
    changedFiles: [],
    gitChangedFiles: [],
  };
  if (!workspacePath?.trim()) return empty;
  const resolvedDir = expandHome(workspacePath);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    return empty;
  }

  const gitChangedFiles = getGitChangedFiles(resolvedDir);
  const resultPath = path.join(resolvedDir, 'HANDOFF_RESULT.md');
  if (fs.existsSync(resultPath)) {
    try {
      const raw = fs.readFileSync(resultPath, 'utf8');
      const stat = fs.statSync(resultPath);
      const isDone = /^STATUS:\s*DONE\b/im.test(raw) || raw.trim().length > 0;
      const summaryBlock = extractSection(raw, '完成摘要');
      const summary =
        summaryBlock
          .split(/\r?\n/)
          .map((l) => l.replace(/^[-*]\s*/, '').trim())
          .filter(Boolean)
          .join(' ') ||
        raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l && !l.startsWith('#') && !/^STATUS:/i.test(l)) ||
        'Gemini 客户端已写入完工回报。';

      const filesBlock = extractSection(raw, '修改文件');
      const changedFiles = filesBlock
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*]\s*/, '').replace(/`/g, '').trim())
        .filter(Boolean);

      return {
        status: isDone ? 'done' : 'idle',
        resultPath,
        updatedAt: stat.mtime.toISOString(),
        summary,
        changedFiles: changedFiles.length > 0 ? changedFiles : gitChangedFiles,
        gitChangedFiles,
      };
    } catch {
      return { ...empty, gitChangedFiles };
    }
  }

  return {
    ...empty,
    gitChangedFiles,
  };
}

export function acknowledgeHandoffResult(workspacePath?: string): boolean {
  if (!workspacePath?.trim()) return false;
  const resolvedDir = expandHome(workspacePath);
  const resultPath = path.join(resolvedDir, 'HANDOFF_RESULT.md');
  if (fs.existsSync(resultPath)) {
    fs.unlinkSync(resultPath);
    return true;
  }
  return false;
}
