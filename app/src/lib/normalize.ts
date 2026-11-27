// Arabic-aware text normalization for search. Apply it to both the query and the note text.
const DIACRITICS = /[ً-ْٰ]/g; // tashkeel + superscript alef
const TATWEEL = /ـ/g;

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(DIACRITICS, '')
    .replace(TATWEEL, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}
