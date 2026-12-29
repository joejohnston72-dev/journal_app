# Daybook: handoff (paused 8 Dec 2026)

Where the redesign and build stand, what's decided, and everything still to come. Written so a new Claude project or session can pick up without the chat history.

## Sources

| What | Where |
|---|---|
| Product brief: requirements (CAP, DATA, PRM, LOOP, MAP, ECHO, RIT, PROG, IMP, NOTIF, UX), phases, platform | [docs/brief.md](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/docs/brief.md) |
| Rules for Claude, including the data-safety rules that must never be weakened | [CLAUDE.md](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/CLAUDE.md) |
| Design canvas: framework, redesigns, elements, picks, showcases, themes (private to the owner) | [Journal App — Framework & UI Redesigns](https://claude.ai/artifact/4cd8P1wewmFmKbECaNPBLz) |
| Working branch (no pull request yet) | [claude/loving-hopper-k5jlz3](https://github.com/joejohnston72-dev/journal_app/tree/claude/loving-hopper-k5jlz3) |
| Design tokens: colours, type, motion | [src/styles/tokens.css](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/src/styles/tokens.css) |
| Data-safety test suite (must pass to merge) | [tests/safety](https://github.com/joejohnston72-dev/journal_app/tree/claude/loving-hopper-k5jlz3/tests/safety) |

Canvas pages:
1. [Framework](https://claude.ai/artifact/4cd8P1wewmFmKbECaNPBLz#page-framework): why the app isn't opened yet, the morning loop, app structure, every feature (about 52, with status), front-to-back layers, build order.
2. [Redesigns](https://claude.ai/artifact/4cd8P1wewmFmKbECaNPBLz#page-directions): First Light, Stillwater, Margins, Grove.
3. [Icons, buttons & elements](https://claude.ai/artifact/4cd8P1wewmFmKbECaNPBLz#page-elements).
4. [Your picks](https://claude.ai/artifact/4cd8P1wewmFmKbECaNPBLz#page-decide): the decision table. The owner answered in comments, not in the table.
5. [Showcases](https://claude.ai/artifact/4cd8P1wewmFmKbECaNPBLz#page-showcase): Showcase 1 is the owner's choices, the target design. Showcase 2 is Claude's recommendations, for comparison. Also the app icon options.
6. [Themes](https://claude.ai/artifact/4cd8P1wewmFmKbECaNPBLz#page-themes): ten palettes; Harbour Dawn was picked.

## Decisions made

All decisions come from the owner's comments on the canvas and from chat.

| Area | Decision |
|---|---|
| Direction | **Stillwater** layout, plus three things from First Light: the stage bar that fills, the focus on finishing, and the Close screen |
| Name | **Daybook** |
| Wordmark and icon | Daybook wordmark in New York, with the **dot arc** icon (confirmed 8 Dec) |
| Theme | **Harbour Dawn** (dark) with **Linen** as its light partner (confirmed 8 Dec). The app **follows the iPhone's light/dark setting** by default |
| Icons | Fine line, 1.5 px stroke |
| Buttons | Soft block (rounded rectangle, 14 px radius) |
| Starting a session | **Hold to begin**: the ring fills, then the page opens like an iris, past the screen edges |
| Prompt | Letter style; a context card when the prompt touches an idea to learn about |
| Tab bar | Floating pill |
| Quick thought | Round **+** button on every screen. Hold and slide up through a small menu to pick a capture type; a tap opens a text thought |
| Streak | **One ritual streak**: a morning counts if you wrote or sat. Shown as the dot arc, a blend of week dots, horizon and ripples |
| Copy | Counts, never scolds ("Five of the last seven mornings", "Welcome back") |
| Not backed up | Cloud with a slash |
| Type | New York for writing, the iPhone's system font for interface (Type A, Native) |
| Motion | Stage change motion as shown on the elements page |
| Close screen | Words and minutes, "One thing you noticed" (a writing pattern or a relevant quote), a quick "How do you feel?", one intention for the day |
| Progress | A separate view, not on the Close screen |
| Journal list | Margins-style index from Showcase 2: dates in the margin, echoes as margin notes, On this day at the foot |
| New ideas | Keep all ten from the framework page. The Lock Screen prompt waits for the native wrapper |
| Guided meditation | Dropped 8 Dec: unguided timer only |

## Code status

Pushed on the branch:
- Colours: Harbour Dawn and Linen in [tokens.css](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/src/styles/tokens.css). "Match iPhone" in light mode uses the Linen colours. There are new timing tokens for the hold (1.5 s) and the iris opening (0.6 s); with Reduce Motion the iris opening takes 0 s.
- A contrast test, [tests/tokens.test.ts](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/tests/tokens.test.ts): body text must stay at 7:1 or better, quiet text and buttons at 4.5:1, so a later colour edit can't make reading harder.
- The dot-arc maths and its words in [src/progress/arc.ts](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/src/progress/arc.ts), tested in [tests/arc.test.ts](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/tests/arc.test.ts).
- The rule to link every source inline, in CLAUDE.md.

Step 1, built 8 Dec (all tests and the safety suite pass):
- Soft-block buttons; theme names Harbour Dawn, Linen, Match iPhone, with Match iPhone the default.
- Floating pill tab bar (Today, Journal, Map) with fine-line icons in [src/ui/icons.tsx](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/src/ui/icons.tsx); Settings behind a button on Today; the **+** Quick thought on every screen.
- Today as a letter with its why line, the dot arc ([src/ui/DotArc.tsx](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/src/ui/DotArc.tsx)) and Not today.
- Hold to begin and the iris ([src/ui/HoldToBegin.tsx](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/src/ui/HoldToBegin.tsx), [src/ui/hold.ts](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/src/ui/hold.ts), [src/ui/Iris.tsx](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/src/ui/Iris.tsx)).
- Named Daybook, with dot-arc icons rendered by [scripts/render-icons.sh](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/scripts/render-icons.sh).
- To check on the iPhone: that VoiceOver's double-tap begins straight away (keyboard does), and that the iris looks right with the keyboard opening.

## What's to come

Each step is one feature on its own branch, with tests and a plain-English pull request that cites requirement IDs ([CLAUDE.md](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/CLAUDE.md) rules 3 and 4). The order is the one proposed on the [picks page](https://claude.ai/artifact/4cd8P1wewmFmKbECaNPBLz#page-decide), "ritual first". The owner hasn't confirmed it yet.

### 1. Daybook look and the new Today screen (UX-4, PROG-1, UX-1). Built 8 Dec, awaiting the owner's review on the phone
- Soft-block buttons across the app.
- Floating pill tab bar with fine-line icons: Today, Journal, Map. Settings moves behind a button at the top of Today.
- Today screen, as in Showcase 1, screen 1:
  - The letter prompt, with its "why" line.
  - The **Hold to begin** circle. The keyboard and VoiceOver start it straight away.
  - The dot arc with its line of words.
  - A quiet "Not today" (skip).
  - The existing import notice and map nudge (LOOP-1). Prompt feedback stays on the Reflect step.
- The **+** Quick thought button on every screen. For now a tap opens a quick thought; the slide-up menu comes with voice and scan in step 5.
- The iris opening into the writing page.
- Renamed to Daybook on the Home Screen, with dot-arc app icons. Icons are rendered once with the browser already installed in the build environment, so no new package is needed.
- Settings theme names: Harbour Dawn, Linen, Match iPhone.

### 2. Session mode (RIT-1, RIT-2, PROG-2; brief phase P3). Built 8 Dec on `claude/session-mode`; see [docs/how-to-use.md](https://github.com/joejohnston72-dev/journal_app/blob/main/docs/how-to-use.md)
- Five stages: Prompt, Write, Reflect, Meditate, Close, with the filling stage bar. The Arrive (brew) stage was removed at Joe's request on 8 Dec; yesterday's intention and On this day now sit under the prompt.
- "How long have you got?" (the "20 min" choice under Hold to begin).
- Prompt: letter and context card, with Write, Not today, Swap and Lighter.
- Meditate: unguided timer with bowl bells. The timer follows the brief's spec: clock-based, screen kept on with Wake Lock, a push notification as backup.
- Close: words and minutes, one thing you noticed, how you feel, intention. Hold to close.
- One sound identity: the bowl strike.
- Built: all five stages; the plan per length ([src/session/plan.ts](https://github.com/joejohnston72-dev/journal_app/blob/main/src/session/plan.ts)); the clock-based timer ([src/session/timer.ts](https://github.com/joejohnston72-dev/journal_app/blob/main/src/session/timer.ts)); the bowl made with Web Audio, no sound files ([src/session/bell.ts](https://github.com/joejohnston72-dev/journal_app/blob/main/src/session/bell.ts)); Wake Lock. The session record lives on the `sessions` table as optional fields (no schema change).
- Not yet: the push notification as a backup end bell (needs server Web Push, NOTIF-1); the context card on Prompt and "One thing you noticed" on Close (need the AI, step 6); a settle-in and interval chooser (fixed at 15 s and every 5 min for now).

### 3. Tests on the owner's iPhone (early in step 2)
- Do Wake Lock and the bells work during a sit? Needs iOS 18.4 or later.
- Web Push reminder timing.

### 4. Journal index and Progress view (PROG-1 to PROG-4). Built and live 8 Dec (PR 12); Calendar kept as a third view for planning prompts
- Journal: the Showcase 2 index. Pages and Progress share the Journal tab.
- Progress: the large dot arc, time and words in plain numbers, the month as quiet dots (Showcase 1, screen 10).
- Calendar (15 Dec, PRM-5): tap a day with an unanswered prompt for Already answered (date + optional pasted answer, saved as a Journal page), Edit (first wording kept in `originalText`) and Remove (archived, never deleted, with Undo). Afterwards the remaining prompts close up from today so no day is empty ([src/prompts/edit.ts](../src/prompts/edit.ts)).

### 5. Quick thought menu (CAP-2, CAP-4). Built and live 8 Dec with Thought and Link or quote
- Voice transcription, Photo and Scan are dropped (owner, 8 Dec 2026): the iPhone keyboard's own dictation is enough, and no photos are needed.

### 6. Claude by file, no API (LOOP-1, PRM-1, ECHO-1). Built 8 Dec
- The owner decided not to pay for API use (8 Dec 2026). Instead, Map → **Update with Claude**: **Save for Claude** makes one file (`daybook-for-claude-<date>.md`) with the ready-made prompt ([src/insights/analyst.ts](../src/insights/analyst.ts), v2) and the data; he drops it into Claude; Claude replies with `daybook-reply.json` or the same JSON as text; **Load Claude's reply file** (or paste) brings it back. Code: [src/insights/exchange.ts](../src/insights/exchange.ts), [src/insights/loop.ts](../src/insights/loop.ts).
- The reply is what the app runs on until the next round trip: each prompt lands on the day Claude planned (from `freeDays`, never a past or taken day), each carries a question back shown on Reflect, and map changes wait for approval. Every quote is checked word for word.
- Analyst v3 (8 Dec): echoes (ECHO-2) with a verified quote and https sources, shown on Map with Explore (opens claude.ai with a ready question), Mine (logged as your idea) and Dismiss. Close shows "One thing you noticed": the newest pattern from the last update, with your words.
- Settings regrouped (8 Dec): You, Keeping your writing safe, Prompts, This phone; each item has one plain line on what it does.

### 7. The remaining new ideas (NOTIF, RIT, UX-3). Built 8 Dec
- Yesterday's thread (a line from yesterday's page, with yesterday's intention, under the prompt), Intention for the day (on Today until 6 pm), Gentle return (after 3+ days away: "Welcome back", a light prompt, 10 min preselected, no counts), Paper-first mornings ("On paper today": Write becomes a quiet timer; it counts as a written morning; no scan, as Scan was dropped).
- Dropped 8 Dec: Start my morning, all Shortcuts (Action Button, Medito, Mindful Minutes) and Apple Health.
- Morning reminder (NOTIF-1): built with no new packages. Table and RLS in [20261208000000_push_reminders.sql](../supabase/migrations/20261208000000_push_reminders.sql), sender in [supabase/functions/send-reminders](../supabase/functions/send-reminders) (Web Push with WebCrypto), Settings → Morning reminder. Waits on the owner's one-time setup in [how-to-use](how-to-use.md), part A (Supabase isn't connected on the live site yet) and part B.

### 7b. Two paths, meditation check-in and depth (HOME-1, MED-1, UX-5). Built 17 Dec
- Home: "Meditate first" or "Journal first" cards replace Hold to begin; the other half follows, then Close (`stagesFor` in [plan.ts](../src/session/plan.ts)).
- Meditate: check-in pills with how-to-tell hints → recommended practice ([recommend.ts](../src/session/recommend.ts)) → breath guide (circle grows on the in-breath; cyclic breathing offered as "Stronger" with a safety line) → sit → optional Better / Same / Worse. Path, check-in, practice, breath and rating are stored on the session row (synced); the last check-in is the synced setting `daybook.checkIn`.
- Depth: `.sky` light in App (position follows `partOfDay`), floating cards, glowing pills. Drafts on the [design canvas](https://claude.ai/artifact/HB1JeUhBzs9365frCF2mX6); Journal, Progress and Map drafts there are not built yet beyond the shared card/tab styles.
- Known gap: once today's prompt is answered, Home shows today's pages (as before) and no Meditate card.

### 7c. Session flow polish (RIT-1, RIT-2, MED-1, UX-2, ECHO-1). Built 29 Dec
- Each part has a colour ([tone.ts](../src/session/tone.ts), `--tone-*` in [tokens.css](../src/styles/tokens.css)): dawn for check-in and Close, sea green Breathe, blue Sit, gold Prompt and Write, rose Reflect. The bar names all five parts and says what's next.
- Every step eases into the next (`stage` / `stage-back` in [motion.ts](../src/ui/motion.ts)). Swipe left or right between tabs and session steps ([swipe.ts](../src/ui/swipe.ts)); a sit that has started only ends with its button. Going back keeps the sit, the rating, the words and half-filled answers.
- "Tap to begin" page before breathing or a body scan, then a 3 second count. The breathing page shows only the cue, the count and the round.
- Sounds, all made in code ([bell.ts](../src/session/bell.ts)): breath tones, a chime between parts, the bowl. One switch (`daybook.sound`, synced) in Settings and in the session. During a meditation they ask iPhone to play even on Silent (Audio Session API, iOS 16.4+); needs checking on the owner's phone.
- Reflect: one question with its answer box, then how the writing felt; prompt feedback is folded away. Questions back that count on an answer never given ("your three reasons") are swapped for an open one, and analyst v6 / history h4 tell Claude not to write them.

### 8. Later: native wrapper (brief phase P6)
- Needs a current Mac, and Capacitor, which is a new package to approve.
- Adds the Lock Screen prompt, widgets, bells with the phone locked, an alarm that sounds on Silent, a Live Activity, vibration and tinted icons.

## Documentation still to write

- **Brief, UX-4:** record the decisions above in [docs/brief.md](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/docs/brief.md), which is the source of truth. Mark the answered open decisions there: guided meditation (dropped), streaks (one), brand direction (Stillwater, Daybook, Harbour Dawn).
- **A pull request description for each step**, in plain English, citing requirement IDs.
- **Prompt files for Reflect and echoes**, with sample inputs and expected outputs (step 6).
- **How to install and use:** written, [docs/how-to-use.md](https://github.com/joejohnston72-dev/journal_app/blob/main/docs/how-to-use.md). The reminder is in it.

## Open questions for the owner

Answered 8 Dec: Linen is the light partner; the dot arc is the app icon; the app follows the iPhone's light/dark setting; the build order above is right.

Still open, from the [brief's decisions list](https://github.com/joejohnston72-dev/journal_app/blob/claude/loving-hopper-k5jlz3/docs/brief.md):
- Mac model, and iPhone model and iOS version.
- Just for you, or a product later?
- AI budget.
- Backup snapshot format.
- People in the map.
- Paper versus phone.
- Existing material.

## Notes for the next session

- The canvas is private to the owner. A session with the artifacts tools can read it and its comments directly. Without them, add screenshots of Showcase 1 and page 6.
- The canvas's working files lived in a temporary folder in the last session and are gone. The canvas itself holds the current version of every board.
- No reminders are scheduled. The 8 Dec morning reminder has already fired.
