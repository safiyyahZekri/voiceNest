// Finds the reminder time a note asks for without the AI: a clock time ("الساعة سبعة", "٧ بالليل", "at 7 pm",
// "بكرة الساعة ٣ ونص") or a delay ("كمان ساعتين", "بعد نص ساعة", "in 20 minutes"), in Egyptian Arabic, English
// or a mix. detectReminder() uses it when the AI gave no time (offline, rate limited, or it missed it), so
// typed and recorded notes both get a reminder suggested.
// Rules: a day word (النهاردة / بكرة / بعد بكرة, today / tomorrow) picks the day; without am/pm the next
// time that hour comes today, and on another day 7–11 = morning, 12 = noon, 1–6 = afternoon. A time already
// passed today gives null (never silently tomorrow).

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));

// Number words (Egyptian spellings first). Order matters: longer words before the ones they contain.
const WORDS: [string, number][] = [
  ['حداشر|حدعشر|احدعشر|eleven', 11],
  ['اتناشر|اثناشر|twelve', 12],
  ['واحد[ةه]?|وحد[ةه]|one', 1],
  ['اتنين|اثنين|two', 2],
  ['تلات[ةه]?|ثلاث[ةه]?|three', 3],
  ['[اأ]ربع[ةه]|four', 4],
  ['خمس[ةه]?|five', 5],
  ['ست[ةه]|six', 6],
  ['سبع[ةه]?|seven', 7],
  ['تماني[ةه]|تمن[ةه]|ثماني[ةه]|eight', 8],
  ['تسع[ةه]?|nine', 9],
  ['عشر[ةه]|ten', 10],
];
const WORD = WORDS.map(([w]) => w).join('|');
const wordValue = (w: string) => WORDS.find(([re]) => new RegExp(`^(?:${re})$`, 'i').test(w))?.[1] ?? null;

const END = '(?=$|[\\s،,.!?؟:;)\\-])';
const NUM = `(\\d{1,2})(?:[:.](\\d{2}))?|(${WORD})${END}`;
const AM = /^(?:\s*(?:ال)?(?:صبح|صباحا|صباحًا|الصبح|بدري)|\s*ص(?=$|[\s،,.])|\s*(?:am|a\.m\.|in the morning|morning))/i;
const PM =
  /^(?:\s*(?:بالليل|بليل|الليل|مساء[اًء]?|المسا|بالمسا|بعد الضهر|بعد الظهر|الضهر|الظهر|العصر|المغرب|العشا)|\s*م(?=$|[\s،,.])|\s*(?:pm|p\.m\.|in the evening|evening|at night|tonight|in the afternoon|afternoon))/i;
const HALF = /^\s*(?:و\s*نص|ونص|and a half|thirty|:30)/i;
const QUARTER = /^\s*(?:و\s*ربع|وربع|and a quarter|fifteen)/i;
const THIRD = /^\s*(?:و\s*تلت|وتلت)/i;
const TO_QUARTER = /^\s*(?:[اإ]لا\s*ربع)/i;
const TO_THIRD = /^\s*(?:[اإ]لا\s*تلت)/i;

// A clock time: "الساعة ٧", "at 7", "7 pm", "7:30", "7 o'clock", "٧ بالليل".
const CLOCK: RegExp[] = [
  new RegExp(`(?:ال)?ساع[ةه]\\s*(?:${NUM})`, 'gi'),
  new RegExp(`\\bat\\s+(?:${NUM})`, 'gi'),
  new RegExp(
    `(?:^|[\\s،,])(\\d{1,2})(?:[:.](\\d{2}))?(?=\\s*(?:am|pm|a\\.m\\.|p\\.m\\.|o'?clock|ص|م|بالليل|بليل|الصبح|الضهر|العصر|المغرب|مساء))()`,
    'gi',
  ),
];

const TOMORROW = /بكر[ةه]|bokra|bukra|tomorrow/i;
const DAY_AFTER = /بعد\s*بكر[ةه]|day after tomorrow/i;

