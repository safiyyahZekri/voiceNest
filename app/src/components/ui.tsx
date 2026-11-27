// Shared building blocks that match the Figma components.
import { Feather } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, lh, space } from '@/theme';

export type IconName = ComponentProps<typeof Feather>['name'];
export const nest = require('../../assets/images/nest.png');

const go = (to?: Href) => (to ? router.push(to) : router.back());

/* ---------- Page shell: Navigation (100) / Main / Actions (100) ---------- */
export function Page({
  header,
  children,
  actions,
  scroll = false,
}: {
  header?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  scroll?: boolean;
}) {
  const Body = scroll ? ScrollView : View;
  const typing = useKeyboardVisible();
  return (
    <SafeAreaView style={s.page} edges={['top', 'bottom']}>
      {/* Android is edge-to-edge (SDK 58), so the window no longer shrinks for the keyboard:
          pad the page ourselves on both platforms. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {header}
        <Body
          style={s.main}
          contentContainerStyle={scroll ? { paddingBottom: 24 } : undefined}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </Body>
        {/* While typing, give the text the room: the buttons come back when the keyboard closes. */}
        {actions && !typing ? <View style={s.actions}>{actions}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

/* ---------- Header with round back button, title, and "voiceNest" ---------- */
export function TopBar({ title, back }: { title: string; back?: Href }) {
  return (
    <View style={s.topBar}>
      <Pressable accessibilityLabel="Back" onPress={() => go(back)} style={s.backBtn} hitSlop={8}>
        <Feather name="chevron-left" size={22} color={colors.text} />
      </Pressable>
      <Text style={s.topTitle}>{title}</Text>
      <Text style={s.brandSmall}>voiceNest</Text>
    </View>
  );
}

/* ---------- Header with a round leading button + search field ---------- */
export function SearchBar({
  lead,
  value,
  onChangeText,
  autoFocus,
}: {
  lead: 'logo' | 'add' | 'back';
  value?: string;
  onChangeText?: (t: string) => void;
  autoFocus?: boolean;
}) {
  const leadEl =
    lead === 'logo' ? (
      <Pressable accessibilityLabel="Your categories" onPress={() => go('/categories')} style={s.logoBtn}>
        <Image source={nest} style={{ width: 32, height: 20 }} resizeMode="contain" />
      </Pressable>
    ) : lead === 'add' ? (
      <Pressable accessibilityLabel="New voice note" onPress={() => go('/recording')} style={s.addBtn}>
        <Feather name="plus" size={22} color={colors.inverse} />
      </Pressable>
    ) : (
      <Pressable accessibilityLabel="Back" onPress={() => go()} style={s.backBtn}>
        <Feather name="chevron-left" size={22} color={colors.text} />
      </Pressable>
    );

  const editable = !!onChangeText;
  return (
    <View style={s.searchRow}>
      {leadEl}
      <Pressable style={s.search} onPress={editable ? undefined : () => go('/search')}>
        <Feather name="search" size={20} color={colors.secondary} />
        {editable ? (
          <TextInput
            value={value}
            onChangeText={onChangeText}
            autoFocus={autoFocus}
            placeholder="Search notes"
            placeholderTextColor={colors.secondary}
            style={s.searchInput}
            returnKeyType="search"
          />
        ) : (
          <Text style={s.searchText}>Search notes</Text>
        )}
      </Pressable>
    </View>
  );
}

/* ---------- Buttons ---------- */
export function PrimaryButton({ label, onPress, style }: { label: string; onPress: () => void; style?: ViewStyle }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.primary, pressed && { opacity: 0.85 }, style]}>
      <Text style={s.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function OutlineButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.outline, pressed && { opacity: 0.7 }]}>
      <Text style={s.outlineText}>{label}</Text>
    </Pressable>
  );
}

export function IconSquare({ icon, onPress, label, size = 22 }: { icon: IconName; onPress: () => void; label: string; size?: number }) {
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} style={s.iconSquare}>
      <Feather name={icon} size={size} color={colors.primary} />
    </Pressable>
  );
}

/* ---------- Headings ---------- */
export function H1({ children, center }: { children: ReactNode; center?: boolean }) {
  return <Text style={[s.h1, center && { textAlign: 'center' }]}>{children}</Text>;
}
export function Sub({ children, center, size = 14 }: { children: ReactNode; center?: boolean; size?: number }) {
  return (
    <Text style={[s.sub, { fontSize: size, lineHeight: lh(size) }, center && { textAlign: 'center' }]}>{children}</Text>
  );
}
export function Label({ children }: { children: ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
}

/* ---------- Editing toolbar (visual only for now) ---------- */
export function EditingToolbar({ onDone }: { onDone?: () => void }) {
  const tools: IconName[] = ['check-square', 'grid', 'paperclip', 'edit-3'];
  return (
    <View style={s.toolbar}>
      <Text style={s.toolAa}>Aa</Text>
      {tools.map((t) => (
        <Feather key={t} name={t} size={22} color={colors.text} style={s.tool} />
      ))}
      <Pressable onPress={onDone} hitSlop={8} style={s.tool}>
        <Feather name="x" size={22} color={colors.secondary} />
      </Pressable>
    </View>
  );
}

/* ---------- Note editor card ---------- */
export function NoteEditor({ value, onChangeText }: { value: string; onChangeText: (t: string) => void }) {
  const typing = useKeyboardVisible();
  return (
    <View style={s.editor}>
      <TextInput
        multiline
        value={value}
        onChangeText={onChangeText}
        style={s.editorInput}
        textAlignVertical="top"
        placeholder="Start typing…"
        placeholderTextColor={colors.secondary}
      />
      {typing ? null : <EditingToolbar />}
    </View>
  );
}

/* ---------- Chip / tag ---------- */
export function Tag({ text }: { text: string }) {
  return (
    <View style={s.tag}>
      <Text style={s.tagText}>{text}</Text>
    </View>
  );
}

export function Pill({ text, selected, onPress }: { text: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.pill, selected && s.pillOn]}>
      <Text style={[s.pillText, selected && { color: colors.inverse }]}>{text}</Text>
    </Pressable>
  );
}

