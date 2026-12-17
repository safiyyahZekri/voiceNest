// Shared building blocks that match the Figma components. Colours come from the current theme (useTheme).
// - Page / TopBar / SearchBar: the 100 / main / 100 layout. SearchBar's nest logo opens the nest menu
//   (01c2 / 06f2: Home, Next reminders with its count, the category you're in, All categories, Settings).
// - Buttons, headings, Pill, Checkbox, Toggle, CategoryChoice / RadioList, SettingsRow.
// - Sheet (bottom sheet) and Dialog (centred card): both close with Android's back button.
// - Toast: a bar at the bottom; with `seconds` it shows a shrinking progress line and calls onTimeout.
// - NoteEditor: plain-text note editor with checklist + favourite icons and tappable ☐/☑ lines.
// - SearchBar `tour` and NoteEditor `tourId` mark controls for the first-time tours (components/tour.tsx).
// - NestLogo: nest.png tinted with the theme's logo colour.
import { Feather, FontAwesome } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Switch,
  View,
  useWindowDimensions,
  type TextInputInstance,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCategories, useUpcomingReminders } from '@/lib/hooks';
import { fonts, lh, makeStyles, space, useTheme } from '@/theme';
import { tourTarget } from './tour';

export type IconName = ComponentProps<typeof Feather>['name'];
export const nest = require('../../assets/images/nest.png');

// Back to Home pops the screens above it (so a screen can ask before it's left) instead of stacking Home again.
const go = (to?: Href) => (!to ? router.back() : to === '/' ? router.dismissTo('/') : router.push(to));

/** The nest logo, tinted for the current theme (light themes: text colour, dark themes: primary). */
export function NestLogo({ width = 32 }: { width?: number }) {
  const colors = useTheme();
  return (
    <Image
      source={nest}
      style={{ width, height: Math.round(width * 0.62), tintColor: colors.logo }}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
    />
  );
}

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
  const s = useS();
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
  const s = useS();
  const colors = useTheme();
  return (
    <View style={s.topBar}>
      <Pressable accessibilityLabel="Back" onPress={() => go(back)} style={s.backBtn} hitSlop={8}>
        <Feather name="chevron-left" size={22} color={colors.text} />
      </Pressable>
      <Text style={s.topTitle}>{title}</Text>
    </View>
  );
}

