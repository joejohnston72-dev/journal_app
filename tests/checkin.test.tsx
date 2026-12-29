import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BREATHS, QUESTIONS, breathMs, goalFor, phaseAt, recommend, saveCheckIn, savedCheckIn, type CheckIn } from '../src/session/recommend';
import { afterWriting, nextStage, stageBar, stagesFor } from '../src/session/plan';
import { lastPractice, startMorning, updateMorning } from '../src/session/record';
import { MemoryLibraryRemote, pushLibrary, restoreLibrary, SYNCED_SETTINGS } from '../src/sync/library';
import { greeting } from '../src/ui/timeOfDay';
import { Meditate } from '../src/ui/session/Meditate';
import { freshDb, MemoryStorage } from './helpers';

const C = (feel: CheckIn['feel'], attention: CheckIn['attention'], want: CheckIn['want']): CheckIn => ({ feel, attention, want });

describe('MED-1 check-in: which practice for right now', () => {
  it('trains the opposite of where attention is stuck', () => {
    expect(recommend(C('wired', 'inside', 'calm'))).toMatchObject({ id: 'long-exhale', focus: 'outward' });
    expect(recommend(C('wired', 'outside', 'calm'))).toMatchObject({ id: 'long-exhale', focus: 'inward' });
    expect(recommend(C('wired', 'unsure', 'calm'))).toMatchObject({ focus: 'test' });
    expect(recommend(C('steady', 'outside', 'focus'))).toMatchObject({ id: 'box', focus: 'inward' });
  });

  it('long exhale calms, strong inhale wakes (cyclic offered, never default), box focuses, body scan rests', () => {
    expect(recommend(C(null, null, 'calm')).breath).toBe('long-exhale');
    expect(recommend(C(null, null, 'energy'))).toMatchObject({ breath: 'strong-inhale', stronger: 'cyclic' });
    expect(recommend(C(null, null, 'focus')).breath).toBe('box');
    expect(recommend(C(null, null, 'rest'))).toMatchObject({ id: 'body-scan', breath: null });
    expect(recommend(C('scattered', 'inside', 'focus')).id).toBe('count');
  });

  it('with no goal picked, guesses from how you feel', () => {
    expect(goalFor(C('flat', null, null))).toBe('energy');
    expect(goalFor(C('steady', null, null))).toBe('focus');
    expect(goalFor(C('wired', null, null))).toBe('calm');
    expect(goalFor(C(null, null, null))).toBe('calm');
  });

  it('every combination, including skipped questions, gives a practice with how to sit', () => {
    const opts = QUESTIONS.map((q) => [null, ...q.options.map((o) => o.id)]);
    for (const f of opts[0]!) for (const a of opts[1]!) for (const w of opts[2]!) {
      const p = recommend({ feel: f, attention: a, want: w } as CheckIn);
      expect(p.sit.length).toBeGreaterThan(10);
      if (p.breath) expect(BREATHS[p.breath]).toBeDefined();
    }
  });

  it('every question says how to tell (owner, 17 Dec 2026)', () => {
    for (const q of QUESTIONS) expect(q.hint.length).toBeGreaterThan(20);
  });

  it('every breath has how-to instructions; the gentle ones take about 2 minutes; cyclic carries a safety line', () => {
    for (const b of Object.values(BREATHS)) {
      expect(b.how.length).toBeGreaterThan(20);
      if (b.id !== 'cyclic') expect(breathMs(b) / 1000).toBeGreaterThanOrEqual(110), expect(breathMs(b) / 1000).toBeLessThanOrEqual(130);
    }
    expect(BREATHS.cyclic.caution).toMatch(/never in water or driving/);
  });

  it('the breath guide follows the clock: in 4, hold 2, out 7, then round 2', () => {
    const b = BREATHS['long-exhale'];
    expect(phaseAt(b, 0)).toMatchObject({ phase: { cue: 'In', to: 1 }, round: 1 });
    expect(phaseAt(b, 4_500).phase.cue).toBe('Hold');
    expect(phaseAt(b, 7_000)).toMatchObject({ phase: { cue: 'Out', to: 0 } });
    expect(phaseAt(b, 13_000)).toMatchObject({ phase: { cue: 'In' }, round: 2 });
    expect(phaseAt(b, breathMs(b)).done).toBe(true);
  });

  it('remembers the last check-in and ignores junk', () => {
    const s = new MemoryStorage();
    expect(savedCheckIn(s)).toEqual(C(null, null, null));
    saveCheckIn(C('flat', 'outside', 'energy'), s);
    expect(savedCheckIn(s)).toEqual(C('flat', 'outside', 'energy'));
    s.setItem('daybook.checkIn', '{"feel":"angry","want":"rest"}');
    expect(savedCheckIn(s)).toEqual(C(null, null, 'rest'));
    s.setItem('daybook.checkIn', 'not json');
    expect(savedCheckIn(s)).toEqual(C(null, null, null));
  });

  it('Meditate opens on the check-in: three questions with hints, a recommendation, the length chips', () => {
    const html = renderToStaticMarkup(<Meditate onProgress={() => {}} onDone={() => {}} />);
    for (const q of QUESTIONS) {
      expect(html).toContain(q.label);
      expect(html).toContain(q.hint.replace(/'/g, '&#x27;'));
    }
    expect(html).toContain('Try this');
    expect(html).toContain('How long to sit?');
    expect(html).toContain('>Continue<');
  });
});

describe('two paths from Home (owner, 17 Dec 2026)', () => {
  it('Meditate first sits, then writes; Close is always last', () => {
    expect(stagesFor('meditate')).toEqual(['meditate', 'prompt', 'write', 'reflect', 'close']);
    expect(stagesFor('journal')).toEqual(['prompt', 'write', 'reflect', 'meditate', 'close']);
    expect(nextStage('meditate', 'meditate')).toBe('prompt');
    expect(nextStage('reflect', 'meditate')).toBe('close');
    expect(nextStage('meditate')).toBe('close');
    expect(afterWriting('meditate')).toBe('close');
    expect(afterWriting('journal')).toBe('meditate');
    expect(stageBar('prompt', 0.5, 'meditate').map((s) => s.fill)).toEqual([1, 0.5, 0, 0, 0]);
  });

  it('Home offers both paths and no longer holds to begin', () => {
    const src = readFileSync(new URL('../src/ui/Today.tsx', import.meta.url), 'utf8');
    expect(src).toContain('Meditate first');
    expect(src).toContain('Journal first');
    expect(src).not.toContain('<HoldToBegin');
  });

  it('the greeting follows the clock', () => {
    expect(greeting(new Date(2026, 11, 17, 7))).toBe('Good morning.');
    expect(greeting(new Date(2026, 11, 17, 14))).toBe('Good afternoon.');
    expect(greeting(new Date(2026, 11, 17, 19))).toBe('Good evening.');
    expect(greeting(new Date(2026, 11, 17, 2))).toBe('Still up?');
  });
});

describe('check-ins and ratings are kept and restore on sign-in (DATA-3)', () => {
  it('a Meditate-first session records its path, check-in, practice, breath and rating', async () => {
    const db = freshDb();
    const s = await startMorning(db, { promptId: null, length: 20, first: 'meditate' }, new Date(2026, 11, 17, 7).getTime());
    expect(await db.sessions.get(s.id)).toMatchObject({ stage: 'meditate', firstPath: 'meditate' });
    await updateMorning(db, s.id, { sitSeconds: 600, checkIn: C('wired', 'inside', 'calm'), practice: 'long-exhale', breathId: 'long-exhale', breathSeconds: 117, sitRating: 'better' });
    expect(await lastPractice(db)).toBe('Long exhale · 10 min');

    const settings = new MemoryStorage();
    saveCheckIn(C('wired', 'inside', 'calm'), settings);
    const cloud = new MemoryLibraryRemote();
    await pushLibrary(db, cloud, settings);

    const phone = freshDb();
    const fresh = new MemoryStorage();
    await restoreLibrary(phone, cloud, fresh);
    expect(await phone.sessions.get(s.id)).toMatchObject({ firstPath: 'meditate', checkIn: C('wired', 'inside', 'calm'), practice: 'long-exhale', breathSeconds: 117, sitRating: 'better' });
    expect(savedCheckIn(fresh)).toEqual(C('wired', 'inside', 'calm'));
    expect(SYNCED_SETTINGS).toContain('daybook.checkIn');
  });

  it('a Journal-first session starts at the prompt, as before', async () => {
    const db = freshDb();
    const s = await startMorning(db, { promptId: null, length: 20 });
    expect(await db.sessions.get(s.id)).toMatchObject({ stage: 'prompt', firstPath: 'journal' });
    expect(await lastPractice(db)).toBeNull();
  });
});
