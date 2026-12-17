// Prayer-time reminders ("after Maghrib" → 15 min after Maghrib today). Figma 04d / 04d2 / 04e.
//
// Times come from the AlAdhan API (method 5 = Egyptian General Authority of Survey), a month at a time,
// cached in the settings table so they keep working offline. If the phone has never been online for that
// month, they are calculated on the phone with the same method (port of prayer_widget.py's calc_times).
// Only the governorate's capital is sent, never the user's location (the consent screen says so).
import { getSetting, setSetting } from './db';

export type Prayer = 'Fajr' | 'Dhuhr' | 'Asr' | 'Maghrib' | 'Isha';
export const PRAYERS: Prayer[] = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
type DayTimes = Record<Prayer, string>; // "HH:MM", 24 h, local time

export type Governorate = { id: string; name: string; lat: number; lon: number };

/** Egypt's 27 governorates, at their capital cities. */
export const GOVERNORATES: Governorate[] = [
  { id: 'alexandria', name: 'Alexandria', lat: 31.2001, lon: 29.9187 },
  { id: 'aswan', name: 'Aswan', lat: 24.0889, lon: 32.8998 },
  { id: 'asyut', name: 'Asyut', lat: 27.1809, lon: 31.1837 },
  { id: 'beheira', name: 'Beheira', lat: 31.0341, lon: 30.4682 },
  { id: 'beni-suef', name: 'Beni Suef', lat: 29.0661, lon: 31.0994 },
  { id: 'cairo', name: 'Cairo', lat: 30.0444, lon: 31.2357 },
  { id: 'dakahlia', name: 'Dakahlia', lat: 31.0409, lon: 31.3785 },
  { id: 'damietta', name: 'Damietta', lat: 31.4165, lon: 31.8133 },
  { id: 'faiyum', name: 'Faiyum', lat: 29.3084, lon: 30.8428 },
  { id: 'gharbia', name: 'Gharbia', lat: 30.7865, lon: 31.0004 },
  { id: 'giza', name: 'Giza', lat: 30.0131, lon: 31.2089 },
  { id: 'ismailia', name: 'Ismailia', lat: 30.5965, lon: 32.2715 },
  { id: 'kafr-el-sheikh', name: 'Kafr El Sheikh', lat: 31.1107, lon: 30.9388 },
  { id: 'luxor', name: 'Luxor', lat: 25.6872, lon: 32.6396 },
  { id: 'matrouh', name: 'Matrouh', lat: 31.3543, lon: 27.2373 },
  { id: 'minya', name: 'Minya', lat: 28.1099, lon: 30.7503 },
  { id: 'monufia', name: 'Monufia', lat: 30.5586, lon: 31.01 },
  { id: 'new-valley', name: 'New Valley', lat: 25.439, lon: 30.5586 },
  { id: 'north-sinai', name: 'North Sinai', lat: 31.1316, lon: 33.7984 },
  { id: 'port-said', name: 'Port Said', lat: 31.2653, lon: 32.3019 },
  { id: 'qalyubia', name: 'Qalyubia', lat: 30.466, lon: 31.1858 },
  { id: 'qena', name: 'Qena', lat: 26.1551, lon: 32.716 },
  { id: 'red-sea', name: 'Red Sea', lat: 27.2579, lon: 33.8116 },
  { id: 'sharqia', name: 'Sharqia', lat: 30.5877, lon: 31.502 },
  { id: 'sohag', name: 'Sohag', lat: 26.5591, lon: 31.6957 },
  { id: 'south-sinai', name: 'South Sinai', lat: 28.241, lon: 33.6222 },
  { id: 'suez', name: 'Suez', lat: 29.9668, lon: 32.5498 },
];
export const governorate = (id: string | null) => GOVERNORATES.find((g) => g.id === id) ?? null;

// ---- spotting "after Maghrib" in a note ----
// English and Egyptian Arabic spellings. "بعد المغرب" / "after maghrib" (also without "after": "المغرب").
const NAMES: [Prayer, RegExp][] = [
  ['Fajr', /\b(fajr|fajer|dawn prayer)\b|الفجر|فجر/i],
  ['Dhuhr', /\b(dhuhr|duhr|zuhr|zohr|dohr)\b|الظهر|الضهر/i],
  ['Asr', /\b(asr|3asr)\b|العصر/i],
  ['Maghrib', /\b(maghrib|maghreb|magrib)\b|المغرب/i],
  ['Isha', /\b(isha|eshaa?|3esha)\b|العشاء|العشا/i],
];
const AFTER = /\b(after)\b|بعد/i;

/** The prayer a note's reminder hangs on ("after Maghrib"), or null. Needs the word "after" / "بعد" too. */
export function detectPrayer(text: string): Prayer | null {
  if (!AFTER.test(text)) return null;
  for (const [p, re] of NAMES) {
    const m = re.exec(text);
    if (!m) continue;
    // "after" must come before the prayer, within a few words.
    const before = text.slice(Math.max(0, m.index - 20), m.index);
    if (AFTER.test(before)) return p;
  }
  return null;
}

