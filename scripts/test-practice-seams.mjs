// Unit tests for the practice seams extracted from index.html.
// Run: node scripts/test-practice-seams.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "index.html"), "utf8");
const bundle = html.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/)[1];
const start = bundle.indexOf("function thamtoeSessionPayload(");
const end = bundle.indexOf("function Pa(){", start);
if (start < 0 || end < 0) {
  console.error("FAIL: practice seams not found in index.html");
  process.exit(1);
}
const snippet = bundle.slice(start, end);
const context = vm.createContext({ console });
vm.runInContext(snippet, context);

let failed = false;
function check(name, condition) {
  if (condition) {
    console.log(`PASS: ${name}`);
  } else {
    failed = true;
    console.error(`FAIL: ${name}`);
  }
}

const FIXED = "2026-11-24T07:30:00.000Z";

{
  const p = context.thamtoeSessionPayload("chant", 7.9, "set-1", FIXED);
  check("chant payload has the right type", p.value.type === "chant");
  check("chant payload has the right title", p.value.title === "สวดมนต์");
  check("minutes are floored", p.value.minutes === 7);
  check("date is recorded", p.value.date === FIXED);
  check(
    "key is stable for the unit",
    p.idempotency_key === "thamtoe-chant-set-1"
  );
}
{
  const p = context.thamtoeSessionPayload("meditation", 10, "med-1", FIXED);
  check("meditation payload has the right type", p.value.type === "meditation");
  check("meditation payload has the right title", p.value.title === "นั่งสมาธิ");
  check(
    "meditation key is namespaced",
    p.idempotency_key === "thamtoe-meditation-med-1"
  );
}
{
  const end = Date.parse(FIXED);
  const m = context.thamtoeChantMinutes(end - 125000, end);
  check("chant minutes come from elapsed time", m === 2);
  check(
    "partial minutes are floored",
    context.thamtoeChantMinutes(end - 65000, end) === 1
  );
  check(
    "a missing start counts as one minute",
    context.thamtoeChantMinutes(null, end) === 1
  );
  check(
    "reversed timestamps are clamped",
    context.thamtoeChantMinutes(end, end - 1000) === 1
  );
  check("there is no separate metta session type", !/\bmetta:/.test(snippet));
}
{
  const p = context.thamtoeSessionPayload("chant", 0.4, "tiny", FIXED);
  check("minutes are at least one", p.value.minutes === 1);
}
{
  const a = context.thamtoeSessionPayload("chant", 5, "same", FIXED);
  const b = context.thamtoeSessionPayload("chant", 5, "same", FIXED);
  const c = context.thamtoeSessionPayload("chant", 5, "other", FIXED);
  check(
    "same unit yields the same key",
    a.idempotency_key === b.idempotency_key
  );
  check(
    "different units yield different keys",
    a.idempotency_key !== c.idempotency_key
  );
}
{
  const set = { ids: ["namo", "buddha", "metta-self", "kruad"] };
  const t = context.thamtoeMettaTarget(set);
  check(
    "keeps the active set ids",
    JSON.stringify(t.ids) === JSON.stringify(set.ids)
  );
  check("opens the set at the metta chant", t.index === 2);
}
{
  const t = context.thamtoeMettaTarget({ ids: ["namo", "buddha"] });
  check(
    "falls back to a metta-only set",
    JSON.stringify(t.ids) === '["metta"]'
  );
  check("fallback opens at index zero", t.index === 0);
}
{
  const t = context.thamtoeMettaTarget(null);
  check(
    "handles a missing set",
    JSON.stringify(t) === '{"ids":["metta"],"index":0}'
  );
}

function practiceDays(count, start = "2026-11-01T00:00:00.000Z") {
  return Array.from({ length: count }, (_, i) => ({
    value: {
      date: new Date(Date.parse(start) + i * 86400000).toISOString(),
      minutes: 1,
      type: "chant",
    },
  }));
}