/* ---------- Header with a round leading button + search field ---------- */
// `here` says which screen this is, so the nest menu (06f) can tick it: 'home', 'categories', 'favorites', 'reminders'
// or a category id.
export function SearchBar({
  lead,
  here = 'home',
  value,
  onChangeText,
  autoFocus,
  tour,
}: {
  lead: 'logo' | 'back';
  here?: string;
  value?: string;
  onChangeText?: (t: string) => void;
  autoFocus?: boolean;
  /** Home only: the tour lights up the nest logo and the search field. */
  tour?: boolean;
}) {
  const s = useS();
  const colors = useTheme();
  const [menu, setMenu] = useState(false);
  const leadEl =
    lead === 'logo' ? (
      <Pressable
        accessibilityLabel="Open your nest"
        accessibilityHint="Home, your categories and Settings"
        onPress={() => setMenu(true)}
        style={({ pressed }) => [s.logoBtn, (pressed || menu) && { backgroundColor: colors.muted }]}
        {...tourTarget(tour ? 'home.nest' : undefined)}
      >
        <NestLogo />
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
      {menu ? <NestMenu here={here} onClose={() => setMenu(false)} /> : null}
      <Pressable
        style={s.search}
        onPress={editable ? undefined : () => go('/search')}
        {...tourTarget(tour ? 'home.search' : undefined)}
      >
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

/* ---------- Nest menu (01c2 / 06f2): Home, Next reminders, the category you're in, All categories, Settings ---------- */
function NestMenu({ here, onClose }: { here: string; onClose: () => void }) {
  const s = useS();
  const colors = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { data: categories } = useCategories();
  const { data: reminders } = useUpcomingReminders();
  // From Home a list opens on top; from one list to another it replaces, so Back still leads Home.
  const open = (to: Href) => {
    onClose();
    if (to === '/') router.dismissTo('/');
    else if (here === 'home' || to === '/settings') router.push(to);
    else router.replace(to);
  };
  type Row = { key: string; label: string; to: Href; icon: ReactNode; count?: number; current: boolean };
  const icon = (name: IconName, color = colors.accent) => <Feather name={name} size={20} color={color} />;
  const inCategory = categories?.find((c) => c.id === here);
  const top: Row[] = [
    ...(here === 'home'
      ? []
      : [{ key: 'home', label: 'Home', to: '/' as Href, icon: icon('home', colors.primary), current: false }]),
    {
      key: 'reminders',
      label: 'Next reminders',
      to: '/reminders',
      icon: icon('bell', colors.primary),
      count: reminders?.length ?? 0,
      current: here === 'reminders',
    },
  ];
  // Only the category you're in (ticked) and All categories: the full list lives on Your categories.
  const cats: Row[] = [
    ...(inCategory
      ? [
          {
            key: inCategory.id,
            label: inCategory.name,
            to: { pathname: '/category/[id]', params: { id: inCategory.id } } as Href,
            icon: icon(inCategory.isSystem ? 'inbox' : 'folder'),
            count: inCategory.noteCount,
            current: true,
          },
        ]
      : []),
    ...(here === 'favorites'
      ? [
          {
            key: 'fav',
            label: 'Favourites',
            to: '/favorites' as Href,
            icon: <FontAwesome name="star" size={20} color={colors.accent} />,
            current: true,
          },
        ]
      : []),
    {
      key: 'all',
      label: 'All categories',
      to: '/categories',
      icon: icon('grid', colors.primary),
      current: here === 'categories',
    },
  ];
  const bottom: Row[] = [
    { key: 'settings', label: 'Settings', to: '/settings', icon: icon('settings', colors.primary), current: false },
  ];
  const row = (r: Row, last = false) => (
    <Pressable
      key={r.key}
      onPress={() => (r.current ? onClose() : open(r.to))}
      accessibilityRole="menuitem"
      accessibilityState={{ selected: r.current }}
      style={({ pressed }) => [
        s.menuRow,
        !last && s.divider,
        r.current && { backgroundColor: colors.halo },
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      {r.icon}
      <Text style={[s.menuText, { flex: 1 }, r.current && { fontFamily: fonts.semibold }]} numberOfLines={1}>
        {r.label}
      </Text>
      {r.current ? (
        <Feather name="check" size={18} color={colors.primary} />
      ) : r.count !== undefined ? (
        <Text style={s.menuCount}>{r.count}</Text>
      ) : null}
    </Pressable>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        onPress={onClose}
        accessibilityLabel="Close menu"
      />
      <View style={[s.menu, { top: insets.top + 80, maxHeight: height - insets.top - 120 }]} accessibilityRole="menu">
        <ScrollView>
          {top.map((r) => row(r))}
          <Text style={s.menuLabel}>CATEGORIES</Text>
          {cats.map((r) => row(r))}
          {bottom.map((r, i) => row(r, i === bottom.length - 1))}
        </ScrollView>
      </View>
    </Modal>
  );
}

/* ---------- Buttons ---------- */
export function PrimaryButton({
  label,
  onPress,
  style,
  icon,
}: {
  label: string;
  onPress: () => void;
  style?: ViewStyle;
  icon?: IconName;
}) {
  const s = useS();
  const colors = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.primary, icon && s.withIcon, pressed && { opacity: 0.85 }, style]}>
      {icon ? <Feather name={icon} size={20} color={colors.inverse} /> : null}
      <Text style={s.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function OutlineButton({ label, onPress }: { label: string; onPress: () => void }) {
  const s = useS();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.outline, pressed && { opacity: 0.7 }]}>
      <Text style={s.outlineText}>{label}</Text>
    </Pressable>
  );
}

export function IconSquare({
  icon,
  onPress,
  label,
  size = 22,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  size?: number;
}) {
  const s = useS();
  const colors = useTheme();
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} style={s.iconSquare}>
      <Feather name={icon} size={size} color={colors.primary} />
    </Pressable>
  );
}

