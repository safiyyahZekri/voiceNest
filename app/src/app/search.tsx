// Figma 11 · Search results. Owner: Person D.
//
// Two sections:
//  1. Exact matches: searches as you type (after a short pause) through useSearch → db.searchNotes. Matching is
//     Arabic-aware (normalize(): أ/إ/آ = ا, ة = ه, no diacritics), and the matched part is highlighted in the
//     original text even when the letters differ. Arabic snippets are shown right-to-left. Works offline, shows instantly.
//  2. "Related by meaning": notes with a similar meaning but not the same words (lib/semantic-search.ts → searchAll).
//     It needs internet, so it loads after a longer pause, never blocks the exact list, and has no highlight.
//     Offline: a quiet line "Search by meaning needs internet"; word search keeps working.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { H1, Page, SearchBar, Sub, Tag } from '@/components/ui';
import { useCategories, useSearch } from '@/lib/hooks';
import { normalize } from '@/lib/normalize';
import { searchAll } from '@/lib/semantic-search';
import type { Note } from '@/lib/types';
import { fonts, lh, makeStyles } from '@/theme';

const hasArabic = (t: string) => /[؀-ۿ]/.test(t);

/**
 * normalize() the text one character at a time, remembering where each output character came from,
 * so a match found in the normalized text can be highlighted in the original (diacritics, alef
 * variants, etc. don't shift the highlight).
 */
function normalizeWithMap(text: string) {
  let out = '';
  const map: number[] = [];
  const chars = Array.from(text);
  let pos = 0;
  for (const ch of chars) {
    const piece = /\s/.test(ch) ? ' ' : normalize(ch);
    for (const c of piece) {
      if (c === ' ' && (out === '' || out.endsWith(' '))) continue;
      out += c;
      map.push(pos);
    }
    pos += ch.length;
  }
  return { out, map };
}

/** [start, end) ranges of the original text that match the query. */
function findRanges(text: string, term: string): [number, number][] {
  const q = normalize(term);
  if (!q) return [];
  const { out, map } = normalizeWithMap(text);
  const ranges: [number, number][] = [];
  let from = 0;
  for (;;) {
    const i = out.indexOf(q, from);
    if (i === -1) break;
    const end = map[i + q.length - 1] + 1;
    ranges.push([map[i], end]);
    from = i + q.length;
  }
  return ranges;
}

function Highlight({ text, term, style, lines = 1 }: { text: string; term: string; style: object; lines?: number }) {
  const st = useSt();
  const ranges = findRanges(text, term);
  const rtl = hasArabic(text);
  const base = [style, rtl && { textAlign: 'right' as const, writingDirection: 'rtl' as const }];
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  ranges.forEach(([a, b], i) => {
    if (a > cursor) parts.push(text.slice(cursor, a));
    parts.push(<Text key={i} style={st.hit}>{text.slice(a, b)}</Text>);
    cursor = b;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <Text style={base} numberOfLines={lines}>{parts}</Text>;
}

/** The part of the note worth showing: the text around the first match, else the first line. */
function snippet(note: Note, term: string) {
  const first = note.body.split('\n')[0];
  const hit = findRanges(note.body, term)[0];
  if (!hit) return first;
  const start = Math.max(0, hit[0] - 30);
  const text = note.body.slice(start, hit[0] + 90).replace(/\s+/g, ' ');
  return (start > 0 ? '…' : '') + text;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** term = '' means no highlight (used for "Related by meaning": those notes may share no words with the query). */
function ResultCard({ note, term, category }: { note: Note; term: string; category: string }) {
  const st = useSt();
  const title = note.title.trim() || 'Untitled note';
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}
      accessibilityLabel={`Open ${title}`}
    >
      <Highlight text={title} term={term} style={st.title} />
      <Highlight text={snippet(note, term)} term={term} style={st.body} lines={2} />
      <View style={st.footer}>
        <Tag text={category} />
        <View style={{ flex: 1 }} />
        <Text style={st.date}>{formatDate(note.createdAt)}</Text>
      </View>
    </Pressable>
  );
}

/** The last "related" answer and the search text it belongs to (an answer for older text is ignored). */
type Related = { term: string; notes: Note[]; offline: boolean };

export default function Search() {
  const st = useSt();
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 150); // don't query on every keystroke
    return () => clearTimeout(t);
  }, [q]);

  const { data: results } = useSearch(term); // exact matches: local, instant, works offline
  const { data: cats } = useCategories();
  const nameOf = (id: string) => cats?.find((c) => c.id === id)?.name ?? 'Unsorted';
  const list = term ? (results ?? []) : [];

  // Related by meaning: waits a bit longer than the exact search (it calls the API), and an older
  // answer is thrown away if the text changed meanwhile.
  const [answer, setAnswer] = useState<Related>({ term: '', notes: [], offline: false });
  useEffect(() => {
    if (term.length < 2) return;
    let alive = true;
    const t = setTimeout(() => {
      searchAll(term).then(
        (r) => alive && setAnswer({ term, notes: r.related, offline: r.offline }),
        () => alive && setAnswer({ term, notes: [], offline: false }),
      );
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [term]);
  const fresh = term.length >= 2 && answer.term === term;
  const related = { notes: fresh ? answer.notes : [], offline: fresh && answer.offline, loading: term.length >= 2 && !fresh };

  const nothingFound = !!term && !!results && !list.length && !related.notes.length && !related.loading;

  return (
    <Page header={<SearchBar lead="back" value={q} onChangeText={setQ} autoFocus />} scroll>
      <H1>Search results</H1>
      <Sub>
        {term
          ? `${list.length} ${list.length === 1 ? 'note' : 'notes'} matching “${term}”`
          : 'Type a word from any note, in English or Arabic.'}
      </Sub>
      <View style={{ height: 18 }} />
      {list.map((n) => (
        <ResultCard key={n.id} note={n} term={term} category={nameOf(n.categoryId)} />
      ))}

      {related.notes.length > 0 ? (
        <>
          <Text style={st.section}>Related by meaning</Text>
          {related.notes.map((n) => (
            <ResultCard key={n.id} note={n} term="" category={nameOf(n.categoryId)} />
          ))}
        </>
      ) : null}

      {related.offline ? <Text style={st.quiet}>Search by meaning needs internet</Text> : null}
      {nothingFound ? <Text style={st.empty}>No notes found.</Text> : null}
    </Page>
  );
}

const useSt = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 17,
    paddingTop: 17,
    paddingBottom: 14,
    marginBottom: 10,
  },
  title: { fontFamily: fonts.medium, fontSize: 18, lineHeight: lh(18), color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 13, lineHeight: lh(13), color: colors.secondary, marginTop: 10 },
  hit: { fontFamily: fonts.semibold, color: colors.accent },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 14, minHeight: 24 },
  date: { fontFamily: fonts.regular, fontSize: 11, color: colors.secondary },
  section: { fontFamily: fonts.semibold, fontSize: 13, color: colors.secondary, marginTop: 14, marginBottom: 10 },
  quiet: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary, marginTop: 14, textAlign: 'center' },
  empty: { fontFamily: fonts.regular, color: colors.secondary, marginTop: 30, textAlign: 'center' },
}));