{
  const m = context.thamtoeLatestMilestone(practiceDays(7));
  check("streak 7 unlocks streak-7", m === "streak-7");
}
{
  const m = context.thamtoeLatestMilestone(practiceDays(30));
  check("streak 30 unlocks streak-30", m === "streak-30");
}
{
  const m = context.thamtoeLatestMilestone(
    Array.from({ length: 100 }, () => practiceDays(1)[0])
  );
  check("100 sessions unlock sessions-100", m === "sessions-100");
}
{
  const records = [
    ...Array.from({ length: 100 }, () => practiceDays(1)[0]),
    ...practiceDays(7, "2026-11-20T00:00:00.000Z"),
  ];
  const m = context.thamtoeLatestMilestone(records);
  check("latest milestone is chosen by date", m === "streak-7");
}
{
  const m = context.thamtoeLatestMilestone([]);
  check("no records means no milestone", m === "");
}

// --- current streak -------------------------------------------------------
function recordAt(year, month, day, hour = 9, minute = 0) {
  return {
    value: {
      date: new Date(year, month - 1, day, hour, minute).toISOString(),
      minutes: 1,
      type: "chant",
    },
  };
}
function streakOn(records, year, month, day) {
  return context.thamtoeCurrentStreak(
    records,
    new Date(year, month - 1, day, 10)
  );
}

{
  check(
    "today only counts as 1",
    streakOn([recordAt(2026, 12, 2)], 2026, 12, 2) === 1
  );
  check(
    "today and yesterday count as 2",
    streakOn([recordAt(2026, 12, 2), recordAt(2026, 12, 1)], 2026, 12, 2) === 2
  );
  check(
    "yesterday keeps the streak alive before practising today",
    streakOn([recordAt(2026, 12, 1), recordAt(2026, 11, 30)], 2026, 12, 2) === 2
  );
  check(
    "a missed day breaks the streak",
    streakOn([recordAt(2026, 11, 30)], 2026, 12, 2) === 0
  );
  check(
    "today plus a gap day only counts as 1",
    streakOn([recordAt(2026, 12, 2), recordAt(2026, 11, 30)], 2026, 12, 2) === 1
  );
  check(
    "multiple sessions on one day count once",
    streakOn(
      [recordAt(2026, 12, 2, 6), recordAt(2026, 12, 2, 21)],
      2026,
      12,
      2
    ) === 1
  );
  check(
    "invalid dates are ignored",
    streakOn(
      [{ value: { date: "not-a-date" } }, recordAt(2026, 12, 2)],
      2026,
      12,
      2
    ) === 1
  );
  check(
    "future records do not count yet",
    streakOn([recordAt(2026, 12, 3)], 2026, 12, 2) === 0
  );
  check(
    "streak crosses month and year boundaries",
    streakOn([recordAt(2026, 12, 31), recordAt(2027, 1, 1)], 2027, 1, 1) === 2
  );
  check(
    "date-only records are read as local days",
    streakOn([{ value: { date: "2026-12-02" } }], 2026, 12, 2) === 1
  );
}

{
  // Sessions on consecutive days but far apart in clock time (00:30 then 23:00)
  // used to reset the milestone streak because the gap exceeded 24 hours.
  const alternating = Array.from({ length: 7 }, (_, i) =>
    recordAt(2026, 11, 1 + i, i % 2 === 0 ? 0 : 23, i % 2 === 0 ? 30 : 0)
  );
  check(
    "consecutive days unlock streak-7 regardless of session time",
    context.thamtoeLatestMilestone(alternating) === "streak-7"
  );
  const sixDays = alternating.slice(0, 6);
  check(
    "six consecutive days do not unlock streak-7",
    context.thamtoeLatestMilestone(sixDays) === ""
  );
}

{
  const alternating30 = Array.from({ length: 30 }, (_, i) =>
    recordAt(2026, 10, 1 + i, i % 2 === 0 ? 0 : 23, i % 2 === 0 ? 30 : 0)
  );
  check(
    "consecutive days unlock streak-30 regardless of session time",
    context.thamtoeLatestMilestone(alternating30) === "streak-30"
  );
}

