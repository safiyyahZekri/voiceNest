// First-time tours (design canvas round 3c: 01e Home, 03g Review and save).
//
// The screen is dimmed except for a lit "hole" around one real control; a bubble next to it says what the
// control does, with "N of M", Skip tour and Next. A step without a target is a centred card (the last step
// of each tour) with a full-width button.
// - Screens mark controls by spreading tourTarget('id') on a View or Pressable; the tour measures them with
//   measureInWindow when their step comes up. A target that isn't on screen gets the centred card instead.
// - The tour draws inside the screen (render <Tour> as the screen root's last child), so it measures its own
//   position in the same window as the controls: a Modal is a window of its own, and on some phones the app's
//   window starts below the status bar, which put every hole one status bar too high.
// - A step's onEnter / onLeave can change the screen (03g step 4 opens the Reminder sheet). That step's target is
//   inside the sheet's Modal, so the tour hides while onEnter runs and comes back in a Modal of its own, on top.
// - Taps on the dimmed area do nothing. Android Back = Skip tour. Skip, or the last button, calls onDone.
// - The dimmed layer is one SVG path with the hole cut out (even-odd fill), so Android draws no seams.
// - homeTour() and editTour() hold the words. Which tours were seen is in settings (homeTourDone /
//   editTourDone); Settings › Help › "Show the tours again" clears both.
import { Feather } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { fonts, lh, makeStyles, useTheme } from '@/theme';
import type { IconName } from './ui';

type Target = ComponentRef<typeof View>;
const targets = new Map<string, Target>();

/** Spread on a View or Pressable to let a tour light it up: `<View {...tourTarget('home.mic')}>`. No id = nothing. */
export function tourTarget(id?: string) {
  if (!id) return {};
  let mine: Target | null = null;
  return {
    collapsable: false as const,
    ref: (v: Target | null) => {
      if (v) {
        mine = v;
        targets.set(id, v);
      } else if (mine && targets.get(id) === mine) {
        targets.delete(id);
        mine = null;
      }
    },
  };
}

export type TourRow = { icon: IconName; title?: string; text: string };
export type TourStep = {
  /** tourTarget id to light up; none = a centred card. */
  target?: string;
  /** A round hole (the mic, the nest logo). */
  round?: boolean;
  title: string;
  body?: string;
  more?: string;
  rows?: TourRow[];
  /** Centred card's button (default "Next"). */
  button?: string;
  onEnter?: () => void;
  onLeave?: () => void;
};

type Rect = { x: number; y: number; w: number; h: number };

/** SVG path of a rounded rectangle (a circle when r is half its size), grown by `out` on every side. */
function rounded({ x, y, w, h, r }: Rect & { r: number }, out: number): string {
  const [l, t, R, B] = [x - out, y - out, x + w + out, y + h + out];
  const c = Math.min(r + out, (R - l) / 2, (B - t) / 2);
  return `M${l + c} ${t}H${R - c}A${c} ${c} 0 0 1 ${R} ${t + c}V${B - c}A${c} ${c} 0 0 1 ${R - c} ${B}H${l + c}A${c} ${c} 0 0 1 ${l} ${B - c}V${t + c}A${c} ${c} 0 0 1 ${l + c} ${t}Z`;
}

const GAP = 14; // between the hole and the bubble
const PAD = 6; // around the lit control

