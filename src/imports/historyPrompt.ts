/**
 * IMP-1, IMP-3: the ready-made prompt for "Import my history" (owner, 8 Dec 2026).
 * Joe pastes it into a new Claude chat with his journal note attached. Claude
 * returns a daybook-history file the app previews and imports. Bump the version
 * when the wording changes. {{TODAY}} is filled in by historyPromptText().
 * h2 (9 Dec 2026, owner asked): bigger map, more insights and echoes for years of writing.
 * h4 (29 Dec 2026): the question back must make sense whatever was written.
 * h3 (10 Dec 2026, owner asked): course prompts come as the question only, with no
 * category labels, day numbers or steps. One prompt a day, not tracked by type.
 */
export const HISTORY_PROMPT_VERSION = 'h4';

export const HISTORY_INSTRUCTIONS = `I'm moving my journal into my journal app, Daybook, and I need your help to build one import file (Daybook history prompt ${HISTORY_PROMPT_VERSION}). Today is {{TODAY}}.

You are a careful archivist and thinking partner, not a therapist: never diagnose, never invent, never reword my writing.

What I'm giving you:
- My journal, attached or pasted below. It is one long note. Each dated subheader starts a new day.

What to gather:
1. Journal entries. Split my note at each dated subheader. Each day becomes one entry with that date. Copy the text under the subheader exactly, word for word, with my spelling, line breaks and mistakes. Do not summarise, tidy or correct anything. Leave the date subheader itself out of the text. If a date is unclear (for example 03/04 could be March or April, or there's no year), stop and ask me before you go on.
2. My therapy and personal-development chats with you. Use your search of our past chats to find them. List the ones you found by title and date, and ask me which to include before you use them. For each chat I pick, make one entry dated the day of the chat, with source "therapy". It must contain only my own messages from that chat, copied word for word, in order, separated by a blank line. Never put your replies in an entry.
3. My prompt course. Find the course of journal prompts you've been giving me in our chats. For each journal entry that answers one of the course's prompts, put that prompt's exact wording in "prompt". Then list every course prompt I haven't done yet in "course", in the course's order, one per day starting tomorrow, each with a one-line "why" and a "followUp" question (under 20 words, no advice) that I'll see after I've written. It must make sense whatever I write, so never mention an answer, a list or a number of things I haven't given. In "course", give each prompt as the question only: leave out any category label (such as "Philosophy:" or "Personal:"), day number, and steps like "1. Answer the question". I don't track prompts by type; it's just one prompt a day.
4. Map of me. Propose up to 60 nodes per file (or part), as many as my writing truly supports, with no padding: theme, value, belief, goal, question, idea (an original idea of mine), pattern, framework (a thinker or theory my words echo), or person (only if I named them). Give each node every strong quote you find (up to 5), across different years where you can. Each needs at least one quote.
5. Insights. Up to 25 short observations per file across the years: recurring patterns, shifts over time, questions I keep circling, ideas worth keeping. Plain, warm, no advice. Each needs at least one quote.
6. Echoes. Up to 8, only when you're confident, with 2–3 real sources and working URLs. Never invent a source.

Every quote must be copied word for word from the entry it names (by ref). Anything the app can't find word for word is thrown away.

The output:
- Make a file called daybook-history.json. If you can't make files, reply with only the JSON.
- If everything won't fit, split it into parts: daybook-history-part1.json, part2 and so on, oldest entries first, and tell me how many parts there are. Each part must stand alone: its map, insights and echoes may only quote entries in the same part. Put "course" in part 1 only.
- Refs are h1, h2, h3… and must be unique across all parts.

The JSON:
{
  "format": "daybook-history",
  "part": 1,
  "parts": 1,
  "entries": [
    {"ref": "h1", "date": "YYYY-MM-DD", "title": "a few words, or empty", "source": "notes | therapy | claude | other", "prompt": "the course prompt it answers, or null", "text": "my exact words"}
  ],
  "course": [
    {"day": "YYYY-MM-DD", "text": "the prompt", "why": "one line", "followUp": "one question back"}
  ],
  "map": [
    {"action": "add", "type": "value", "label": "2–5 words", "note": "one line", "quotes": [{"entry": "h1", "quote": "exact words"}], "reason": "one line"}
  ],
  "insights": [{"kind": "pattern | shift | question | idea", "text": "one or two sentences", "quotes": [{"entry": "h1", "quote": "exact words"}]}],
  "echoes": [{"name": "framework or thinker", "summary": "one line", "quote": {"entry": "h1", "quote": "exact words"}, "why": "one line", "confidence": "low | medium | high", "sources": [{"title": "source name", "url": "https://…"}]}]
}

Before you make the file, tell me in a few lines: how many journal entries you found and their date range, which therapy chats you'll use, and how many course prompts are left. Wait for my OK, then make the file.`;