// --- heatmap calendar -----------------------------------------------------
{
  const now = new Date(2026, 11, 11, 15, 0); // Friday 11 Dec 2026, local time
  const records = [
    {
      value: {
        date: new Date(2026, 11, 11, 9, 0).toISOString(),
        minutes: 5,
        type: "chant",
      },
    },
    {
      value: {
        date: new Date(2026, 11, 11, 20, 0).toISOString(),
        minutes: 7,
        type: "meditation",
      },
    },
    {
      value: {
        date: new Date(2026, 11, 10, 9, 0).toISOString(),
        minutes: 3,
        type: "chant",
      },
    },
    { value: { date: "not-a-date", minutes: 99 } },
  ];
  const cal = context.thamtoeCalendar(records, now);
  const parseKey = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m, d);
  };
  check("calendar renders 5 weeks", cal.length === 35);
  check("calendar starts on Sunday", parseKey(cal[0].key).getDay() === 0);
  check("calendar ends on Saturday", parseKey(cal[34].key).getDay() === 6);
  const expectedStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - now.getDay() - 28
  );
  check(
    "calendar starts four weeks before the current week",
    cal[0].key ===
      `${expectedStart.getFullYear()}-${expectedStart.getMonth()}-${expectedStart.getDate()}`
  );
  check("calendar keys are unique", new Set(cal.map((c) => c.key)).size === 35);
  check("today is marked once", cal.filter((c) => c.today).length === 1);
  check("today minutes are summed", cal.find((c) => c.today).mins === 12);
  check(
    "yesterday minutes are summed",
    cal[cal.findIndex((c) => c.today) - 1].mins === 3
  );
  check("future days are marked", cal.filter((c) => c.future).length === 1);
  check(
    "month-crossing label is a range",
    context.thamtoeCalendarLabel(cal).includes("–")
  );
}
{
  const cal = context.thamtoeCalendar([], new Date(2026, 0, 4, 8, 0));
  check("empty calendar still renders 5 weeks", cal.length === 35);
  check(
    "empty calendar has no minutes",
    cal.every((c) => c.mins === 0)
  );
}

// --- Thai lunar calendar / wan phra -------------------------------------
{
  const l = context.thamtoeLunarDate(new Date(2026, 11, 11, 9, 0));
  check("today has a lunar date", !!l);
  check(
    "today is waxing 2nd of month 1",
    l.phase === "ขึ้น" && l.day === 2 && l.month === 1
  );
  check("today is not a wan phra", l.wanPhra === false);

  const next = context.thamtoeNextWanPhra(new Date(2026, 11, 11, 9, 0));
  check(
    "next wan phra is 17 December 2026",
    next && next.date.getDate() === 17 && next.date.getMonth() === 11
  );
  check(
    "next wan phra is waxing 8th",
    next.lunar.phase === "ขึ้น" && next.lunar.day === 8
  );
  check("next wan phra is not today", next.isToday === false);
  check(
    "label reads like a Thai calendar",
    context.thamtoeLunarLabel(next.lunar) === "ขึ้น 8 ค่ำ เดือน 1"
  );

  // Ground truth for 2026 from a published Thai calendar.
  const WAN_PHRA_2026 = {
    1: [3, 11, 18, 26],
    2: [2, 10, 16, 24],
    3: [3, 11, 18, 26],
    4: [2, 10, 16, 24],
    5: [1, 9, 16, 24, 31],
    6: [8, 14, 22, 29],
    7: [7, 14, 22, 29],
    8: [6, 13, 21, 28],
    9: [5, 11, 19, 26],
    10: [4, 11, 19, 26],
    11: [3, 9, 17, 24],
    12: [2, 9, 17, 24],
  };
  let mismatches = 0;
  for (let m = 1; m <= 12; m++) {
    const days = new Date(2026, m, 0).getDate();
    for (let d = 1; d <= days; d++) {
      const expected = WAN_PHRA_2026[m].includes(d);
      if (context.thamtoeWanPhra(new Date(2026, m - 1, d)) !== expected)
        mismatches++;
    }
  }
  check(
    "all 2026 wan phra days match the published calendar",
    mismatches === 0
  );

  check(
    "the 2026 Makha Bucha full moon is wan phra",
    context.thamtoeWanPhra(new Date(2026, 2, 3))
  );
  check(
    "the 2026 Visakha Bucha full moon is wan phra",
    context.thamtoeWanPhra(new Date(2026, 4, 31))
  );
  check(
    "the 2026 Asalha Bucha full moon is wan phra",
    context.thamtoeWanPhra(new Date(2026, 6, 29))
  );
  check(
    "the day after a full moon is not wan phra",
    context.thamtoeWanPhra(new Date(2026, 6, 30)) === false
  );
  check(
    "leap-month label marks the second eighth month",
    context
      .thamtoeLunarLabel(context.thamtoeLunarDate(new Date(2026, 6, 29)))
      .includes("(หลัง)")
  );

  check(
    "lunar dates are unavailable far outside the supported range",
    context.thamtoeLunarDate(new Date(1850, 0, 1)) === null
  );
  check(
    "wan phra is unavailable far outside the supported range",
    context.thamtoeWanPhra(new Date(1850, 0, 1)) === false
  );
}