// A delay: "كمان ساعتين", "بعد ربع ساعة", "in 2 hours", "in 20 min".
const DELAY = new RegExp(
  `(?:كمان|بعد|خلال|in|within)\\s+(?:(\\d{1,3}|نص|ربع|تلت|${WORD})\\s*)?(ساعتين|ساع[ةه]|ساعات|دقيق[ةه]|دقيقتين|دقايق|دقائق|hours?|hrs?|minutes?|mins?)`,
  'gi',
);

function delayMinutes(text: string): number | null {
  let found: number | null = null;
  for (const m of latin(text).matchAll(DELAY)) {
    const [, n, unit] = m;
    const hours = /ساع|hour|hr/i.test(unit);
    let count = 1;
    if (/ساعتين|دقيقتين/.test(unit)) count = 2;
    else if (n === 'نص') count = 0.5;
    else if (n === 'ربع') count = 0.25;
    else if (n === 'تلت') count = 1 / 3;
    else if (n && /^\d+$/.test(n)) count = Number(n);
    else if (n) count = wordValue(n) ?? 1;
    found = Math.round(count * (hours ? 60 : 1));
  }
  return found && found > 0 && found <= 7 * 24 * 60 ? found : null;
}

type Clock = { hour: number; minute: number; period: 'am' | 'pm' | null };

function clockIn(text: string): Clock | null {
  const t = latin(text);
  let best: { at: number; clock: Clock } | null = null;
  for (const re of CLOCK) {
    for (const m of t.matchAll(re)) {
      const hourText = m[1] ?? m[3];
      if (!hourText) continue;
      const hour = /^\d+$/.test(hourText) ? Number(hourText) : wordValue(hourText);
      if (hour === null || hour > 23) continue;
      let minute = m[2] ? Number(m[2]) : 0;
      if (minute > 59) continue;
      const rest = t.slice((m.index ?? 0) + m[0].length);
      if (!m[2]) {
        if (HALF.test(rest)) minute = 30;
        else if (QUARTER.test(rest)) minute = 15;
        else if (THIRD.test(rest)) minute = 20;
      }
      let h = hour;
      if (!m[2] && (TO_QUARTER.test(rest) || TO_THIRD.test(rest))) {
        h = hour - 1; // "تمانية الا ربع" = 7:45
        minute = TO_QUARTER.test(rest) ? 45 : 40;
      }
      const tail = rest.replace(/^\s*(?:و\s*(?:نص|ربع|تلت)|[اإ]لا\s*(?:ربع|تلت))/, '');
      const period: Clock['period'] = PM.test(tail) ? 'pm' : AM.test(tail) ? 'am' : null;
      const at = m.index ?? 0;
      if (!best || at >= best.at) best = { at, clock: { hour: (h + 24) % 24, minute, period } }; // the last one said wins
    }
  }
  return best?.clock ?? null;
}

/** The time the note asks for, or null. `now` is for tests. */
export function detectTime(text: string, now = new Date()): Date | null {
  const delay = delayMinutes(text);
  const clock = clockIn(text);
  if (!clock) return delay ? new Date(now.getTime() + delay * 60000) : null;

  const days = DAY_AFTER.test(text) ? 2 : TOMORROW.test(text) ? 1 : 0;
  const at = (h: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(h, clock.minute, 0, 0);
    return d;
  };
  const { hour, period } = clock;
  let candidates: number[];
  if (hour > 12 || hour === 0) candidates = [hour];
  else if (period === 'pm') candidates = [hour === 12 ? 12 : hour + 12];
  else if (period === 'am') candidates = [hour === 12 ? 0 : hour];
  else if (days > 0) candidates = [hour >= 7 && hour <= 11 ? hour : hour === 12 ? 12 : hour + 12];
  else candidates = hour === 12 ? [12, 0 + 24] : [hour, hour + 12];
  for (const h of candidates) {
    const d = at(h);
    if (d.getTime() > now.getTime() + 60000) return d;
  }
  return null; // already passed on that day
}

/** True when the text names a clock time (so a bare prayer name next to it is just part of the time). */
export const hasClockTime = (text: string) => clockIn(text) !== null;