/* ---------- Radio list of categories (Figma "Category choice") ---------- */
export function CategoryChoice({
  options,
  selected,
  suggested,
  onSelect,
}: {
  options: { id: string; name: string }[];
  selected: string;
  suggested?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={s.choiceBox}>
      {options.map((o, i) => {
        const on = o.id === selected;
        return (
          <Pressable key={o.id} onPress={() => onSelect(o.id)} style={[s.choiceRow, i < options.length - 1 && s.divider]}>
            <Text style={s.choiceText}>{o.name}</Text>
            {o.id === suggested ? (
              <View style={s.suggested}>
                <Text style={s.suggestedText}>Suggested</Text>
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            <View style={[s.radio, on && { borderColor: colors.primary }]}>
              {on ? <View style={s.radioDot} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Checkbox({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  return (
    <Pressable onPress={onToggle} style={s.checkRow} accessibilityRole="checkbox" accessibilityState={{ checked }}>
      <View style={[s.checkbox, checked && s.checkboxOn]}>
        {checked ? <Feather name="check" size={16} color={colors.inverse} /> : null}
      </View>
      <Text style={s.checkLabel}>{label}</Text>
    </Pressable>
  );
}

/* ---------- Bottom sheet wrapper (used for modals) ---------- */
export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <View style={s.sheetBackdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={s.sheet}>
        <View style={s.sheetHandle} />
        <Text style={s.sheetTitle}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  main: { flex: 1, paddingHorizontal: space.page },
  actions: { paddingHorizontal: space.page, paddingTop: 12, paddingBottom: 16, gap: 10 },

  topBar: { height: 100, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.page, paddingTop: 0 },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { marginLeft: 16, flex: 1, fontFamily: fonts.medium, fontSize: 15, lineHeight: lh(15), color: colors.text },
  brandSmall: { fontFamily: fonts.medium, fontSize: 12, color: colors.secondary, marginRight: 24 },

  searchRow: { height: 100, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.page, gap: 12 },
  logoBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  search: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: colors.muted,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
  },
  searchText: { fontFamily: fonts.regular, fontSize: 14, color: colors.secondary },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.text, paddingVertical: 0 },

  primary: { height: 52, borderRadius: 8, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flex: 1 },
  primaryText: { fontFamily: fonts.medium, fontSize: 15, color: colors.inverse },
  outline: { height: 52, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  outlineText: { fontFamily: fonts.medium, fontSize: 14, color: colors.secondary },
  iconSquare: {
    width: 56,
    height: 52,
    borderRadius: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  h1: { fontFamily: fonts.medium, fontSize: 27, lineHeight: lh(27), color: colors.text },
  sub: { fontFamily: fonts.regular, color: colors.secondary, marginTop: 4 },
  label: { fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 0.4, color: colors.secondary, marginTop: 16, marginBottom: 6 },

  toolbar: { height: 56, backgroundColor: colors.muted, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  toolAa: { fontFamily: fonts.regular, fontSize: 25, color: colors.text },
  tool: { padding: 12 },

  editor: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    overflow: 'hidden',
    marginTop: 20,
    marginBottom: 12,
  },
  editorInput: {
    flex: 1,
    paddingHorizontal: 19,
    paddingTop: 21,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: lh(16),
    color: colors.text,
  },

  tag: { alignSelf: 'flex-start', backgroundColor: colors.chip, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 5 },
  tagText: { fontFamily: fonts.regular, fontSize: 11, color: colors.accent },

  pill: {
    height: 32,
    borderRadius: 16,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    justifyContent: 'center',
  },
  pillOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillText: { fontFamily: fonts.medium, fontSize: 11, color: colors.secondary },

  choiceBox: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden' },
  choiceRow: { height: 44, flexDirection: 'row', alignItems: 'center', marginHorizontal: 16 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  choiceText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text, width: 150 },
  suggested: { backgroundColor: colors.chip, borderRadius: 11, height: 22, paddingHorizontal: 8, justifyContent: 'center' },
  suggestedText: { fontFamily: fonts.medium, fontSize: 11, color: colors.accent },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },

  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 32 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },

  sheetBackdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(46,53,36,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, paddingBottom: 36, gap: 12 },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 4 },
  sheetTitle: { fontFamily: fonts.medium, fontSize: 19, color: colors.text },
});