// --- local storage writes ------------------------------------------------
// The storage layer sits earlier in the bundle than the practice seams, so it
// gets its own slice and context with a controllable localStorage.
const storeStart = bundle.indexOf("var _TK=");
const storeEnd = bundle.indexOf("function thamtoeCalendar(");
if (storeStart < 0 || storeEnd < storeStart) {
  console.error("FAIL: local storage layer not found in index.html");
  process.exit(1);
}
const storeSrc = bundle.slice(storeStart, storeEnd);

function storeHarness(failure) {
  const events = [];
  const ls = {
    raw: null,
    getItem() {
      return ls.raw;
    },
    setItem(_key, value) {
      if (failure) {
        const error = new Error("write failed");
        error.name = failure;
        throw error;
      }
      ls.raw = value;
    },
    removeItem() {
      ls.raw = null;
    },
  };
  const ctx = vm.createContext({
    console,
    localStorage: ls,
    window: { dispatchEvent: (event) => events.push(event) },
    CustomEvent: class {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
  });
  vm.runInContext(storeSrc, ctx);
  return { ctx, ls, events };
}

{
  const { ctx, ls } = storeHarness(null);
  const created = ctx._local("records.create", {
    collection: "thamtoe_journal",
    value: { title: "หนึ่ง" },
    idempotency_key: "k1",
  });
  check("create returns the stored record", created.value.title === "หนึ่ง");
  check("create persists to localStorage", !!ls.raw && ls.raw.includes("หนึ่ง"));
  const listed = ctx._local("records.list", { collection: "thamtoe_journal" });
  check("list returns the persisted record", listed.records.length === 1);
  const again = ctx._local("records.create", {
    collection: "thamtoe_journal",
    value: { title: "ซ้ำ" },
    idempotency_key: "k1",
  });
  check(
    "idempotency key prevents duplicates",
    again.id === created.id &&
      ctx._local("records.list", { collection: "thamtoe_journal" }).records
        .length === 1
  );
  ctx._local("records.replace", {
    collection: "thamtoe_journal",
    id: created.id,
    value: { title: "แก้" },
  });
  check(
    "replace persists the new value",
    ctx._local("records.list", { collection: "thamtoe_journal" }).records[0]
      .value.title === "แก้"
  );
  ctx._local("records.delete", {
    collection: "thamtoe_journal",
    id: created.id,
  });
  check(
    "delete removes the record",
    ctx._local("records.list", { collection: "thamtoe_journal" }).records
      .length === 0
  );
}

{
  const { ctx, events, ls } = storeHarness("QuotaExceededError");
  let message = "";
  try {
    ctx._local("records.create", {
      collection: "thamtoe_journal",
      value: { title: "เต็ม" },
    });
  } catch (error) {
    message = error.message;
  }
  check("a full device surfaces a Thai error", message.includes("เต็ม"));
  check(
    "a failed write is not reported as saved",
    ctx._local("records.list", { collection: "thamtoe_journal" }).records
      .length === 0
  );
  check(
    "a failed write emits an event for the UI",
    events.length === 1 &&
      events[0].type === "thamtoe-storage-error" &&
      events[0].detail.message === message
  );
  check("a failed write leaves storage untouched", ls.raw === null);
}

{
  const { ctx } = storeHarness("SecurityError");
  let message = "";
  try {
    ctx._local("records.create", {
      collection: "thamtoe_journal",
      value: { title: "ปิด" },
    });
  } catch (error) {
    message = error.message;
  }
  check("blocked storage explains itself", message.includes("อนุญาต"));
}

// --- network calls fall back to local storage -----------------------------
// Ne() waits at most _NET_TIMEOUT_MS for /actions, then uses the local store.
const netStart = bundle.indexOf("var _NET_TIMEOUT_MS=");
const netEnd = bundle.indexOf("var thamtoeWakeHandle", netStart);
if (netStart < 0 || netEnd < netStart) {
  console.error("FAIL: network seam not found in index.html");
  process.exit(1);
}
const netSrc = bundle.slice(netStart, netEnd);

function netHarness({ onLine = true, fetchImpl }) {
  const calls = { fetch: 0, local: [], signals: [] };
  const ctx = vm.createContext({
    console,
    navigator: { onLine },
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: (url, init) => {
      calls.fetch += 1;
      calls.signals.push(init && init.signal);
      return fetchImpl(url, init);
    },
    _local: (action) => {
      calls.local.push(action);
      return { local: true, action };
    },
  });
  vm.runInContext(netSrc, ctx);
  return { ctx, calls };
}

{
  const { ctx, calls } = netHarness({
    fetchImpl: async () => ({
      ok: true,
      text: async () => '{"data":{"saved":1}}',
    }),
  });
  const result = await ctx.Ne("records.create", {
    collection: "thamtoe_journal",
  });
  check("a reachable server returns its data", result.saved === 1);
  check("a reachable server skips the local store", calls.local.length === 0);
  check(
    "the request carries an abort signal",
    calls.signals.length === 1 && calls.signals[0] instanceof AbortSignal
  );
}

{
  const { ctx, calls } = netHarness({
    fetchImpl: async () => {
      throw new Error("no network");
    },
  });
  const result = await ctx.Ne("records.create", {
    collection: "thamtoe_journal",
  });
  check("a network error falls back to the local store", result.local === true);
  check(
    "the fallback keeps the original action",
    calls.local[0] === "records.create"
  );
}

{
  const { ctx } = netHarness({
    fetchImpl: async () => ({
      ok: true,
      text: async () => '{"error":"boom"}',
    }),
  });
  let message = "";
  try {
    await ctx.Ne("records.create", { collection: "thamtoe_journal" });
  } catch (error) {
    message = error.message;
  }
  check("a server error is surfaced, not hidden", message === "boom");
}

{
  const { ctx } = netHarness({
    fetchImpl: async () => ({ ok: false, text: async () => '{"data":{}}' }),
  });
  let message = "";
  try {
    await ctx.Ne("records.create", { collection: "thamtoe_journal" });
  } catch (error) {
    message = error.message;
  }
  check(
    "an unsuccessful response is treated as a connection problem",
    message === "เชื่อมต่อไม่ได้"
  );
}

{
  const { ctx, calls } = netHarness({
    onLine: false,
    fetchImpl: async () => ({ ok: true, text: async () => "{}" }),
  });
  const result = await ctx.Ne("records.list", {
    collection: "thamtoe_journal",
  });
  check("a device that is offline skips the network", calls.fetch === 0);
  check(
    "a device that is offline reads locally right away",
    result.local === true
  );
}

{
  let aborted = false;
  const { ctx, calls } = netHarness({
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          aborted = true;
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      }),
  });
  ctx._NET_TIMEOUT_MS = 20;
  const result = await ctx.Ne("records.create", {
    collection: "thamtoe_journal",
  });
  check("a hanging request is aborted", aborted === true);
  check(
    "a hanging request falls back to the local store",
    result.local === true
  );
  check("the hanging request is only tried once", calls.fetch === 1);
}

