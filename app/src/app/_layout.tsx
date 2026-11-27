import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { init } from '@/lib/db';
import { processQueue } from '@/lib/notes-service';
import { colors } from '@/theme';

export default function RootLayout() {
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold });
  const [dbReady, setDbReady] = useState(false);
  useEffect(() => {
    // Open the database (tables, migrations, seed), then finish anything saved while offline.
    // TODO(B/D): also run processQueue when NetInfo reports the connection is back.
    init().then(() => {
      setDbReady(true);
      processQueue();
    });
  }, []);

  if ((!loaded && !error) || !dbReady) return null; // wait for Inter (falls back to system font on error) and the db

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
