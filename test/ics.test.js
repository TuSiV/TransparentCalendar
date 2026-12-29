const test = require("node:test");
const assert = require("node:assert/strict");
const { getEvents } = require("../src/ics");
const { gridRange } = require("../src/renderer/calendar-view");
const sample = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:meeting\r\nDTSTART:20261019T090000Z\r\nDTEND:20261019T100000Z\r\nSUMMARY:Meeting\r\nEND:VEVENT\r\nEND:VCALENDAR`;
test("ICS accepts IPC ISO strings, validates calendars and stable occurrence IDs", async () => {
  const original = global.fetch;
  try {
    global.fetch = async (url) => {
      assert.equal(url, "https://example.com/a.ics");
      return { ok: true, text: async () => sample };
    };
    const first = await getEvents(
      "webcal://example.com/a.ics",
      "2026-10-01T00:00:00Z",
      "2026-11-01T00:00:00Z",
    );
    const second = await getEvents(
      "webcal://example.com/a.ics",
      new Date("2026-10-01"),
      new Date("2026-11-01"),
    );
    assert.equal(first.length, 1);
    assert.equal(first[0].subject, "Meeting");
    assert.equal(first[0].id, second[0].id);
    global.fetch = async () => ({
      ok: true,
      text: async () => "<html>login</html>",
    });
    await assert.rejects(
      () => getEvents("https://example.com/a.ics", new Date(), new Date()),
      /./,
    );
  } finally {
    global.fetch = original;
  }
});
test("recurrence COUNT remains anchored to original DTSTART and exceptions replace originals", async () => {
  const original = global.fetch;
  try {
    const recurring = sample.replace(
      "SUMMARY:Meeting",
      "RRULE:FREQ=DAILY;COUNT=2\r\nSUMMARY:Meeting",
    );
    global.fetch = async () => ({ ok: true, text: async () => recurring });
    assert.equal(
      (await getEvents("https://example.com", "2026-10-22", "2026-11-01"))
        .length,
      0,
    );
    const moved = recurring.replace(
      "END:VCALENDAR",
      `BEGIN:VEVENT\r\nUID:meeting\r\nRECURRENCE-ID:20261020T090000Z\r\nDTSTART:20261022T110000Z\r\nDTEND:20261022T120000Z\r\nSUMMARY:Moved\r\nEND:VEVENT\r\nEND:VCALENDAR`,
    );
    global.fetch = async () => ({ ok: true, text: async () => moved });
    const events = await getEvents(
      "https://example.com",
      "2026-10-19",
      "2026-10-25",
    );
    assert.deepEqual(
      events.map((e) => e.subject),
      ["Meeting", "Moved"],
    );
    assert.equal(events[1].start, "2026-10-22T11:00:00.000Z");
  } finally {
    global.fetch = original;
  }
});

function useCalendar(t, zone, events) {
  const originalZone = process.env.TZ;
  const originalFetch = global.fetch;
  t.after(() => {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
    global.fetch = originalFetch;
  });
  process.env.TZ = zone;
  const calendar = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    ...events.flatMap(([uid, ...lines]) => [
      "BEGIN:VEVENT",
      "UID:" + uid,
      "SUMMARY:" + uid,
      ...lines,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ].join("\r\n");
  global.fetch = async () => ({ ok: true, text: async () => calendar });
  const { start, end } = gridRange(new Date(2026, 9, 19), "week", 1);
  return getEvents(
    "https://example.com/week.ics",
    start.toISOString(),
    end.toISOString(),
  );
}

test("week includes Sunday evening floating recurrences in Shanghai", async (t) => {
  const events = await useCalendar(t, "Asia/Shanghai", [
    [
      "class",
      "DTSTART:20261018T200000",
      "DTEND:20261018T210000",
      "RRULE:FREQ=WEEKLY;COUNT=2",
    ],
    ["next week", "DTSTART:20261025T200000Z"],
    ["previous day", "DTSTART;VALUE=DATE:20261018"],
  ]);
  assert.deepEqual(events.map((event) => event.subject), ["class"]);
  assert.equal(events[0].start, "2026-10-25T12:00:00.000Z");
});

test("week includes local Monday morning but excludes the next Monday in New York", async (t) => {
  const events = await useCalendar(t, "America/New_York", [
    ["midnight", "DTSTART:20261019T000000"],
    ["meeting", "DTSTART:20261019T003000", "DTEND:20261019T013000"],
    ["next Monday", "DTSTART;VALUE=DATE:20261026"],
  ]);
  assert.deepEqual(events.map((event) => event.subject), [
    "midnight",
    "meeting",
  ]);
  assert.equal(events[1].start, "2026-10-19T04:30:00.000Z");
});

test("week range keeps the last second before the millisecond cutoff", async (t) => {
  const events = await useCalendar(t, "UTC", [
    ["ends at start", "DTSTART:20261018T235500Z", "DTEND:20261019T000000Z"],
    ["last second", "DTSTART:20261025T235959Z"],
    ["next week", "DTSTART:20261026T000000Z"],
  ]);
  assert.deepEqual(events.map((event) => event.subject), ["last second"]);
});