// --- bell synthesis ------------------------------------------------------
const bellStart = bundle.indexOf("var _bellAudioCtx=null;");
const bellEnd = bundle.indexOf("var yl=10;", bellStart);
if (bellStart < 0 || bellEnd < bellStart) {
  console.error("FAIL: bell synthesis seam not found in index.html");
  process.exit(1);
}
const bellSrc = bundle.slice(bellStart, bellEnd);

function bellHarness({ ctorThrows = false } = {}) {
  const calls = {
    contexts: 0,
    oscillators: [],
    gains: [],
    connects: [],
    starts: [],
    stops: [],
  };

  class FakeParam {
    constructor(owner) {
      this.owner = owner;
      this.value = 0;
      this.events = [];
    }
    setValueAtTime(value, time) {
      this.events.push(["set", value, time]);
      return this;
    }
    exponentialRampToValueAtTime(value, time) {
      this.events.push(["exp", value, time]);
      return this;
    }
  }

  class FakeGain {
    constructor(ctx) {
      this.ctx = ctx;
      this.kind = "gain";
      this.gain = new FakeParam(this);
      calls.gains.push(this);
    }
    connect(dest) {
      calls.connects.push([this, dest]);
      return dest;
    }
  }

  class FakeOscillator {
    constructor(ctx) {
      this.ctx = ctx;
      this.kind = "osc";
      this.type = "sine";
      this.frequency = new FakeParam(this);
      this.detune = new FakeParam(this);
      calls.oscillators.push(this);
    }
    connect(dest) {
      calls.connects.push([this, dest]);
      return dest;
    }
    start(time) {
      calls.starts.push([this, time]);
    }
    stop(time) {
      calls.stops.push([this, time]);
    }
  }

  class FakeAudioContext {
    constructor() {
      if (ctorThrows) throw new Error("no audio");
      calls.contexts++;
      this.state = "running";
      this.currentTime = 12.5;
      this.destination = { name: "destination" };
    }
    createOscillator() {
      return new FakeOscillator(this);
    }
    createGain() {
      return new FakeGain(this);
    }
    resume() {
      this.state = "running";
      return Promise.resolve();
    }
  }

  const ctx = vm.createContext({
    console,
    window: { AudioContext: FakeAudioContext },
  });
  vm.runInContext(bellSrc, ctx);
  return { ctx, calls };
}

