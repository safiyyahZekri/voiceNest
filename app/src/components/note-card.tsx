import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { categoryName, formatDate, type Note } from '@/data/store';
import { colors, fonts, lh } from '@/theme';
import { Tag } from './ui';

const hasArabic = (t: string) => /[؀-ۿ]/.test(t);

/** Splits text so the search term can be bolded in accent colour (Figma 11 · Search results). */
function Highlight({ text, term }: { text: string; term?: string }) {
  const rtl = hasArabic(text);
  const style = [st.body, rtl && { textAlign: 'right' as const, writingDirection: 'rtl' as const }];
  if (!term) return <Text style={style} numberOfLines={1}>{text}</Text>;
  const parts = text.split(new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'));
  return (
    <Text style={style} numberOfLines={1}>
      {parts.map((p, i) =>
        p.toLowerCase() === term.toLowerCase() ? (
          <Text key={i} style={st.hit}>{p}</Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

export function NoteCard({ note, showCategory, term }: { note: Note; showCategory?: boolean; term?: string }) {
  const firstLine = note.body.split('\n')[0];
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}
      accessibilityLabel={`Open ${note.title}`}
    >
      <Text style={st.title} numberOfLines={1}>{note.title}</Text>
      <Highlight text={firstLine} term={term} />
      <View style={st.footer}>
        {showCategory ? <Tag text={categoryName(note.categoryId)} /> : <Text style={st.date}>{formatDate(note.createdAt)}</Text>}
        <View style={{ flex: 1 }} />
        {showCategory ? <Text style={st.date}>{formatDate(note.createdAt)}</Text> : null}
        {!showCategory && note.fromVoice ? <Feather name="activity" size={18} color={colors.secondary} /> : null}
        {!showCategory && note.reminder ? <Feather name="bell" size={16} color={colors.secondary} style={{ marginLeft: 8 }} /> : null}
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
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
  date: { fontFamily: fonts.regular, fontSize: 11, color: colors.secondary, marginRight: 30 },
});
