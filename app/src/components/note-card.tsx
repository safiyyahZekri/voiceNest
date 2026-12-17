// One note in a list (category page). Owner: Person A.
// Shows the title (or "Untitled note"), the first line, and either the date or the category tag, plus
// small icons for voice notes and reminders; favourite notes get a small star next to the title. Tapping it opens /note/[id];
// in select mode (06g) it shows a tick square and a tap ticks it instead. Holding it calls onLongPress (starts select mode).
import { Feather, Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { SelectBox } from '@/components/select';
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
  if (!term)
    return (
      <Text style={style} numberOfLines={1}>
        {text}
      </Text>
    );
  const parts = text.split(new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'));
  return (
    <Text style={style} numberOfLines={1}>
      {parts.map((p, i) =>
        p.toLowerCase() === term.toLowerCase() ? (
          <Text key={i} style={st.hit}>
            {p}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

export function NoteCard({
  note,
  showCategory,
  term,
  selecting,
  selected,
  onSelect,
  onLongPress,
}: {
  note: Note;
  showCategory?: boolean;
  term?: string;
  /** Select mode (06g): a tick square on the left; a tap ticks instead of opening. */
  selecting?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  /** Holding a card starts select mode. */
  onLongPress?: () => void;
}) {
  const st = useSt();
  const colors = useTheme();
  const firstLine = note.body.split('\n')[0];
  const title = note.title || 'Untitled note'; // voice notes have no title until they're organized
  return (
    <Pressable
      onPress={selecting ? onSelect : () => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      onLongPress={onLongPress}
      style={({ pressed }) => [st.card, selecting && st.selectingCard, selected && st.selectedCard, pressed && { opacity: 0.8 }]}
      accessibilityLabel={selecting ? title : `Open ${title}`}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: !!selected } : undefined}
    >
      {selecting ? <SelectBox checked={!!selected} /> : null}
      <View style={{ flex: 1 }}>
        <View style={st.titleRow}>
          <Text style={st.title} numberOfLines={1}>
            {title}
          </Text>
          {note.isFavorite ? <Ionicons name="star" size={14} color={colors.accent} accessibilityLabel="Favourite" /> : null}
        </View>
        <Highlight text={firstLine} term={term} />
        <View style={st.footer}>
          {showCategory ? <CategoryTag id={note.categoryId} /> : <Text style={st.date}>{formatDate(note.createdAt)}</Text>}
          <View style={{ flex: 1 }} />
          {showCategory ? <Text style={st.date}>{formatDate(note.createdAt)}</Text> : null}
          {!showCategory && note.source === 'voice' ? <Feather name="activity" size={18} color={colors.secondary} /> : null}
          {!showCategory && note.reminderAt ? (
            <Feather name="bell" size={16} color={colors.secondary} style={{ marginLeft: 8 }} />
          ) : null}
        </View>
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
  selectingCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  selectedCard: { borderWidth: 2, borderColor: colors.primary, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 13 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: fonts.medium, fontSize: 18, lineHeight: lh(18), color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 13, lineHeight: lh(13), color: colors.secondary, marginTop: 10 },
  hit: { fontFamily: fonts.semibold, color: colors.accent },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 14, minHeight: 24 },
  date: { fontFamily: fonts.regular, fontSize: 11, color: colors.secondary, marginRight: 30 },
}));
