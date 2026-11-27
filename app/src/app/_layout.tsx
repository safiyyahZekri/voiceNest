import { Stack } from 'expo-router';
import { colors } from '@/components/screen';

export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.ink,
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ title: 'VoiceNest' }} />
      <Stack.Screen name="recording" options={{ title: 'Recording' }} />
      <Stack.Screen name="new-note" options={{ title: 'Edit transcript' }} />
      <Stack.Screen name="organize" options={{ title: 'Organize' }} />
      <Stack.Screen name="categories" options={{ title: 'Your categories' }} />
      <Stack.Screen name="category/[id]" options={{ title: 'Category' }} />
      <Stack.Screen name="note/[id]" options={{ title: 'Note' }} />
    </Stack>
  );
}