{
  const { ctx } = bellHarness();
  const plan = ctx.thamtoeBellPlan();
  check("the bell is tuned around a 660 Hz fundamental", plan.freq === 660);
  check(
    "the bell has a hum partial below the fundamental",
    plan.partials.some((p) => p[0] === 0.5)
  );
  check(
    "the bell has a nominal partial at twice the fundamental",
    plan.partials.some((p) => p[0] === 2)
  );
  check(
    "the bell is built from at least eight partials",
    plan.partials.length >= 8
  );
  check(
    "upper partials decay faster than the hum",
    plan.partials[0][2] > plan.partials[plan.partials.length - 1][2]
  );
  check(
    "the plan length covers a long resonant tail",
    plan.partials.some((p) => p[2] >= 4)
  );
  check(
    "the bell keeps a bright partial above 4 kHz",
    plan.partials.some((p) => p[0] >= 4 && p[1] >= 0.05)
  );
  check(
    "the highest air partial reaches 6x the fundamental",
    plan.partials.some((p) => p[0] >= 6)
  );
  check(
    "the upper partials stay audible in the first second",
    plan.partials.filter((p) => p[0] >= 2).reduce((sum, p) => sum + p[1], 0) >=
      0.4
  );
}

{
  const { ctx, calls } = bellHarness();
  // Drive the fake audio context through _bellCtx so the real code path runs.
  const real = ctx._bellCtx();
  check("the audio context is created once", calls.contexts === 1);
  const dur = ctx.thamtoeRing(real, 5);
  check(
    "one buffered source per partial is scheduled",
    calls.oscillators.length === ctx.thamtoeBellPlan().partials.length
  );
  check(
    "every partial is a sine wave",
    calls.oscillators.every((o) => o.type === "sine")
  );
  check(
    "every partial starts together",
    calls.starts.every(([, t]) => t === 5)
  );
  check(
    "every partial stops after it rings",
    calls.stops.every(([o, t]) => t > 5)
  );
  check(
    "the strike has a short attack",
    calls.oscillators[0].frequency.events[0][1] > 0 &&
      calls.gains.some((g) =>
        g.gain.events.some(
          (e) => e[0] === "exp" && e[1] > 0 && e[2] === 5 + 0.005
        )
      )
  );
  check(
    "partials decay to near silence",
    calls.gains
      .filter((g) => g !== calls.gains[0])
      .every((g) => g.gain.events.some((e) => e[0] === "exp" && e[1] < 0.001))
  );
  check(
    "there is one master gain feeding the destination",
    calls.gains.length === ctx.thamtoeBellPlan().partials.length + 1 &&
      calls.connects.some(
        ([src, dest]) => src === calls.gains[0] && dest === real.destination
      )
  );
  check(
    "every partial is mixed through the master gain",
    calls.connects
      .filter(([src]) => src.kind === "osc")
      .every(([, dest]) => dest.kind === "gain" && dest !== calls.gains[0])
  );
  check("the ringing lasts longer than the old 2.7 seconds", dur >= 4.2, dur);
  check(
    "the longest partial is the hum",
    ctx.thamtoeBellPlan().partials[0][2] ===
      Math.max(...ctx.thamtoeBellPlan().partials.map((p) => p[2]))
  );
  check(
    "some partials are detuned for slow beating",
    ctx.thamtoeBellPlan().partials.some((p) => p[3] !== 0)
  );
}