/* ---------- Headings ---------- */
export function H1({ children, center }: { children: ReactNode; center?: boolean }) {
  const s = useS();
  return <Text style={[s.h1, center && { textAlign: 'center' }]}>{children}</Text>;
}
export function Sub({ children, center, size = 14 }: { children: ReactNode; center?: boolean; size?: number }) {
  const s = useS();
  return <Text style={[s.sub, { fontSize: size, lineHeight: lh(size) }, center && { textAlign: 'center' }]}>{children}</Text>;
}
export function Label({ children }: { children: ReactNode }) {
  const s = useS();
  return <Text style={s.label}>{children}</Text>;
}

/* ---------- Note editor card ---------- */
// Icons in the card's top-right corner: split (scissors; only when onSplit is passed), checklist, and
// favourite (star; hidden when no onToggleFavorite is passed). Checklists are plain text (CLAUDE.md): a line starting "☐ " is an open
// item, "☑ " a done one. While the keyboard is closed and the note has items, lines show as tappable
// checkboxes; tapping anywhere else opens the keyboard on that line. Enter on an item starts the next
// item; Enter on an empty item ends the list.
const OPEN = '☐ ';
const DONE = '☑ ';
const isItem = (line: string) => line.startsWith(OPEN) || line.startsWith(DONE);

/** If `next` is `prev` with one "\n" typed in, where? (Prefers the cursor; -1 if it wasn't an Enter.) */
function newlineAt(prev: string, next: string, cursor: number): number {
  if (next.length !== prev.length + 1) return -1;
  const fits = (i: number) => next[i] === '\n' && next.slice(0, i) === prev.slice(0, i) && next.slice(i + 1) === prev.slice(i);
  if (fits(cursor)) return cursor;
  let i = 0;
  while (i < prev.length && next[i] === prev[i]) i++;
  if (!fits(i)) return -1;
  while (i > 0 && next[i - 1] === '\n') i--; // "a\n|\n" vs "a|\n\n" are the same text: take the earliest
  return i;
}