// ---- times ----
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const cacheKey = (gov: string, d: Date) => `prayer.${gov}.${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

/** One month from AlAdhan, as { "YYYY-MM-DD": times }. Throws when offline. */
async function fetchMonth(g: Governorate, year: number, month: number): Promise<Record<string, DayTimes>> {
  const url = `https://api.aladhan.com/v1/calendar/${year}/${month}?latitude=${g.lat}&longitude=${g.lon}&method=5&school=0`;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    const json = await res.json();
    if (json?.code !== 200 || !Array.isArray(json.data)) throw new Error('AlAdhan error');
    const days: Record<string, DayTimes> = {};
    for (const day of json.data) {
      const [d, m, y] = String(day.date.gregorian.date).split('-');
      const entry = {} as DayTimes;
      for (const p of PRAYERS) entry[p] = String(day.timings[p]).split(' ')[0]; // "17:17 (EET)" → "17:17"
      days[`${y}-${m}-${d}`] = entry;
    }
    return days;
  } finally {
    clearTimeout(t);
  }
}

/** Astronomical calculation, same approach as praytimes.org (Fajr 19.5°, Isha 17.5°, Shafi Asr). */
function calcTimes(day: Date, g: Governorate): DayTimes {
  const rad = (x: number) => (x * Math.PI) / 180;
  const deg = (x: number) => (x * 180) / Math.PI;
  const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
  const tz = -noon.getTimezoneOffset() / 60; // the phone's zone on that day (handles summer time)
  // Julian date of 0h UTC that day, minus longitude correction (as in the Python version).
  const jd = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86400000 + 2440587.5 - g.lon / 360;
  const D = jd - 2451545.0;
  const gm = rad((357.529 + 0.98560028 * D) % 360);
  const q = (280.459 + 0.98564736 * D) % 360;
  const L = rad((q + 1.915 * Math.sin(gm) + 0.02 * Math.sin(2 * gm)) % 360);
  const e = rad(23.439 - 0.00000036 * D);
  const decl = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = deg(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))) / 15;
  let eqt = q / 15 - (((ra % 24) + 24) % 24);
  eqt = ((((eqt + 12) % 24) + 24) % 24) - 12;
  const lat = rad(g.lat);
  const dhuhr = 12 + tz - g.lon / 15 - eqt;
  const hourAngle = (alt: number) => {
    const c = (Math.sin(rad(alt)) - Math.sin(lat) * Math.sin(decl)) / (Math.cos(lat) * Math.cos(decl));
    return deg(Math.acos(Math.max(-1, Math.min(1, c)))) / 15;
  };
  const asrAlt = deg(Math.atan(1 / (1 + Math.tan(Math.abs(lat - decl)))));
  const sunset = dhuhr + hourAngle(-0.833);
  const hours: Record<Prayer, number> = {
    Fajr: dhuhr - hourAngle(-19.5),
    Dhuhr: dhuhr,
    Asr: dhuhr + hourAngle(asrAlt),
    Maghrib: sunset,
    Isha: dhuhr + hourAngle(-17.5),
  };
  const out = {} as DayTimes;
  for (const p of PRAYERS) {
    const mins = ((Math.round(hours[p] * 60) % 1440) + 1440) % 1440;
    out[p] = `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
  }
  return out;
}

/** That day's times: cached month → AlAdhan (then cached) → calculated on the phone. Never throws. */
async function timesFor(day: Date, g: Governorate): Promise<DayTimes> {
  const key = cacheKey(g.id, day);
  try {
    const cached = await getSetting(key);
    if (cached) {
      const days = JSON.parse(cached) as Record<string, DayTimes>;
      if (days[dayKey(day)]) return days[dayKey(day)];
    }
  } catch {
    // unreadable cache: fetch again
  }
  try {
    const days = await fetchMonth(g, day.getFullYear(), day.getMonth() + 1);
    await setSetting(key, JSON.stringify(days));
    if (days[dayKey(day)]) return days[dayKey(day)];
  } catch {
    // offline: calculate
  }
  return calcTimes(day, g);
}

function at(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
}

export type PrayerReminder = { prayer: Prayer; prayerAt: Date; remindAt: Date };

/**
 * The next time to remind "offset minutes after <prayer>": today if that is still ahead, else tomorrow.
 * Null if the governorate is unknown.
 */
export async function nextPrayerReminder(prayer: Prayer, govId: string | null, offsetMin: number, now = new Date()): Promise<PrayerReminder | null> {
  const g = governorate(govId);
  if (!g) return null;
  for (let add = 0; add < 2; add++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + add);
    const prayerAt = at(day, (await timesFor(day, g))[prayer]);
    const remindAt = new Date(prayerAt.getTime() + offsetMin * 60000);
    if (remindAt.getTime() > now.getTime() + 60000) return { prayer, prayerAt, remindAt };
  }
  return null;
}

export const offsetLabel = (min: number) => (min === 0 ? 'At prayer time' : `${min} min after`);

/** "15 min after Maghrib" / "At Maghrib". */
export const prayerPhrase = (prayer: Prayer, offsetMin: number) =>
  offsetMin === 0 ? `At ${prayer}` : `${offsetMin} min after ${prayer}`;