{
  const { ctx, calls } = bellHarness();
  const first = ctx._bellCtx();
  const second = ctx._bellCtx();
  check(
    "the audio context is reused between rings",
    first === second && calls.contexts === 1
  );
}

{
  const { ctx } = bellHarness({ ctorThrows: true });
  check(
    "a missing audio engine returns null instead of throwing",
    ctx._bellCtx() === null
  );
  let threw = false;
  try {
    ctx.ml();
  } catch (e) {
    threw = true;
  }
  check("ml stays quiet when audio is unavailable", threw === false);
}

// --- automatic backup schedule -------------------------------------------
// The auto-backup helpers decide when to snapshot and when to nudge the user.
const bakStart = bundle.indexOf("var _AUTO_CFG_KEY=");
const bakEnd = bundle.indexOf("var _NET_TIMEOUT_MS=", bakStart);
if (bakStart < 0 || bakEnd < bakStart) {
  console.error("FAIL: automatic backup helpers not found in index.html");
  process.exit(1);
}
const bakSrc = bundle.slice(bakStart, bakEnd);

function bakHarness({ stored = null, records = null } = {}) {
  const events = [];
  const store = new Map();
  if (stored) store.set("thamtoe_autobackup_cfg_v1", JSON.stringify(stored));
  if (records) store.set("thamtoe_records_v1", records);
  const ls = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const ctx = vm.createContext({
    console,
    localStorage: ls,
    navigator: { onLine: true },
    _TK: "thamtoe_records_v1",
    window: { dispatchEvent: (event) => events.push(event) },
    CustomEvent: class {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
  });
  vm.runInContext(bakSrc, ctx);
  return { ctx, store, events };
}

{
  const { ctx } = bakHarness();
  const DAY = 86400000;
  const now = Date.parse("2026-12-15T10:00:00.000Z");
  check(
    "a device with no snapshot is due",
    ctx.thamtoeBackupDue(0, now, 7) === true
  );
  check(
    "a recent snapshot is not due",
    ctx.thamtoeBackupDue(now - 6 * DAY, now, 7) === false
  );
  check(
    "a snapshot at the interval is due",
    ctx.thamtoeBackupDue(now - 7 * DAY, now, 7) === true
  );
  check(
    "an unset day count falls back to a week",
    ctx.thamtoeBackupDue(now - 2 * DAY, now, 0) === false
  );
}

{
  const { ctx } = bakHarness();
  const DAY = 86400000;
  const now = Date.parse("2026-12-15T10:00:00.000Z");
  check(
    "automatic backup on means no reminder",
    ctx.thamtoeBackupReminder(true, 0, 0, now) === false
  );
  check(
    "no automatic backup and no export means a reminder",
    ctx.thamtoeBackupReminder(false, 0, 0, now) === true
  );
  check(
    "a recent manual export silences the reminder",
    ctx.thamtoeBackupReminder(false, now - 13 * DAY, 0, now) === false
  );
  check(
    "an old manual export brings the reminder back",
    ctx.thamtoeBackupReminder(false, now - 15 * DAY, 0, now) === true
  );
  check(
    "a snoozed reminder stays hidden",
    ctx.thamtoeBackupReminder(false, 0, now + 2 * DAY, now) === false
  );
}

{
  const { ctx } = bakHarness();
  const cfg = ctx.thamtoeAutoBackupCfg();
  check("automatic backup is on by default", cfg.enabled === true);
  check("the default interval is a week", cfg.days === 7);
}

{
  const { ctx } = bakHarness({ stored: { enabled: false, days: 3 } });
  const cfg = ctx.thamtoeAutoBackupCfg();
  check(
    "a saved preference is read back",
    cfg.enabled === false && cfg.days === 3
  );
}

{
  const { ctx, store, events } = bakHarness({
    stored: { enabled: true, days: 1 },
    records: '{"thamtoe_journal":[]}',
  });
  const wrote = ctx.thamtoeAutoBackupTick();
  const snap = JSON.parse(store.get("thamtoe_backup_v1") || "null");
  check("the tick writes a snapshot", wrote === true && !!snap && !!snap.data);
  check(
    "the snapshot records when it was taken",
    !!snap && !isNaN(Date.parse(snap.at))
  );
  check(
    "the snapshot announces itself to the UI",
    events.length === 1 && events[0].type === "thamtoe-autobackup"
  );
  check(
    "a second tick waits for the interval",
    ctx.thamtoeAutoBackupTick() === false
  );
}

{
  const { ctx, store } = bakHarness({
    stored: { enabled: false, days: 1 },
    records: '{"thamtoe_journal":[]}',
  });
  check(
    "a disabled schedule writes nothing",
    ctx.thamtoeAutoBackupTick() === false
  );
  check(
    "a disabled schedule leaves storage empty",
    !store.has("thamtoe_backup_v1")
  );
}

{
  const { ctx, store } = bakHarness({ stored: { enabled: true, days: 1 } });
  check(
    "no records means nothing to back up",
    ctx.thamtoeAutoBackupTick() === false
  );
  check(
    "no snapshot is written without records",
    !store.has("thamtoe_backup_v1")
  );
}

// --- hash routes ---------------------------------------------------------
{
  const route = (hash) => {
    context.location = { hash };
    return context._tabFromHash();
  };
  check(
    "hash #/journal opens the journal tab",
    route("#/journal") === "journal"
  );
  check("hash without a slash still works", route("#prayers") === "prayers");
  check("hash #/profile opens settings", route("#/profile") === "profile");
  check("unknown hash falls back to home", route("#/nope") === "home");
  check("empty hash falls back to home", route("") === "home");
}

// --- wan phra per month --------------------------------------------------
{
  const dec = context.thamtoeWanPhraInMonth(new Date(2026, 11, 11));
  check(
    "December 2026 wan phra days",
    JSON.stringify(dec) === JSON.stringify([2, 9, 17, 24])
  );
  const jan = context.thamtoeWanPhraInMonth(new Date(2026, 0, 15));
  check(
    "January 2026 wan phra days",
    JSON.stringify(jan) === JSON.stringify([3, 11, 18, 26])
  );
  check(
    "every listed day is a wan phra",
    dec.every((d) => context.thamtoeWanPhra(new Date(2026, 11, d)))
  );
}

// --- journal draft (survives a reload) -----------------------------------
{
  const store = new Map();
  context.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  check("draft starts empty", !context._jdraftRead().title);
  context._jdraftSet({ title: "ร่าง" });
  check("draft saves the title", context._jdraftRead().title === "ร่าง");
  context._jdraftSet({ body: "เนื้อหา" });
  check(
    "draft merges the body",
    context._jdraftRead().title === "ร่าง" &&
      context._jdraftRead().body === "เนื้อหา"
  );
  context._jdraftClear();
  check(
    "draft is cleared after saving",
    !context._jdraftRead().title && !context._jdraftRead().body
  );
  context._jdraftSet({ title: "", body: "" });
  check("empty draft is not stored", !store.has("thamtoe_journal_draft"));
}

process.exit(failed ? 1 : 0);
