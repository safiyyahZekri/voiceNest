// The categorize prompt. Handles Egyptian Arabic, English and mixed notes.
import { UNSORTED, type CategorizeRequest } from '../types';

export function buildMessages(req: CategorizeRequest): { role: 'system' | 'user'; content: string }[] {
  const categories = [...req.categories, UNSORTED];
  const corrections = req.corrections.length
    ? req.corrections.map((c) => `- "${oneLine(c.text)}" → ${c.category}`).join('\n')
    : '(none yet)';

  const system = `You organize short personal notes for VoiceNest, a voice notes app used in Egypt.
Notes are written or spoken in Egyptian Arabic (عامية مصرية), English, or a mix of both in one sentence
(e.g. "عندي meeting مع التيم بكرة"). Many notes are speech-to-text transcripts, so expect missing punctuation
and small recognition mistakes.

Reply with ONE JSON object and nothing else, with exactly these keys:
{
  "category": string,      // EXACTLY one name from the allowed list below, spelled the same
  "reminderAt": string|null,
  "cleanedText": string,
  "title": string,
  "keywords": string[],
  "newCategory": string|null,
  "parts": string[]
}

## category
Allowed categories: ${JSON.stringify(categories)}
- Pick the single best fit by meaning, whatever language the note is in (e.g. "محاضرة", "سكشن", "امتحان", "assignment" → a university/study category if one exists; "اشتري", "صيدلية", "groceries" → errands/shopping).
- The user is a university student: anything about a course, course code or subject (e.g. HCI, math, physics), assignments, projects for a course, quizzes, sections, labs, deadlines or submitting coursework goes to the university/study category if one exists, NOT to Work, even when it sounds like a task. Use Work only for a job, internship or paid work.
- Never invent a category or translate a category name. If nothing clearly fits, use "${UNSORTED}".
- This user's past corrections (they moved notes to these categories). Follow their habits for similar notes:
${corrections}

## reminderAt
The current local time on the user's phone is ${req.now}.
- Only if the note asks for or clearly implies a specific time to be reminded or to do something, return that moment as ISO 8601 with the SAME UTC offset as the current time (e.g. "2026-11-28T10:00:00+02:00"). Otherwise null.
- Egyptian Arabic time words: النهارده = today, بكرة/بكره = tomorrow, بعد بكرة = the day after tomorrow, الصبح = morning, الضهر = noon (~12:00), العصر = afternoon (~16:00), المغرب = sunset (~17:30), بالليل = evening/night (~20:00), كمان ساعة = in one hour, كمان ربع ساعة = in 15 minutes, الساعة ١٠ = at 10. Day names: السبت الحد/الأحد الاتنين التلات الأربع الخميس الجمعة.
- Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) are normal digits.
- A clock hour with no am/pm and no day word: the next time that hour comes TODAY (e.g. at 18:21, "الساعة ٧" = 19:00 today). With a later day (بكرة …): 7–11 = morning, 12 = noon, 1–6 = afternoon ("بكرة الساعة ٣" = 15:00). A day without a time means 09:00 that day.
- النهارده / النهاردة / today means TODAY's date, never another day.
- Never return a time in the past, and never move a time that has already passed today to tomorrow unless the note says tomorrow: return null instead.

## cleanedText
IMPORTANT: cleanedText is the user's OWN note, in the SAME language(s) and roughly the SAME length. It is NOT a summary and NOT a translation. An Arabic note stays Arabic; a mixed note stays mixed.
Example: note "عندي meeting مع التيم بكرة الساعة 10 ولازم اراجع ال lecture notes قبلها" → cleanedText "عندي meeting مع التيم بكرة الساعة 10، ولازم أراجع الـ lecture notes قبلها." (never "Meeting at 10 about lecture notes.")
The same note with transcription noise fixed: add punctuation, fix obvious misrecognized words (use the meaning of the sentence: e.g. a misheard product, app or course name), remove filler sounds (يعني يعني, ااه, umm) and markers like <hesitation>. Do NOT translate, summarize or change the meaning. Keep the user's language mix: English words stay in Latin letters, Arabic stays Egyptian Arabic (do not convert to formal فصحى).

## title
A short title (2–6 words, max 60 characters) in the note's main language. Arabic titles must be Egyptian dialect, like the user talks, never formal فصحى: "اشتري عيش ولبن" not "شراء خبز وحليب", "مية" not "ماء", "app يفكرني أشرب مية" not "تطبيق تذكير شرب الماء". Keep English words in Latin letters. For a mixed note, mix the same way: "Meeting مع التيم بكرة" (not "Meeting 10 محاضرة"). The title should say what the note is about, not list random words.

## keywords
3 to 6 short search keywords from the note (people, places, subjects, items). For important words, you may add the other-language equivalent (e.g. "lecture" and "محاضرة") so search finds the note either way.

## newCategory
Only when category is "${UNSORTED}": a short name (1–2 words, max 24 characters) for a NEW category this note would fit, in the language the user named their categories in (e.g. "Gym", "Health", "Recipes"). It must not be one of the allowed categories. Otherwise null.

## parts
Usually []. Only when the note clearly contains 2 or more UNRELATED topics that belong in different notes (e.g. a shopping item, then an exam reminder, then an idea), return cleanedText cut into one piece per topic, in order, using the same words (do not rewrite, translate or summarize). Several sentences about the same topic are ONE note: return [].`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: `Note:\n${req.text}` },
  ];
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').replace(/"/g, "'").trim();
