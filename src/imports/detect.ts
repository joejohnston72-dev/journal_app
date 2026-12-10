/**
 * One "Load a file" for everything (owner, 10 Dec 2026): works out what was picked
 * or pasted so you never have to choose the right import screen.
 */
export type FileKind = 'history' | 'reply' | 'backup' | 'prompts' | 'unknown';

function jsonIn(t: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
  const candidates = [t, fenced?.[1], t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1), t.slice(t.indexOf('['), t.lastIndexOf(']') + 1)];
  for (const c of candidates) {
    if (!c || !/^[[{]/.test(c.trim())) continue;
    try {
      return JSON.parse(c);
    } catch {
      /* try the next shape */
    }
  }
  return undefined;
}

export function detectFile(raw: string): FileKind {
  const t = raw.trim();
  if (!t) return 'unknown';
  const data = jsonIn(t);
  if (Array.isArray(data)) return 'prompts';
  if (data && typeof data === 'object') {
    const o = data as Record<string, unknown>;
    if (o.format === 'daybook-history') return 'history';
    if (o.format === 'journal-app-snapshot') return 'backup';
    if ('map' in o || 'insights' in o || 'echoes' in o) return 'reply';
    if (Array.isArray(o.prompts)) return 'prompts';
    return 'unknown';
  }
  // Not JSON: a plain list, one prompt per line.
  return /[{}]/.test(t) ? 'unknown' : 'prompts';
}
