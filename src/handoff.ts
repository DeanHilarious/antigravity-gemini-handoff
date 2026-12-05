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

export function expandHome(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (!trimmed) return '';
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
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
    return sections.join('\n\n');
  }

  if (handoffPath) {
    const dir = path.dirname(handoffPath);
    const hasGeminiMd = fs.existsSync(path.join(dir, 'GEMINI.md'));
    const readHint = hasGeminiMd
      ? `请先阅读项目目录 ${dir} 下的 GEMINI.md 和 HANDOFF.md，接着完成以下任务：`
      : `请先阅读项目目录 ${dir} 下的 HANDOFF.md，接着完成以下任务：`;
    return `${readHint}\n\n${task}`;
  }
  if (payload.workspacePath?.trim()) {
    const dir = expandHome(payload.workspacePath);
    return `请在工作目录 ${dir} 中完成以下任务：\n\n${task}`;
  }
  return task;
}
