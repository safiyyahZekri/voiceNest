// Figma 01 · Home. Owner: Person D.
//
// The start screen: big mic button → /recording, "Write a note instead" → /new-note?mode=typed,
// search bar → /search. Sends first-time users to /welcome, and hides the mic in typing-only mode
// (both read from the saved onboarding choice, lib/onboarding.ts).
// Under the mic, a small card "N notes waiting for internet" shows while voice notes are still
// untranscribed (usePendingNotes). Tapping it opens the oldest one on /saved-offline. Hidden when none.
// After "Remind me in N min" on a reminder, a toast says "<title> snoozed until 5:42 PM" (Figma 01d).
// The first time (right after the consent screen), and again after Settings › Help › Show the tours again,
// the Home tour (01e, components/tour.tsx) lights up the mic, Write, Search and the nest, then explains saving.
import { Feather } from '@expo/vector-icons';
import { Redirect, router, useIsFocused } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Tour, homeTour, tourTarget } from '@/components/tour';
import { Page, SearchBar, Toast } from '@/components/ui';
import { usePendingNotes } from '@/lib/hooks';
import { useOnboarding } from '@/lib/onboarding';
import { clearSnoozed, useSnoozed } from '@/lib/reminders-service';
import { updateSettings, useSettings } from '@/lib/settings';
import { fonts, lh, makeStyles, useTheme } from '@/theme';

export default function Home() {
  const st = useSt();
  const colors = useTheme();
  const onboarding = useOnboarding(); // saved choice from the welcome screen (Settings can change typing-only)
  const { data: pending } = usePendingNotes(); // oldest first; hooks must run before the early returns below
  const snoozed = useSnoozed();
  const { homeTourDone } = useSettings();
  const focused = useIsFocused(); // never over another screen
  if (!onboarding.done) return <Redirect href="/welcome" />;

  const writeNote = () => router.push('/new-note?mode=typed');

  const waiting = pending ?? [];
  const waitingLabel = `${waiting.length} ${waiting.length === 1 ? 'note' : 'notes'} waiting for internet`;
  // `?.`, not `.`: the React Compiler reads this value while rendering (to memoize the handler),
  // even when the list is empty and the card is hidden.
  const firstWaitingId = waiting[0]?.id;
  const openWaiting = () => {
    if (firstWaitingId) router.push({ pathname: '/saved-offline', params: { noteId: firstWaitingId } });
  };

  const time = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  return (
    <View style={{ flex: 1 }}>
      <Page
        header={<SearchBar lead="logo" tour />}
        actions={
          <Pressable
            onPress={writeNote}
            style={st.writeRow}
            accessibilityLabel="Write a note instead"
            {...tourTarget('home.write')}
          >
            <Feather name="edit-2" size={20} color={colors.secondary} />
            <Text style={st.writeText}>Write a note instead</Text>
            <Feather name="chevron-right" size={18} color={colors.secondary} />
          </Pressable>
        }
      >
        <View style={st.center}>
          <Text style={st.brand}>voiceNest</Text>
          <Text style={st.title}>Capture a thought.</Text>

          {onboarding.typingOnly ? (
            <Text style={[st.hint, { marginTop: 60 }]}>Typing-only mode is on. Use “Write a note” below.</Text>
          ) : (
            <>
              <Pressable
                onPress={() => router.push('/recording')}
                accessibilityLabel="Tap to record"
                style={st.halo}
                {...tourTarget('home.mic')}
              >
                <View style={st.ring}>
                  <View style={st.button}>
                    <Feather name="mic" size={58} color={colors.inverse} />
                  </View>
                </View>
              </Pressable>
              <Text style={st.tap}>Tap to record</Text>
              <Text style={st.hint}>Speak now. Organize it later.</Text>
            </>
          )}

          {waiting.length > 0 && (
            <Pressable
              onPress={openWaiting}
              style={st.waiting}
              accessibilityRole="button"
              accessibilityLabel={`${waitingLabel}. Tap to open.`}
            >
              <Feather name="cloud-off" size={18} color={colors.accent} />
              <Text style={st.waitingText}>{waitingLabel}</Text>
              <Feather name="chevron-right" size={18} color={colors.secondary} />
            </Pressable>
          )}
        </View>
      </Page>
      {snoozed ? (
        <Toast
          key={snoozed.until.getTime()}
          icon="clock"
          text={`${snoozed.title} snoozed until ${time(snoozed.until)}`}
          onTimeout={clearSnoozed}
        />
      ) : null}
      {focused && !homeTourDone ? (
        <Tour steps={homeTour(onboarding.typingOnly)} onDone={() => void updateSettings({ homeTourDone: true })} />
      ) : null}
    </View>
  );
}

const useSt = makeStyles((colors) => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  brand: { fontFamily: fonts.semibold, fontSize: 17, color: colors.secondary },
  title: { fontFamily: fonts.medium, fontSize: 27, lineHeight: lh(27), color: colors.text, marginTop: 4 },
  halo: {
    marginTop: 36,
    width: 228,
    height: 228,
    borderRadius: 114,
    borderWidth: 1,
    borderColor: colors.halo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    width: 208,
    height: 208,
    borderRadius: 104,
    backgroundColor: colors.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    width: 184,
    height: 184,
    borderRadius: 92,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tap: { fontFamily: fonts.medium, fontSize: 17, color: colors.text, marginTop: 24 },
  hint: { fontFamily: fonts.regular, fontSize: 13, color: colors.secondary, marginTop: 4, textAlign: 'center' },
  waiting: {
    marginTop: 20,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
  },
  waitingText: { fontFamily: fonts.medium, fontSize: 13, color: colors.text },
  writeRow: {
    height: 52,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    gap: 12,
    marginBottom: 24,
  },
  writeText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.secondary },
}));
