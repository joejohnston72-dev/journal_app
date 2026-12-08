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
- **Meditate** keeps the screen on (iOS 18.4 or later) and rings a bowl at the start, every 5 minutes on longer sits, and at the end. Keep Daybook open on screen while you sit: a web app can't ring once the phone locks.
- **Close**: tap how you feel, write one intention, and hold to close. Tomorrow's prompt shows that intention.

A morning counts toward the dot arc if you wrote or sat.

## Two Shortcuts to make once

Daybook can't open other apps or write to Apple Health by itself, so it hands off to two Shortcuts. Make them in the **Shortcuts** app, with these exact names.

**Daybook Medito** (for "Guided in Medito"):
1. New Shortcut, add the action **Open App**, choose **Medito**.
2. Name it `Daybook Medito`.

When you come back to Daybook after the sit, tap **I sat** and pick the minutes.

**Daybook Mindful Minutes** (for "Log to Apple Health" after a sit):
1. New Shortcut. In its settings, turn on **Receive input** (Text).
2. Add **Get Numbers from Input**.
3. Add **Adjust Date**: subtract that number of **minutes** from **Current Date**.
4. Add **Log Health Sample**: Type **Mindful Minutes**, Start Date = the **Adjusted Date**, End Date = **Current Date**.
5. Name it `Daybook Mindful Minutes`. The first run asks for Health permission.

This is to check on your phone (brief, RIT-2: "to verify in P3"). One working example of the same idea: [iOS meditation shortcut](https://bumbu.github.io/ios-meditation-shortcut).

## Still to come

The morning reminder, the Action Button Shortcut and "One thing you noticed" on Close arrive in later steps (see the [handoff](https://github.com/joejohnston72-dev/journal_app/blob/main/docs/handoff.md)).

## Updating with Claude (no API, no cost)

1. Open **Map** and tap **Save for Claude**. Choose Claude in the share sheet, or save the file to Files and attach it in a Claude chat.
2. Send it. The file already holds the instructions, so you don't need to type anything.
3. Claude replies with a file called `daybook-reply.json`, or with the JSON as text.
4. Back in Daybook (Map), tap **Load Claude's reply file**, or paste the reply and tap **Add to Daybook**.

The reply plans your next week of prompts onto the calendar, adds a question back that you'll see after writing, and suggests map changes for you to approve. Anything Claude quotes that isn't word for word in your entries is left out.

## Smooth screen changes

Settings → This phone says whether they're on. If it says **Reduce Motion is on**, screens cross-fade rather than slide; turn it off in iPhone Settings → Accessibility → Motion → Reduce Motion if you want the slides. If it says Safari can't do them, the iPhone needs iOS 18 or later.

## Start my morning (Action Button or Siri)

Settings → **Start my morning** shows an address ending in `?begin`. In the Shortcuts app, make a Shortcut with one action, **Open URLs**, and paste that address. Assign it to the Action Button (Settings → Action Button → Shortcut), or add it to an alarm automation ("When my alarm is stopped"). It opens Daybook straight into the session.

To check on your iPhone: whether the Shortcut opens the Home Screen app or Safari. If it opens Safari, the session still works there, but your entries live in the Home Screen app.

## Morning reminder: one-time setup

The reminder needs a small server job, because an iPhone only shows web-app notifications that a server sends. It runs on your Supabase project, which is free at this size. Do part A once if server backup isn't set up yet, then part B.

**A. Server backup (if not done yet)**
1. Make a project at [supabase.com](https://supabase.com/dashboard).
2. Open **SQL Editor**. Paste and run each file in [supabase/migrations](../supabase/migrations), oldest first.
3. Open **Authentication → Users → Add user**, and add your email with a password.
4. On GitHub, open the repo's **Settings → Secrets and variables → Actions → Variables**. Add `SUPABASE_URL2` (Project Settings → API → Project URL) and `SUPABASE_ANON_KEY2` (the anon public key).

**B. The reminder**
1. In Daybook, open **Settings → Morning reminder → Make reminder keys**. Keep that screen open.
2. On GitHub (Variables, as in A4), add `VAPID_PUBLIC_KEY` with the public key.
3. In Supabase, open **Edge Functions → Deploy a new function → Via editor**. Name it `send-reminders`. Add two files, pasting [index.ts](../supabase/functions/send-reminders/index.ts) and [webpush.ts](../supabase/functions/send-reminders/webpush.ts). Deploy. In the function's settings, turn **Verify JWT** off: it has its own secret instead.
4. In **Edge Functions → Secrets**, add:
   - `VAPID_PUBLIC_KEY`: the public key
   - `VAPID_PRIVATE_JWK`: the private key, the whole `{…}` line
   - `VAPID_SUBJECT`: `mailto:` followed by your email
   - `CRON_SECRET`: any long phrase you make up
5. In **Database → Extensions**, turn on `pg_cron` and `pg_net`. Then in **SQL Editor**, run this, with your project's address and your CRON_SECRET filled in:
   ```sql
   select cron.schedule('daybook-reminders', '*/5 * * * *', $$
     select net.http_post(
       url := 'https://YOUR-PROJECT.supabase.co/functions/v1/send-reminders',
       headers := '{"x-cron-secret": "YOUR-CRON-SECRET"}'::jsonb
     ) $$);
   ```
6. Ask me to put the app live again so it picks up the public key. Then on your phone: **Settings → Morning reminder**, choose a time, and tap **Turn on**.

The reminder comes once a day at your time, and never more than two hours late. If your phone stops accepting it (for example, you delete the app), the server forgets that phone.
