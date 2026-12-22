import { describe, expect, it } from 'vitest';
import {
  addDays,
  addScheduleTemplate,
  addStarterProjects,
  blankProject,
  completeQuest,
  createEvent,
  createProject,
  createProjectItem,
  createQuest,
  dayLoad,
  deleteEvent,
  deleteProject,
  deleteQuest,
  exportIcs,
  findConflicts,
  IcsFormatError,
  itemColumn,
  occurrencesInRange,
  occursOn,
  parseIcs,
  projectProgress,
  readRepoInfo,
  releaseProject,
  repoSlug,
  SCHEDULE_TEMPLATE_SIZE,
  skipOccurrence,
  STARTER_PROJECTS,
  startOfWeek,
  updateEvent,
  updateProject,
  updateProjectItem,
  weekdayOf,
  type CalendarEventInput,
} from '../src';
import { freshProfile, questInput, T0 } from './helpers';

const MONDAY = '2026-03-09';

function eventInput(overrides: Partial<CalendarEventInput> = {}): CalendarEventInput {
  return {
    title: 'SAT practice',
    notes: '',
    category: 'study',
    date: MONDAY,
    allDay: false,
    startTime: '18:30',
    endTime: '19:30',
    repeat: 'none',
    days: [],
    until: null,
    questId: null,
    ...overrides,
  };
}

describe('calendar days', () => {
  it('does day arithmetic across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(weekdayOf(MONDAY)).toBe(1);
    expect(weekdayOf('2026-03-15')).toBe(7);
    expect(startOfWeek('2026-03-15')).toBe(MONDAY);
  });
});