export function NoteEditor({
  value,
  onChangeText,
  favorite = false,
  onToggleFavorite,
  onSplit,
  tourId,
}: {
  value: string;
  onChangeText: (t: string) => void;
  favorite?: boolean;
  onToggleFavorite?: () => void;
  /** Shows a scissors icon: split this text into several notes. */
  onSplit?: () => void;
  /** Lets a first-time tour light up the icons in the corner (components/tour.tsx). */
  tourId?: string;
}) {
  const s = useS();
  const colors = useTheme();
  const input = useRef<TextInputInstance>(null);
  const cursor = useRef(value.length); // last known caret position
  const caretAfterFocus = useRef<number | null>(null);
  const [editing, setEditing] = useState(false);
  const lines = value.split('\n');
  const showChecks = !editing && lines.some(isItem);

  // Closing the keyboard (back button / swipe) also leaves edit mode, so the checkboxes come back.
  useEffect(() => {
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      input.current?.blur();
      setEditing(false);
    });
    return () => hide.remove();
  }, []);

  const placeCaret = (at: number) => setTimeout(() => input.current?.setSelection(at, at), 0);

  /** Opens the keyboard with the caret at `at`. */
  const editAt = (at: number) => {
    caretAfterFocus.current = at;
    if (editing) placeCaret(at);
    else {
      setEditing(true); // read view → TextInput (mounts with autoFocus)
      input.current?.focus(); // or it was already mounted
    }
  };

  const change = (t: string) => {
    const at = newlineAt(value, t, cursor.current);
    if (at >= 0) {
      const lineStart = t.lastIndexOf('\n', at - 1) + 1;
      const line = t.slice(lineStart, at);
      if (line.trim() === OPEN.trim() || line.trim() === DONE.trim()) {
        // Enter on an empty item: drop the marker, end the list.
        onChangeText(t.slice(0, lineStart) + t.slice(at + 1));
        cursor.current = lineStart;
        return placeCaret(lineStart);
      }
      if (isItem(line)) {
        const caret = at + 1 + OPEN.length;
        onChangeText(t.slice(0, at + 1) + OPEN + t.slice(at + 1));
        cursor.current = caret;
        return placeCaret(caret);
      }
    }
    onChangeText(t);
  };

  /** Checklist icon: turns the current line into an item, or starts a new item under an existing one. */
  const addItem = () => {
    let next: string;
    let caret: number;
    if (!editing) {
      // Keyboard closed: a new item at the end.
      const sep = value === '' || value.endsWith('\n') ? '' : '\n';
      next = value + sep + OPEN;
      caret = next.length;
    } else {
      const at = Math.min(cursor.current, value.length);
      const lineStart = value.lastIndexOf('\n', at - 1) + 1;
      const nl = value.indexOf('\n', at);
      const lineEnd = nl === -1 ? value.length : nl;
      if (isItem(value.slice(lineStart, lineEnd))) {
        next = value.slice(0, lineEnd) + '\n' + OPEN + value.slice(lineEnd);
        caret = lineEnd + 1 + OPEN.length;
      } else {
        next = value.slice(0, lineStart) + OPEN + value.slice(lineStart);
        caret = lineEnd + OPEN.length;
      }
    }
    onChangeText(next);
    cursor.current = caret;
    editAt(caret);
  };

  /** Read view: ☐ ↔ ☑ on line i. */
  const toggle = (i: number) => {
    const next = [...lines];
    next[i] = (next[i].startsWith(OPEN) ? DONE : OPEN) + next[i].slice(OPEN.length);
    onChangeText(next.join('\n'));
  };

  /** Where line i ends in the text (caret goes there when the line is tapped). */
  const endOfLine = (i: number) => lines.slice(0, i + 1).reduce((n, l) => n + l.length + 1, 0) - 1;

  return (
    <View style={s.editor}>
      <View style={s.editorIcons} {...tourTarget(tourId)}>
        {onSplit ? (
          <Pressable accessibilityLabel="Split into several notes" onPress={onSplit} hitSlop={8} style={s.editorIcon}>
            <Feather name="scissors" size={20} color={colors.primary} />
          </Pressable>
        ) : null}
        <Pressable accessibilityLabel="Add checklist item" onPress={addItem} hitSlop={8} style={s.editorIcon}>
          <Feather name="check-square" size={20} color={colors.primary} />
        </Pressable>
        {onToggleFavorite ? (
          <Pressable
            accessibilityLabel={favorite ? 'Remove from favourites' : 'Add to favourites'}
            accessibilityState={{ selected: favorite }}
            onPress={onToggleFavorite}
            hitSlop={8}
            style={s.editorIcon}
          >
            {favorite ? (
              <FontAwesome name="star" size={20} color={colors.accent} />
            ) : (
              <Feather name="star" size={20} color={colors.primary} />
            )}
          </Pressable>
        ) : null}
      </View>
      {showChecks ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={s.editorRead} keyboardShouldPersistTaps="handled">
          {lines.map((line, i) => {
            const item = isItem(line);
            const done = line.startsWith(DONE);
            return (
              <View key={i} style={s.readLine}>
                {item ? (
                  <Pressable
                    onPress={() => toggle(i)}
                    hitSlop={8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: done }}
                    style={[s.checkbox, s.readBox, done && s.checkboxOn]}
                  >
                    {done ? <Feather name="check" size={14} color={colors.inverse} /> : null}
                  </Pressable>
                ) : null}
                <Pressable style={{ flex: 1 }} onPress={() => editAt(endOfLine(i))}>
                  <Text style={[s.readText, done && s.readDone]}>{(item ? line.slice(OPEN.length) : line) || ' '}</Text>
                </Pressable>
              </View>
            );
          })}
          {/* The empty space under the text: tap to keep writing at the end. */}
          <Pressable style={{ flex: 1, minHeight: 80 }} onPress={() => editAt(value.length)} />
        </ScrollView>
      ) : (
        <TextInput
          ref={input}
          multiline
          autoFocus={editing}
          value={value}
          onChangeText={change}
          onSelectionChange={(e) => (cursor.current = e.nativeEvent.selection.start)}
          onFocus={() => {
            setEditing(true);
            const at = caretAfterFocus.current;
            caretAfterFocus.current = null;
            if (at !== null) placeCaret(at);
          }}
          onBlur={() => setEditing(false)}
          style={s.editorInput}
          textAlignVertical="top"
          placeholder="Start typing…"
          placeholderTextColor={colors.secondary}
        />
      )}
    </View>
  );
}

