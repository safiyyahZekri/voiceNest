// Figma 11 · Search results
import { useState } from 'react';
import { Text, View } from 'react-native';
import { NoteCard } from '@/components/note-card';
import { H1, Page, SearchBar, Sub } from '@/components/ui';
import { search, useStore } from '@/data/store';
import { colors, fonts } from '@/theme';

export default function Search() {
  useStore();
  const [q, setQ] = useState('');
  const results = search(q);

  return (
    <Page header={<SearchBar lead="back" value={q} onChangeText={setQ} autoFocus />} scroll>
      <H1>Search results</H1>
      <Sub>
        {q.trim()
          ? `${results.length} ${results.length === 1 ? 'note' : 'notes'} matching “${q.trim()}”`
          : 'Type a word from any note, in English or Arabic.'}
      </Sub>
      <View style={{ height: 18 }} />
      {results.map((n) => (
        <NoteCard key={n.id} note={n} showCategory term={q.trim()} />
      ))}
      {q.trim() && !results.length ? (
        <Text style={{ fontFamily: fonts.regular, color: colors.secondary, marginTop: 30, textAlign: 'center' }}>
          No notes found.
        </Text>
      ) : null}
    </Page>
  );
}
