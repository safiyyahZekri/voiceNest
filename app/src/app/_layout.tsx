// Root layout: wraps every screen (expo-router renders each route inside the <Stack> below).
//
// Startup: load the Inter fonts and open the database (db.init runs migrations + seed). Nothing renders
// until both are ready. After that it keeps two background jobs running for the whole app:
// - NetInfo listener → processQueue(): finishes notes saved offline, at start and whenever internet returns.
// - useReminderTaps: tapping a reminder notification opens that note.
// Shared file: ask the group before changing it.
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter';
import NetInfo from '@react-native-community/netinfo';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { init } from '@/lib/db';
import { processQueue } from '@/lib/notes-service';
import { useReminderTaps } from '@/lib/reminders-service';
import { colors } from '@/theme';

export default function RootLayout() {
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold });
  const [dbReady, setDbReady] = useState(false);
  const ready = dbReady && (loaded || !!error); // the navigator below exists only after this

  useEffect(() => {
    // Open the database (tables, migrations, seed). The NetInfo listener below then runs the offline queue.
    init().then(() => setDbReady(true));
  }, []);

  // Finish notes saved offline: once at start (NetInfo reports the current state right away),
  // and again every time the connection comes back. processQueue ignores overlapping calls.
  useEffect(() => {
    if (!dbReady) return;
    return NetInfo.addEventListener((state) => {
      if (state.isConnected) processQueue();
    });
  }, [dbReady]);

  // Tapping a reminder notification opens its note.
  useReminderTaps(ready);

  if (!ready) return null; // wait for Inter (falls back to system font on error) and the db

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {/* Every screen draws its own header to match Figma, so the native one is hidden. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="welcome" options={{ gestureEnabled: false }} />
        <Stack.Screen name="transcribing" options={{ gestureEnabled: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
