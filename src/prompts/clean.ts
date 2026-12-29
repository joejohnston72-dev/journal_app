/**
 * PRM-1: tidies a prompt for display. Some imported prompts carry list
 * scaffolding around the question, e.g. "Philosophy: <question>? Philosophy
 * day. 1. Answer the question." Shows just the question. Display-only: the
 * stored prompt is never changed (imports only ever add).
 */
export function cleanPromptText(raw: string): string {
  let t = raw.replace(/\s+/g, ' ').trim();
  // A method and numbered steps mid-prompt: "Approach: Motivational interviewing (MI) 1. Answer the main question. 2. <another question>?"
  const steps = / Approach: [^?]*?(?= \d+[.)] )/;
  if (steps.test(t)) {
    t = t
      .replace(steps, '')
      .replace(/ \d+[.)] Answer the (?:main )?question\.?/gi, '')
      .replace(/ \d+[.)] (?=[A-Z])/g, ' ');
  }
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

/** Asks something that fits any page. */
export const OPEN_FOLLOW_UP = 'Which line of what you wrote matters most to you?';

const COUNTED = /\b(?:your|the|those|these) (two|three|four|five|six|seven|\d+) \w+/i;

/**
 * ECHO-1: the question back is written before you answer, so it can point at
 * something you never said ("Which of your three reasons…"). If it counts on a
 * number the prompt didn't ask for, show an open question instead. Display-only.
 */
export function followUpFor(followUp: string, prompt: string): string {
  const n = COUNTED.exec(followUp)?.[1];
  return n && !new RegExp(`\\b${n}\\b`, 'i').test(prompt) ? OPEN_FOLLOW_UP : followUp;
}
