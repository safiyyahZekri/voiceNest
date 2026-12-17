// Select mode for lists, and the 10-second Undo bar after deleting (canvas 06g / 06h / 05c / 05d).
// - useSelection(): which ids are ticked; Android's back button leaves select mode first.
// - SelectHeader: replaces the search header while selecting ("✕  2 selected  Select all").
// - SelectBox: the tick square shown on a card or row while selecting.
// - SelectButton: the small "Select" pill next to a page title.
// - useUndo(): show(text, undo, finish) puts up "… · Undo" for 10 s; finish() runs when it goes away
//   (time out, another delete, or leaving the screen), undo() when Undo is tapped.
import { Feather } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, Text, View } from 'react-native';
import { Toast } from '@/components/ui';
import type { ID } from '@/lib/types';
import { fonts, lh, makeStyles, space, useTheme } from '@/theme';

export function useSelection() {
  const [active, setActive] = useState(false);
  const [ids, setIds] = useState<Set<ID>>(new Set());
  const stop = () => {
    setActive(false);
    setIds(new Set());
  };
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActive(false);
      setIds(new Set());
      return true;
    });
    return () => sub.remove();
  }, [active]);
  return {
    active,
    ids,
    count: ids.size,
    has: (id: ID) => ids.has(id),
    start: (id?: ID) => {
      setActive(true);
      setIds(new Set(id ? [id] : []));
    },
    toggle: (id: ID) =>
      setIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    setAll: (all: ID[]) => setIds(new Set(all)),
    stop,
  };
}

export function SelectHeader({
  count,
  total,
  onAll,
  onStop,
}: {
  count: number;
  total: number;
  onAll: (all: boolean) => void;
  onStop: () => void;
}) {
  const s = useS();
  const colors = useTheme();
  const all = total > 0 && count === total;
  return (
    <View style={s.header}>
      <Pressable onPress={onStop} style={s.round} accessibilityLabel="Stop selecting">
        <Feather name="x" size={22} color={colors.text} />
      </Pressable>
      <Text style={s.count} accessibilityLiveRegion="polite">
        {count} selected
      </Text>
      <Pressable onPress={() => onAll(!all)} hitSlop={8} style={s.allBtn} accessibilityRole="button">
        <Text style={s.allText}>{all ? 'Clear' : 'Select all'}</Text>
      </Pressable>
    </View>
  );
}

export function SelectBox({ checked }: { checked: boolean }) {
  const s = useS();
  const colors = useTheme();
  return (
    <View style={[s.box, checked && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
      {checked ? <Feather name="check" size={15} color={colors.inverse} /> : null}
    </View>
  );
}

export function SelectButton({ onPress }: { onPress: () => void }) {
  const s = useS();
  return (
    <Pressable onPress={onPress} style={s.selectBtn} accessibilityRole="button" accessibilityHint="Pick notes to move or delete">
      <Text style={s.selectText}>Select</Text>
    </Pressable>
  );
}

type Pending = { key: number; text: string; undo: () => unknown; finish: () => unknown };

export function useUndo() {
  const [shown, setShown] = useState<Pending | null>(null);
  const current = useRef<Pending | null>(null);
  // Leaving the screen with the bar up: the delete is final.
  useEffect(() => () => void current.current?.finish(), []);
  const close = (run: 'undo' | 'finish') => {
    const p = current.current;
    current.current = null;
    setShown(null);
    if (p) void p[run]();
  };
  const show = (text: string, undo: () => unknown, finish: () => unknown) => {
    if (current.current) void current.current.finish(); // an earlier delete becomes final
    const p = { key: Date.now(), text, undo, finish };
    current.current = p;
    setShown(p);
  };
  const element = shown ? (
    <Toast
      key={shown.key}
      text={shown.text}
      icon="trash-2"
      action="Undo"
      seconds={10}
      onAction={() => close('undo')}
      onTimeout={() => close('finish')}
    />
  ) : null;
  return { show, element };
}

const useS = makeStyles((colors) => ({
  header: { height: 100, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.page, gap: 14 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { flex: 1, fontFamily: fonts.medium, fontSize: 17, lineHeight: lh(17), color: colors.text },
  allBtn: { height: 44, justifyContent: 'center', paddingHorizontal: 4 },
  allText: { fontFamily: fonts.medium, fontSize: 14, color: colors.primary },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  selectText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
}));