describe('calendar events', () => {
  it('rejects a timed event that ends before it starts or has no times', async () => {
    const storage = await freshProfile();
    await expect(
      createEvent(storage, eventInput({ startTime: '19:00', endTime: '18:00' }), T0),
    ).rejects.toThrow();
    await expect(createEvent(storage, eventInput({ startTime: null }), T0)).rejects.toThrow();
    await expect(createEvent(storage, eventInput({ date: '2026-02-30' }), T0)).rejects.toThrow();
    expect(await storage.getAll('calendarEvents')).toHaveLength(0);
  });

  it('expands daily and weekly repeats, honours the end date and skipped days', async () => {
    const storage = await freshProfile();
    const karate = await createEvent(
      storage,
      eventInput({
        title: 'Karate',
        category: 'training',
        startTime: '20:00',
        endTime: '22:00',
        repeat: 'weekly',
        days: [5, 1, 3, 3],
        until: '2026-03-20',
      }),
      T0,
    );
    expect(karate.days).toEqual([1, 3, 5]);

    const week = occurrencesInRange([karate], MONDAY, '2026-03-15').map((item) => item.date);
    expect(week).toEqual(['2026-03-09', '2026-03-11', '2026-03-13']);
    expect(occursOn(karate, '2026-03-20')).toBe(true);
    expect(occursOn(karate, '2026-03-23')).toBe(false); // after `until`
    expect(occursOn(karate, '2026-03-06')).toBe(false); // before the first day

    const skipped = await skipOccurrence(storage, karate.id, '2026-03-11', T0);
    expect(occursOn(skipped, '2026-03-11')).toBe(false);
    expect(occursOn(skipped, '2026-03-13')).toBe(true);

    const daily = await createEvent(storage, eventInput({ repeat: 'daily', days: [2] }), T0);
    expect(daily.days).toEqual([]);
    expect(occurrencesInRange([daily], MONDAY, '2026-03-15')).toHaveLength(7);
  });

  it('repeats weekly on the starting weekday when no days are chosen', async () => {
    const storage = await freshProfile();
    const event = await createEvent(storage, eventInput({ repeat: 'weekly', days: [] }), T0);
    expect(event.days).toEqual([1]);
  });

  it('updates and deletes', async () => {
    const storage = await freshProfile();
    const event = await createEvent(storage, eventInput(), T0);
    const moved = await updateEvent(
      storage,
      event.id,
      eventInput({ allDay: true, title: 'Olympiad' }),
      T0,
    );
    expect(moved).toMatchObject({
      title: 'Olympiad',
      allDay: true,
      startTime: null,
      endTime: null,
    });
    await deleteEvent(storage, event.id);
    expect(await storage.getAll('calendarEvents')).toHaveLength(0);
  });

  it('measures how busy a day is and what stays free', async () => {
    const storage = await freshProfile();
    await addScheduleTemplate(storage, 'ru', MONDAY, T0);
    const events = await storage.getAll('calendarEvents');
    const monday = dayLoad(occurrencesInRange(events, MONDAY, MONDAY));
    // 06:30–18:00 school with the commute, 20:00–22:00 karate; the waking day is 06:00–23:00.
    expect(monday.busyMinutes).toBe(11.5 * 60 + 120);
    expect(monday.freeMinutes).toBe(17 * 60 - monday.busyMinutes);
    expect(monday.freeSlots).toEqual([
      { start: 6 * 60, end: 6 * 60 + 30 },
      { start: 18 * 60, end: 20 * 60 },
      { start: 22 * 60, end: 23 * 60 },
    ]);
    // Saturday is left open; Sunday has only an all-day family entry, which takes no hours.
    expect(dayLoad(occurrencesInRange(events, '2026-03-14', '2026-03-14')).busyMinutes).toBe(0);
    const sunday = occurrencesInRange(events, '2026-03-15', '2026-03-15');
    expect(sunday).toHaveLength(1);
    expect(dayLoad(sunday).busyMinutes).toBe(0);
  });

  it('counts overlapping events once', async () => {
    const storage = await freshProfile();
    const a = await createEvent(storage, eventInput({ startTime: '10:00', endTime: '12:00' }), T0);
    const b = await createEvent(storage, eventInput({ startTime: '11:00', endTime: '13:00' }), T0);
    expect(dayLoad(occurrencesInRange([a, b], MONDAY, MONDAY)).busyMinutes).toBe(180);
  });

  it('adds the routine from the brief once', async () => {
    const storage = await freshProfile();
    expect(await addScheduleTemplate(storage, 'ru', MONDAY, T0)).toBe(SCHEDULE_TEMPLATE_SIZE);
    expect(await addScheduleTemplate(storage, 'en', MONDAY, T0)).toBe(0);
    const events = await storage.getAll('calendarEvents');
    expect(events.find((event) => event.id === 'schedule-karate')).toMatchObject({
      title: 'Каратэ',
      days: [1, 3, 5],
      startTime: '20:00',
      endTime: '22:00',
    });
    expect(events.find((event) => event.id === 'schedule-school')).toMatchObject({
      days: [1, 2, 3, 4, 5],
      startTime: '07:30',
      endTime: '17:00',
    });
  });

  it('finds clashes with the routine, also for repeating candidates', async () => {
    const storage = await freshProfile();
    await addScheduleTemplate(storage, 'ru', MONDAY, T0);
    const events = await storage.getAll('calendarEvents');
    expect(findConflicts(events, eventInput({ startTime: '18:15', endTime: '19:45' }))).toEqual([]);
    const clash = findConflicts(events, eventInput({ startTime: '21:00', endTime: '22:30' }));
    expect(clash.map((item) => item.event.id)).toEqual(['schedule-karate']);
    // Starts on a free Saturday but repeats daily, so it meets school on Monday.
    const repeating = findConflicts(
      events,
      eventInput({ date: '2026-03-14', startTime: '08:00', endTime: '09:00', repeat: 'daily' }),
    );
    expect(repeating.map((item) => item.event.id)).toEqual(['schedule-school']);
    // An event does not clash with itself while being edited.
    expect(
      findConflicts(
        events,
        eventInput({ startTime: '20:00', endTime: '22:00' }),
        'schedule-karate',
      ),
    ).toEqual([]);
  });

  it('keeps a time block when its quest is deleted', async () => {
    const storage = await freshProfile();
    const quest = await createQuest(storage, questInput(), T0);
    const block = await createEvent(storage, eventInput({ questId: quest.id }), T0);
    await deleteQuest(storage, quest.id);
    expect(await storage.get('calendarEvents', block.id)).toMatchObject({ questId: null });
  });
});

