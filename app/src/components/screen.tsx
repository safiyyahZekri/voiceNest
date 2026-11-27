// UNUSED: placeholder layout from the very first skeleton screens. Nothing imports it; safe to delete.
import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export const colors = {
  bg: '#F4EFE6',
  ink: '#2E3524',
  primary: '#5E6B3C',
  accent: '#A57A4F',
};

export function Screen({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <View style={styles.screen}>
      <Text style={styles.title}>{title}</Text>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      <View style={styles.actions}>{children}</View>
    </View>
  );
}

export function Go({ to, label, secondary = false }: { to: Href; label: string; secondary?: boolean }) {
  return (
    <Link href={to} asChild>
      <Pressable style={StyleSheet.flatten([styles.button, secondary && styles.secondary])}>
  <Text style={StyleSheet.flatten([styles.buttonText, secondary && styles.secondaryText])}>{label}</Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: 24, gap: 12 },
  title: { fontSize: 28, fontWeight: '700', color: colors.ink, marginTop: 8 },
  note: { fontSize: 15, color: colors.ink, opacity: 0.72 },
  actions: { marginTop: 24, gap: 12 },
  button: { backgroundColor: colors.primary, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  buttonText: { color: colors.bg, fontSize: 16, fontWeight: '700' },
  secondary: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.primary },
  secondaryText: { color: colors.primary },
});
