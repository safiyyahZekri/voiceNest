import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, useFonts } from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from '@/theme';

export default function RootLayout() {
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold });
  if (!loaded && !error) return null; // wait for Inter (falls back to system font on error)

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
