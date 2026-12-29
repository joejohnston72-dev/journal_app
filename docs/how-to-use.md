# Daybook: how to install and use it

A short guide for your iPhone. Written 8 Dec 2026, when Session mode landed.

## Install

1. Open [joejohnston72-dev.github.io/journal_app](https://joejohnston72-dev.github.io/journal_app/) in **Safari**.
2. Tap Share, then **Add to Home Screen**. The name is Daybook and the icon is the dot arc.
3. Open Daybook from the Home Screen from now on, not from Safari: that copy keeps your pages and works offline.

If you installed it before the rename, the old name and icon stay until you remove it from the Home Screen and add it again. Your pages are safe: they live on the phone and are backed up to the server.

After an update, close Daybook fully and open it again. The first launch may still show the previous version, because it keeps a copy for offline use.

## A morning

- On Today, choose **how long you have** (10, 20, 30 or 45 minutes) under the circle, then **hold the circle** until the ring fills.
- The session runs **Prompt → Write → Reflect → Meditate → Close**. The bar at the top fills as you go. **Skip** moves on; the **✕** leaves, and everything you wrote or sat is kept.
- **Swipe** left to go on and right to go back, or use the arrow at the top left. Nothing you wrote or sat is lost.
- **Breathing** starts when you tap the circle. The speaker icon turns all sounds on or off.
- **Meditate** keeps the screen on (iOS 18.4 or later) and rings a bowl at the start, every 5 minutes on longer sits, and at the end. Keep Daybook open on screen while you sit: a web app can't ring once the phone locks.
- **Close**: tap how you feel, write one intention, and hold to close. Tomorrow's prompt shows that intention.

A morning counts toward the dot arc if you wrote or sat.

## Refresh with Claude (no API, no cost)

When your planned prompts are about to run out, Today shows one line: "Time to refresh with Claude. Start". Tap it, or go to Settings → Claude and your prompts → **Refresh with Claude** (or Map) at any time. It walks you through four steps:

1. **Save the file.** Choose Claude in the share sheet, or save it to Files.
2. **Give it to Claude.** Tap Open Claude, attach the file in a new chat and send. No typing needed. Claude replies with `daybook-reply.json`.
3. **Bring the reply back.** Load that file, or paste the reply.
4. **Look over map suggestions** (only if Claude made some). Keep or let go of each.

Then a summary confirms what was added, and **Back to Daybook** returns you to normal use. If you close it halfway, it picks up at step 3 next time. Anything Claude quotes that isn't word for word in your entries is left out.

## Import my history (old journal, therapy chats, prompt course)

Settings → Claude and your prompts → Import my history.

1. Get your journal note out on the Mac: open it in Notes, then File → Export as Markdown (macOS Tahoe). On older macOS, select all the note's text and copy it.
2. In Daybook, tap **Copy the prompt**. Start a new Claude chat, paste the prompt, and attach or paste your note.
3. Claude tells you what it found: entries, date range, therapy chats, course prompts left. It asks about unclear dates. Answer it, then say OK.
4. Claude makes `daybook-history.json`, or several parts if your history is long. Save it to Files.
5. In Daybook, tap **Load Claude's file**. The preview shows every entry with its date and source, and marks anything already in Daybook, repeated, undated or in the future.
6. Optional: load your original note. Daybook then flags any entry whose wording Claude changed. Untick anything you don't want.
7. Tap **Save a backup, then import**. Save the backup file when asked. The import only goes ahead once the backup is saved.
8. Map ideas and insights wait on Map for your yes or no. The rest of the course goes onto the calendar, one prompt a day.

If the file came in parts, repeat steps 5 to 7 for each one. Undo is under Past imports: it moves that import's entries to the bin, where they can be restored, and takes its prompts off the calendar.

## Smooth screen changes

Settings → This phone says whether they're on. If it says **Reduce Motion is on**, screens cross-fade rather than slide; turn it off in iPhone Settings → Accessibility → Motion → Reduce Motion if you want the slides. If it says Safari can't do them, the iPhone needs iOS 18 or later.

## Your account and the morning reminder

**Signing in.** Settings → Your account: your email and password. If you don't know the password, tap **Forgot or never set a password?** and then **Email me the link**. The link opens in Safari, where you choose a password. Then open Daybook from your Home Screen and sign in with it. You only do this once.

**The reminder.** Settings → Morning reminder: flip the switch and pick a time. Daybook must be opened from your Home Screen for iPhone to allow notifications.

Everything else (the reminder keys, the scheduler, the database) lives on the server and was set up for you. Details for whoever maintains it: the sender is [supabase/functions/send-reminders](../supabase/functions/send-reminders), its keys are in Supabase Vault (read by `daybook_push_config`, service role only), and pg_cron calls it every 5 minutes with the `x-cron-secret` header. Sign-in is email and password because Supabase's free plan won't let the email template carry a code, and a sign-in link would open Safari rather than the app.