describe('iCalendar', () => {
  it('round-trips events through export and import', async () => {
    const storage = await freshProfile();
    await addScheduleTemplate(storage, 'ru', MONDAY, T0);
    await createEvent(
      storage,
      eventInput({ title: 'Экзамен; часть 1, устно', notes: 'Взять паспорт\nи ручку' }),
      T0,
    );
    const skipped = await skipOccurrence(storage, 'schedule-karate', '2026-03-11', T0);
    expect(skipped.skipDates).toEqual(['2026-03-11']);

    const text = exportIcs(await storage.getAll('calendarEvents'), 'Asia/Tashkent', T0);
    expect(text).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR');
    expect(text).toContain('DTSTART;TZID=Asia/Tashkent:20260309T200000');
    expect(text.split('\r\n').every((line) => line.length <= 75)).toBe(true);

    const parsed = parseIcs(text, 'Asia/Tashkent');
    expect(parsed.skipped).toBe(0);
    expect(parsed.events).toHaveLength(SCHEDULE_TEMPLATE_SIZE + 1);
    expect(parsed.events.find((event) => event.title === 'Каратэ')).toMatchObject({
      repeat: 'weekly',
      days: [1, 3, 5],
      startTime: '20:00',
      endTime: '22:00',
    });
    expect(parsed.events.find((event) => event.title.startsWith('Экзамен'))).toMatchObject({
      title: 'Экзамен; часть 1, устно',
      notes: 'Взять паспорт\nи ручку',
    });
    expect(parsed.events.find((event) => event.allDay)).toMatchObject({
      repeat: 'weekly',
      days: [7],
    });
  });

  it('reads UTC times in the local time zone and simplifies unsupported repeats', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'DTSTART:20260310T150000Z',
      'DTEND:20260310T160000Z',
      'SUMMARY:Webinar',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20260501',
      'RRULE:FREQ=YEARLY',
      'SUMMARY:Holiday',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'DTSTART:20260311T233000',
      'DTEND:20260312T003000',
      'SUMMARY:Night',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'SUMMARY:No start',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const parsed = parseIcs(text, 'Asia/Tashkent');
    expect(parsed.events.map((event) => event.title)).toEqual(['Webinar', 'Holiday', 'Night']);
    expect(parsed.events[0]).toMatchObject({
      date: '2026-03-10',
      startTime: '20:00',
      endTime: '21:00',
    });
    expect(parsed.events[1]).toMatchObject({ allDay: true, repeat: 'none' });
    expect(parsed.events[2]).toMatchObject({ startTime: '23:30', endTime: '23:59' });
    expect(parsed).toMatchObject({ skipped: 1, simplified: 1 });
  });

  it('refuses files that are not calendars or are too large', () => {
    expect(() => parseIcs('<html>hello</html>', 'UTC')).toThrow(IcsFormatError);
    expect(() => parseIcs(`BEGIN:VCALENDAR${' '.repeat(2_000_001)}`, 'UTC')).toThrow(
      IcsFormatError,
    );
  });

  it('never trusts field contents', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'DTSTART:20260310T100000',
      `SUMMARY:${'x'.repeat(500)}`,
      'DESCRIPTION:<script>alert(1)</script>',
      'RRULE:FREQ=WEEKLY;BYDAY=XX,MO,__proto__',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n');
    const [event] = parseIcs(text, 'UTC').events;
    expect(event?.title).toHaveLength(120);
    expect(event?.days).toEqual([1]);
    expect(event?.notes).toBe('<script>alert(1)</script>'); // kept as plain text, never rendered as HTML
  });
});

