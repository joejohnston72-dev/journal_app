import type { AnalysisRequest } from './loop';
import { ANALYST_INSTRUCTIONS } from './analyst';

/**
 * LOOP-1, the Claude round trip without an API (owner's decision, 8 Dec 2026):
 *   1. Save for Claude: one file holding the ready-made prompt and the data.
 *   2. The owner drops the file into Claude (share sheet or attach).
 *   3. Claude replies with daybook-reply.json, or the same JSON as text.
 *   4. Load the reply: the app checks every quote and fills the calendar,
 *      today's prompts, the questions back on Reflect, and map suggestions.
 */

/** Everything Claude needs in one file: the instructions first, then the data. */
export function claudeFileText(request: AnalysisRequest): string {
  return `${ANALYST_INSTRUCTIONS}\n\n\`\`\`json\n${JSON.stringify(request, null, 2)}\n\`\`\`\n`;
}

export function claudeFileName(today: string): string {
  return `daybook-for-claude-${today}.md`;
}

/** Shares the file (iPhone share sheet: Claude, Files, Mail…); falls back to a download. */
export async function shareFile(name: string, text: string, type = 'text/markdown'): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([text], name, { type });
  const nav = globalThis.navigator as Navigator | undefined;
  if (nav?.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

/** Reads a reply file Claude made (or any text file holding its JSON). */
export async function readReplyFile(file: Blob): Promise<string> {
  if (file.size > 2_000_000) throw new Error('That file is too big to be Claude’s reply.');
  return file.text();
}