/* ---------- Chip / tag ---------- */
export function Tag({ text }: { text: string }) {
  const s = useS();
  return (
    <View style={s.tag}>
      <Text style={s.tagText}>{text}</Text>
    </View>
  );
}

export function Pill({ text, selected, onPress }: { text: string; selected?: boolean; onPress: () => void }) {
  const s = useS();
  const colors = useTheme();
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
  tag = 'Suggested',
  onSelect,
}: {
  options: { id: string; name: string }[];
  selected: string;
  suggested?: string;
  /** Text of the small tag next to `suggested` ("Suggested", or "This category" when opened from one). */
  tag?: string;
  onSelect: (id: string) => void;
}) {
  const s = useS();
  const colors = useTheme();
  return (
    <View style={s.choiceBox}>
      {options.map((o, i) => {
        const on = o.id === selected;
        return (
          <Pressable key={o.id} onPress={() => onSelect(o.id)} style={[s.choiceRow, i < options.length - 1 && s.divider]}>
            <Text style={s.choiceText} numberOfLines={1}>
              {o.name}
            </Text>
            {o.id === suggested ? (
              <View style={s.suggested}>
                <Text style={s.suggestedText}>{tag}</Text>
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            <View style={[s.radio, on && { borderColor: colors.primary }]}>{on ? <View style={s.radioDot} /> : null}</View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Checkbox({ checked, label, onToggle }: { checked: boolean; label: string; onToggle: () => void }) {
  const s = useS();
  const colors = useTheme();
  return (
    <Pressable onPress={onToggle} style={s.checkRow} accessibilityRole="checkbox" accessibilityState={{ checked }}>
      <View style={[s.checkbox, checked && s.checkboxOn]}>
        {checked ? <Feather name="check" size={16} color={colors.inverse} /> : null}
      </View>
      <Text style={s.checkLabel}>{label}</Text>
    </Pressable>
  );
}

/* ---------- Radio list (settings option sheets) ---------- */
export function RadioList<T extends string | number>({
  options,
  selected,
  onSelect,
}: {
  options: { id: T; label: string; hint?: string; right?: ReactNode }[];
  selected: T | null;
  onSelect: (id: T) => void;
}) {
  const s = useS();
  const colors = useTheme();
  return (
    <View style={s.choiceBox}>
      {options.map((o, i) => {
        const on = o.id === selected;
        return (
          <Pressable
            key={String(o.id)}
            onPress={() => onSelect(o.id)}
            style={[s.radioRow, i < options.length - 1 && s.divider]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.radioLabel}>{o.label}</Text>
              {o.hint ? <Text style={s.radioHint}>{o.hint}</Text> : null}
            </View>
            {o.right}
            <View style={[s.radio, on && { borderColor: colors.primary }]}>{on ? <View style={s.radioDot} /> : null}</View>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------- On/off switch ---------- */
export function Toggle({
  value,
  onChange,
  label,
  disabled,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
  /** Greyed out and can't be flipped (say why next to it). */
  disabled?: boolean;
}) {
  const colors = useTheme();
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      style={disabled ? { opacity: 0.4 } : undefined}
      accessibilityLabel={label}
      trackColor={{ false: colors.border, true: colors.primary }}
      thumbColor={colors.card}
      ios_backgroundColor={colors.border}
    />
  );
}

/* ---------- Settings row (Figma "voiceNest · Settings row") ---------- */
export function SettingsRow({
  label,
  value,
  hint,
  onPress,
  right,
  last,
}: {
  label: string;
  value?: string;
  hint?: string;
  onPress?: () => void;
  right?: ReactNode;
  last?: boolean;
}) {
  const s = useS();
  const colors = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [s.settingsRow, !last && s.divider, pressed && { backgroundColor: colors.muted }]}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <View style={{ flex: 1 }}>
        <Text style={s.settingsLabel}>{label}</Text>
        {hint ? <Text style={s.radioHint}>{hint}</Text> : null}
      </View>
      {value ? (
        <Text style={s.settingsValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {right}
      {onPress ? <Feather name="chevron-right" size={18} color={colors.secondary} /> : null}
    </Pressable>
  );
}

/** A group of SettingsRows in one card, with an optional small caps label above it. */
export function SettingsGroup({ label, children }: { label?: string; children: ReactNode }) {
  const s = useS();
  return (
    <View>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={s.choiceBox}>{children}</View>
    </View>
  );
}

/* ---------- Bottom sheet (closes with the back button or a tap on the dimmed area) ---------- */
export function Sheet({
  title,
  sub,
  children,
  onClose,
}: {
  title: string;
  sub?: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const s = useS();
  const colors = useTheme();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={[s.sheetBackdrop, { backgroundColor: colors.scrim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
          <View style={s.sheet}>
            <View style={s.sheetHandle} />
            <View>
              <Text style={s.sheetTitle}>{title}</Text>
              {sub ? <Text style={s.sheetSub}>{sub}</Text> : null}
            </View>
            {children}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ---------- Dialog: a centred card over the dimmed screen ---------- */
export function Dialog({
  title,
  sub,
  children,
  onClose,
}: {
  title: string;
  sub?: string;
  children: ReactNode;
  onClose?: () => void;
}) {
  const s = useS();
  const colors = useTheme();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose ?? (() => {})} statusBarTranslucent>
      <View style={[s.dialogBackdrop, { backgroundColor: colors.scrim }]}>
        {onClose ? <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" /> : null}
        <View style={s.dialog}>
          <Text style={s.sheetTitle}>{title}</Text>
          {sub ? <Text style={s.sheetSub}>{sub}</Text> : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

/* ---------- Toast / undo bar ---------- */
// Sits at the bottom of the screen (over the actions area). With `seconds`, a line shrinks to zero and
// onTimeout runs at the end (the recording's 10 s Undo). Without it, it fades out after 4 s.
export function Toast({
  text,
  icon,
  action,
  onAction,
  seconds,
  onTimeout,
  bottom = 112,
}: {
  text: string;
  icon?: IconName;
  action?: string;
  onAction?: () => void;
  seconds?: number;
  onTimeout?: () => void;
  bottom?: number;
}) {
  const s = useS();
  const colors = useTheme();
  const [progress] = useState(() => new Animated.Value(1));
  const [opacity] = useState(() => new Animated.Value(0));
  const done = useRef(onTimeout);
  useEffect(() => {
    done.current = onTimeout;
  });
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const ms = (seconds ?? 4) * 1000;
    if (seconds) Animated.timing(progress, { toValue: 0, duration: ms, easing: Easing.linear, useNativeDriver: false }).start();
    const t = setTimeout(() => {
      if (seconds) done.current?.();
      else Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => done.current?.());
    }, ms);
    return () => clearTimeout(t);
  }, [seconds, progress, opacity]);
  return (
    <Animated.View style={[s.toast, { bottom, opacity }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
      <View style={s.toastRow}>
        {icon ? <Feather name={icon} size={18} color={colors.background} /> : null}
        <Text style={s.toastText}>{text}</Text>
        {action && onAction ? (
          <Pressable onPress={onAction} hitSlop={10} style={s.toastAction} accessibilityRole="button">
            <Feather name="rotate-ccw" size={16} color={colors.background} />
            <Text style={s.toastActionText}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
      {seconds ? (
        <Animated.View
          style={[s.toastProgress, { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
        />
      ) : null}
    </Animated.View>
  );
}

const useS = makeStyles((colors) => ({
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

  primary: {
    height: 52,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  primaryText: { fontFamily: fonts.medium, fontSize: 15, color: colors.inverse },
  withIcon: { flexDirection: 'row', gap: 8 },
  outline: {
    height: 52,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  label: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    letterSpacing: 0.4,
    color: colors.secondary,
    marginTop: 16,
    marginBottom: 6,
  },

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
  editorIcons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 4, paddingTop: 8, paddingHorizontal: 8 },
  editorIcon: { padding: 8 },
  editorInput: {
    flex: 1,
    paddingHorizontal: 19,
    paddingTop: 4,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: lh(16),
    color: colors.text,
  },

  editorRead: { flexGrow: 1, paddingHorizontal: 19, paddingTop: 4 },
  readLine: { flexDirection: 'row', alignItems: 'flex-start' },
  readBox: { width: 20, height: 20, marginTop: (lh(16) - 20) / 2, marginRight: 10 },
  readText: { fontFamily: fonts.regular, fontSize: 16, lineHeight: lh(16), color: colors.text },
  readDone: { color: colors.secondary, textDecorationLine: 'line-through' },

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
  choiceText: { fontFamily: fonts.medium, fontSize: 14, color: colors.text, maxWidth: 170, marginRight: 8 },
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

  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheetSub: { fontFamily: fonts.regular, fontSize: 13, lineHeight: lh(13), color: colors.secondary, marginTop: 4 },
  dialogBackdrop: { flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
  dialog: { backgroundColor: colors.background, borderRadius: 20, padding: 24, gap: 12 },

  menu: {
    position: 'absolute',
    left: 24,
    width: 270,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  menuRow: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  menuText: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  menuCount: { fontFamily: fonts.regular, fontSize: 12, color: colors.secondary },
  menuLabel: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    letterSpacing: 0.4,
    color: colors.secondary,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },

  radioRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, paddingVertical: 8 },
  radioLabel: { fontFamily: fonts.medium, fontSize: 14, lineHeight: lh(14), color: colors.text },
  radioHint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: lh(12), color: colors.secondary, marginTop: 2 },

  settingsRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  settingsLabel: { fontFamily: fonts.medium, fontSize: 14, lineHeight: lh(14), color: colors.text },
  settingsValue: { fontFamily: fonts.regular, fontSize: 13, color: colors.secondary, maxWidth: 150 },

  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    backgroundColor: colors.text,
    borderRadius: 12,
    overflow: 'hidden',
  },
  toastRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  toastText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: lh(14), color: colors.background },
  toastAction: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4, paddingHorizontal: 4 },
  toastActionText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.background },
  toastProgress: { height: 3, backgroundColor: colors.accent },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 36,
    gap: 12,
  },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 4 },
  sheetTitle: { fontFamily: fonts.medium, fontSize: 19, color: colors.text },
}));