describe('projects', () => {
  it('adds the projects from the brief once, names only', async () => {
    const storage = await freshProfile();
    expect(await addStarterProjects(storage, T0)).toBe(STARTER_PROJECTS.length);
    expect(await addStarterProjects(storage, T0)).toBe(0);
    const projects = await storage.getAll('projects');
    expect(projects.map((project) => project.name).sort()).toEqual([...STARTER_PROJECTS].sort());
    expect(projects.every((project) => project.description === '' && project.repoUrl === '')).toBe(
      true,
    );
  });

  it('validates the repository address', async () => {
    const storage = await freshProfile();
    await expect(
      createProject(storage, { ...blankProject('X'), repoUrl: 'javascript:alert(1)' }, T0),
    ).rejects.toThrow();
    await expect(
      createProject(storage, { ...blankProject('X'), repoUrl: 'https://evil.example/a/b' }, T0),
    ).rejects.toThrow();
    const project = await createProject(
      storage,
      { ...blankProject('SYSTEM'), repoUrl: 'https://github.com/Bahrom787/upgrademyself' },
      T0,
    );
    expect(repoSlug(project.repoUrl)).toBe('Bahrom787/upgrademyself');
    expect(repoSlug('https://github.com/a/b.git')).toBe('a/b');
    expect(repoSlug('https://github.com/a')).toBeNull();
  });

  it('tracks progress over the board and milestones; a finished quest finishes its item', async () => {
    const storage = await freshProfile();
    const project = await createProject(
      storage,
      {
        ...blankProject('AETHER Browser'),
        milestones: [
          { id: 'm1', title: 'Tabs', done: true },
          { id: 'm2', title: 'Sync', done: false },
        ],
        releaseChecklist: [{ id: 'c1', title: 'Tests pass', done: false }],
      },
      T0,
    );
    const feature = await createProjectItem(
      storage,
      {
        projectId: project.id,
        kind: 'feature',
        title: 'Reader mode',
        description: '',
        column: 'todo',
        priority: 'medium',
        version: '0.2.0',
      },
      T0,
    );
    const bug = await createProjectItem(
      storage,
      {
        projectId: project.id,
        kind: 'bug',
        title: 'Crash on resize',
        description: '',
        column: 'doing',
        priority: 'high',
        version: '',
      },
      T0,
    );
    const quest = await createQuest(storage, questInput({ projectId: project.id }), T0);
    await updateProjectItem(storage, bug.id, { questId: quest.id }, T0);

    const read = async () =>
      projectProgress(
        (await storage.get('projects', project.id))!,
        await storage.getAll('projectItems'),
        await storage.getAll('quests'),
      );
    expect(await read()).toMatchObject({ done: 1, total: 4, openBugs: 1, readyToRelease: false });

    await completeQuest(storage, quest.id, T0);
    const items = await storage.getAll('projectItems');
    const quests = await storage.getAll('quests');
    expect(
      itemColumn(
        items.find((item) => item.id === bug.id)!,
        quests,
      ),
    ).toBe('done');
    expect(
      itemColumn(
        items.find((item) => item.id === feature.id)!,
        quests,
      ),
    ).toBe('todo');
    expect(await read()).toMatchObject({ done: 2, total: 4, openBugs: 0 });

    await expect(
      createProjectItem(storage, { ...feature, projectId: 'missing' }, T0),
    ).rejects.toThrow();
  });

  it('records a release and resets the checklist', async () => {
    const storage = await freshProfile();
    const project = await createProject(
      storage,
      {
        ...blankProject('SYSTEM'),
        releaseChecklist: [{ id: 'c1', title: 'Tests pass', done: true }],
      },
      T0,
    );
    const released = await releaseProject(
      storage,
      project.id,
      { version: '0.4.0', date: '2026-03-10', notes: 'Habits' },
      T0,
    );
    expect(released.version).toBe('0.4.0');
    expect(released.releases).toHaveLength(1);
    expect(released.releaseChecklist[0]?.done).toBe(false);
  });

  it('drops the repository snapshot when the address changes', async () => {
    const storage = await freshProfile();
    const project = await createProject(
      storage,
      { ...blankProject('SYSTEM'), repoUrl: 'https://github.com/a/b' },
      T0,
    );
    const info = readRepoInfo({ full_name: 'a/b', open_issues_count: 3, stargazers_count: 7 }, T0);
    await updateProject(storage, project.id, { repoInfo: info }, T0);
    const moved = await updateProject(
      storage,
      project.id,
      { repoUrl: 'https://github.com/a/c' },
      T0,
    );
    expect(moved.repoInfo).toBeNull();
  });

  it('reads only known fields from a repository answer', () => {
    expect(readRepoInfo(null, T0)).toBeNull();
    expect(readRepoInfo({ message: 'Not Found' }, T0)).toBeNull();
    const info = readRepoInfo(
      {
        full_name: 'a/b',
        description: 'x'.repeat(900),
        open_issues_count: '5',
        stargazers_count: -2,
        pushed_at: 'yesterday',
        default_branch: 'main',
        extra: { run: 'rm -rf' },
      },
      T0,
    );
    expect(info).toMatchObject({ openIssues: 0, stars: 0, pushedAt: null, defaultBranch: 'main' });
    expect(info?.description).toHaveLength(500);
    expect(info && 'extra' in info).toBe(false);
  });

  it('deleting a project removes its board and unlinks its quests', async () => {
    const storage = await freshProfile();
    const project = await createProject(storage, blankProject('Portfolio'), T0);
    await createProjectItem(
      storage,
      {
        projectId: project.id,
        kind: 'task',
        title: 'Landing',
        description: '',
        column: 'backlog',
        priority: 'low',
        version: '',
      },
      T0,
    );
    const quest = await createQuest(storage, questInput({ projectId: project.id }), T0);
    await completeQuest(storage, quest.id, T0);
    await deleteProject(storage, project.id, T0);
    expect(await storage.getAll('projects')).toHaveLength(0);
    expect(await storage.getAll('projectItems')).toHaveLength(0);
    expect(await storage.get('quests', quest.id)).toMatchObject({ projectId: null });
    expect((await storage.get('characters', 'player'))?.totalXp).toBe(80);
  });
});
