/**
 * PRM-1: tidies a prompt for display. Some imported prompts carry list
 * scaffolding around the question, e.g. "Philosophy: <question>? Philosophy
 * day. 1. Answer the question." Shows just the question. Display-only: the
 * stored prompt is never changed (imports only ever add).
 */
export function cleanPromptText(raw: string): string {
  let t = raw.replace(/\s+/g, ' ').trim();
  // A short leading label such as "Philosophy:" or "Body and mind:".
  const label = /^[A-Z][\w'&-]*(?: [\w'&-]+){0,2}:\s+(?=\S)/.exec(t);
  if (label) t = t.slice(label[0].length);
  // Scaffolding after the last question mark: "<Label> day." or numbered steps.
  const q = t.lastIndexOf('?');
  if (q >= 0 && q < t.length - 1) {
    const tail = t.slice(q + 1).trim();
    if (/^[A-Z][\w'&-]*(?: [\w'&-]+){0,2} day\b|^\d+[.)]\s|\b\d+[.)]\s+\S/.test(tail)) t = t.slice(0, q + 1);
  }
  return t;
}