export function Tour({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const st = useSt();
  const colors = useTheme();
  const win = useWindowDimensions();
  const [size, setSize] = useState({ w: win.width, h: win.height }); // the overlay's own size (bars included)
  const W = size.w;
  const H = size.h;
  const [i, setI] = useState(0);
  const [visible, setVisible] = useState(false);
  const [hole, setHole] = useState<Rect | null>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 }); // where the overlay itself sits in the window
  const root = useRef<Target>(null);
  const step = steps[i];

  useEffect(() => {
    let alive = true;
    const enter = step.onEnter;
    enter?.(); // next() already hid the tour, so the sheet this opens can't cover it
    // The first step waits for the screen to settle; a step that opened a sheet waits for it to appear.
    const wait = enter ? 450 : i === 0 ? 500 : 0;
    const t = setTimeout(() => {
      const v = step.target ? targets.get(step.target) : undefined;
      if (!v) {
        setHole(null);
        setVisible(true);
        return;
      }
      v.measureInWindow((x, y, w, h) => {
        if (!alive) return;
        setHole(w > 0 && h > 0 ? { x, y, w, h } : null);
        setVisible(true);
      });
    }, wait);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // Runs once per step: `step` is steps[i].
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  const leave = () => step.onLeave?.();
  const next = () => {
    leave();
    if (i + 1 >= steps.length) return onDone();
    if (steps[i + 1].onEnter) setVisible(false);
    setI(i + 1);
  };
  const skip = useCallback(() => {
    step.onLeave?.();
    onDone();
  }, [step, onDone]);

  // Android Back = Skip (in a Modal, onRequestClose does it).
  const inModal = !!step.onEnter;
  useEffect(() => {
    if (!visible || inModal) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      skip();
      return true;
    });
    return () => sub.remove();
  }, [visible, inModal, skip]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
    root.current?.measureInWindow((x, y) => setOrigin({ x, y }));
  };

  const count = `${i + 1} of ${steps.length}`;
  const content = (
    <>
      {step.body ? <Text style={st.body}>{step.body}</Text> : null}
      {step.more ? <Text style={st.body}>{step.more}</Text> : null}
      {step.rows ? (
        <View style={st.rows}>
          {step.rows.map((r) => (
            <View key={r.text} style={st.row}>
              <View style={st.rowIcon}>
                <Feather name={r.icon} size={16} color={colors.primary} />
              </View>
              <Text style={st.rowText}>
                {r.title ? <Text style={st.rowTitle}>{r.title} </Text> : null}
                {r.text}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </>
  );

  // The lit area, in the overlay's own coordinates.
  let lit: (Rect & { r: number }) | null = null;
  if (hole) {
    const x = hole.x - origin.x;
    const y = hole.y - origin.y;
    if (step.round) {
      const d = Math.max(hole.w, hole.h) + PAD * 2;
      lit = { x: x + hole.w / 2 - d / 2, y: y + hole.h / 2 - d / 2, w: d, h: d, r: d / 2 };
    } else {
      lit = { x: x - PAD, y: y - PAD, w: hole.w + PAD * 2, h: hole.h + PAD * 2, r: 14 };
    }
  }

  const bubbleW = Math.min(W - 48, 360);
  const bubbleX = (W - bubbleW) / 2;
  const below = lit ? lit.y + lit.h / 2 < H / 2 : false;
  const arrowX = lit ? Math.min(Math.max(lit.x + lit.w / 2 - 7, bubbleX + 20), bubbleX + bubbleW - 34) : 0;

  if (!visible) return null;

  const layer = (
      <View
        ref={root}
        style={[StyleSheet.absoluteFill, st.layer]}
        onLayout={onLayout}
        onStartShouldSetResponder={() => true} // taps on the dimmed area go nowhere
      >
        {lit ? (
          <>
            <Svg width={W} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
              <Path d={`M0 0H${W}V${H}H0Z ${rounded(lit, 0)}`} fill={colors.spotlight} fillRule="evenodd" />
              <Path d={rounded(lit, 3)} fill="none" stroke={colors.dark ? colors.text : colors.background} strokeWidth={2} />
            </Svg>
            <View
              style={[st.bubble, { left: bubbleX, width: bubbleW }, below ? { top: lit.y + lit.h + GAP } : { bottom: H - lit.y + GAP }]}
              accessibilityRole="alert"
            >
              <Text style={st.title}>{step.title}</Text>
              {content}
              <View style={st.footer}>
                <Text style={st.count}>{count}</Text>
                <Pressable onPress={skip} style={st.skip} accessibilityRole="button">
                  <Text style={st.skipText}>Skip tour</Text>
                </Pressable>
                <Pressable onPress={next} style={st.next} accessibilityRole="button">
                  <Text style={st.nextText}>{i + 1 >= steps.length ? 'Done' : 'Next'}</Text>
                </Pressable>
              </View>
            </View>
            <View
              pointerEvents="none"
              style={[st.arrow, { left: arrowX, top: below ? lit.y + lit.h + GAP - 7 : lit.y - GAP - 7 }]}
            />
          </>
        ) : (
          <View style={[st.center, { backgroundColor: colors.spotlight }]}>
            <View style={[st.card, { width: Math.min(W - 48, 360) }]} accessibilityRole="alert">
              <Text style={st.count}>{count}</Text>
              <Text style={st.cardTitle}>{step.title}</Text>
              {content}
              <Pressable onPress={next} style={st.cardButton} accessibilityRole="button">
                <Text style={st.cardButtonText}>{step.button ?? 'Next'}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>
  );

  return inModal ? (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={skip}>
      {layer}
    </Modal>
  ) : (
    layer
  );
}

/* ---------- The two tours (words approved on the round-3c canvas) ---------- */

/** 01e · Home, right after the consent screen. Typing-only users have no mic, so they skip step 1. */
export function homeTour(typingOnly: boolean): TourStep[] {
  const steps: TourStep[] = [
    {
      target: 'home.mic',
      round: true,
      title: 'Record a note',
      body: 'Tap the mic and just talk, in Arabic, English or both. We write it down and suggest a category.',
    },
    { target: 'home.write', title: 'Or type it', body: 'Can’t talk right now? Write your note here instead.' },
    {
      target: 'home.search',
      title: 'Find any note',
      body: 'Search by words or by meaning: “exam” also finds “لازم اذاكر للامتحان”.',
    },
    {
      target: 'home.nest',
      round: true,
      title: 'Your nest',
      body: 'Tap the nest for your categories, your next reminders and Settings.',
    },
    {
      title: 'That’s how a note gets saved',
      rows: [
        { icon: 'mic', text: typingOnly ? 'Type your note' : 'Speak or type your note' },
        { icon: 'edit-3', text: 'Check the text we wrote down' },
        { icon: 'folder', text: 'Keep our category or pick yours' },
        { icon: 'bell', text: 'Add a reminder if you like' },
        { icon: 'check', text: 'Save. Find it later in its category or by search' },
      ],
      more: 'You can see this tour again in Settings › Help.',
      button: 'Start using VoiceNest',
    },
  ];
  return typingOnly ? steps.slice(1) : steps;
}

/** 03g · Review and save, the first time a note gets there. Step 4 opens the Reminder sheet to show its options. */
export function editTour(reminderSheet: { open: () => void; close: () => void }): TourStep[] {
  return [
    {
      target: 'editor.tools',
      title: 'Tools for your note',
      rows: [
        {
          icon: 'scissors',
          title: 'Split',
          text: 'Talked about several things? Cut it into separate notes. Saying “new note” while recording does it too.',
        },
        { icon: 'check-square', title: 'Checklist', text: 'Turns a line into a tick box. Tap a box to tick it.' },
        { icon: 'star', title: 'Favourite', text: 'Star a note to find it fast in Favourites.' },
      ],
    },
    {
      target: 'save.category',
      title: 'Smart category',
      body: 'The AI reads your note and picks one of your categories. Tap it to choose another, or tap Re-suggest after you change the text. If nothing fits, it suggests a new one, like “+ New: Gym”.',
    },
    {
      target: 'save.reminder',
      title: 'Reminder',
      body: 'Said a time, like “بكرة الساعة 6”? The reminder is already set. Use the switch to turn it off, or tap the row to change the time.',
      more: 'Prayer times work too: say “بعد المغرب” (after Maghrib) and the reminder is set for Maghrib time in your governorate.',
    },
    // Web app: the sheet has no alarm / calendar options, so this step is left out there.
    ...(Platform.OS === 'web'
      ? []
      : [
          {
            target: 'reminder.options',
            title: 'Alarm or calendar',
            body: 'Must not miss it? Turn on Ring as an alarm: your Clock app rings, even on silent (up to 24 hours ahead). Add to calendar also puts it in your phone’s calendar.',
            onEnter: reminderSheet.open,
            onLeave: reminderSheet.close,
          },
        ]),
    {
      title: 'Make VoiceNest yours',
      body: 'More options are in Settings. Tap the nest on Home, then Settings.',
      rows: [
        { icon: 'droplet', text: 'Colours and dark mode' },
        { icon: 'bell', text: 'Reminder sound and snooze time' },
        { icon: 'calendar', text: 'Which calendar to use' },
        { icon: 'sunset', text: 'Prayer times for “after Maghrib”' },
        { icon: 'scissors', text: 'How recordings are split' },
        { icon: 'type', text: 'Typing only, no microphone' },
      ],
      button: 'Got it',
    },
  ];
}

const useSt = makeStyles((c) => ({
  layer: { zIndex: 1000, elevation: 1000 },
  bubble: {
    position: 'absolute',
    backgroundColor: c.card,
    borderRadius: 16,
    padding: 18,
    gap: 6,
  },
  arrow: {
    position: 'absolute',
    width: 14,
    height: 14,
    backgroundColor: c.card,
    transform: [{ rotate: '45deg' }],
  },
  title: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: lh(17), color: c.text },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: lh(15), color: c.text },
  rows: { gap: 10, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.halo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: c.text },
  rowTitle: { fontFamily: fonts.semibold },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  count: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: c.secondary },
  skip: { height: 44, paddingHorizontal: 12, justifyContent: 'center' },
  skipText: { fontFamily: fonts.medium, fontSize: 14, color: c.secondary },
  next: { height: 44, paddingHorizontal: 22, borderRadius: 8, backgroundColor: c.primary, justifyContent: 'center' },
  nextText: { fontFamily: fonts.semibold, fontSize: 14, color: c.inverse },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: c.card, borderRadius: 18, padding: 24, gap: 14 },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: lh(20), color: c.text, marginTop: -6 },
  cardButton: {
    height: 52,
    borderRadius: 8,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  cardButtonText: { fontFamily: fonts.semibold, fontSize: 15, color: c.inverse },
}));
