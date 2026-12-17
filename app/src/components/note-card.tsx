// One note in a list (category page). Owner: Person A.
// Shows the title (or "Untitled note"), the first line, and either the date or the category tag, plus
// small icons for voice notes and reminders; favourite notes get a small star next to the title. Tapping it opens /note/[id].
import { Feather, Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useCategories } from '@/lib/hooks';
import type { Note } from '@/lib/types';
import { fonts, lh, makeStyles, useTheme } from '@/theme';
import { Tag } from './ui';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function CategoryTag({ id }: { id: string }) {
  const { data } = useCategories();
  return <Tag text={data?.find((c) => c.id === id)?.name ?? ''} />;
}
const hasArabic = (t: string) => /[؀-ۿ]/.test(t);

/** Splits text so the search term can be bolded in accent colour (Figma 11 · Search results). */
function Highlight({ text, term }: { text: string; term?: string }) {
  const st = useSt();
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
  const st = useSt();
  const colors = useTheme();
  const firstLine = note.body.split('\n')[0];
  const title = note.title || 'Untitled note'; // voice notes have no title until they're organized
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      style={({ pressed }) => [st.card, pressed && { opacity: 0.8 }]}
      accessibilityLabel={`Open ${title}`}
    >
      <View style={st.titleRow}>
        <Text style={st.title} numberOfLines={1}>{title}</Text>
        {note.isFavorite ? <Ionicons name="star" size={14} color={colors.accent} accessibilityLabel="Favourite" /> : null}
      </View>
      <Highlight text={firstLine} term={term} />
      <View style={st.footer}>
        {showCategory ? <CategoryTag id={note.categoryId} /> : <Text style={st.date}>{formatDate(note.createdAt)}</Text>}
        <View style={{ flex: 1 }} />
        {showCategory ? <Text style={st.date}>{formatDate(note.createdAt)}</Text> : null}
        {!showCategory && note.source === 'voice' ? <Feather name="activity" size={18} color={colors.secondary} /> : null}
        {!showCategory && note.reminderAt ? <Feather name="bell" size={16} color={colors.secondary} style={{ marginLeft: 8 }} /> : null}
      </View>
    </Pressable>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: fonts.medium, fontSize: 18, lineHeight: lh(18), color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 13, lineHeight: lh(13), color: colors.secondary, marginTop: 10 },
  hit: { fontFamily: fonts.semibold, color: colors.accent },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 14, minHeight: 24 },
  date: { fontFamily: fonts.regular, fontSize: 11, color: colors.secondary, marginRight: 30 },
}));
