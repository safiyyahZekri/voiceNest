// Figma 05 · Your categories
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { H1, OutlineButton, Page, SearchBar, Sub } from '@/components/ui';
import { notesIn, useStore } from '@/data/store';
import { colors, fonts } from '@/theme';

export default function Categories() {
  const { categories } = useStore();
  return (
    <Page
      header={<SearchBar lead="add" />}
      scroll
      actions={<OutlineButton label="Back to voiceNest" onPress={() => router.navigate('/')} />}
    >
      <H1>Your categories</H1>
      <Sub>A place for every thought.</Sub>
      <View style={{ marginTop: 26, gap: 10 }}>
        {categories.map((c) => {
          const n = notesIn(c.id).length;
          return (
            <Pressable
              key={c.id}
              onPress={() => router.push({ pathname: '/category/[id]', params: { id: c.id } })}
              style={({ pressed }) => [st.row, pressed && { opacity: 0.8 }]}
              accessibilityLabel={`Open ${c.name}`}
            >
              <Feather name="folder" size={22} color={colors.accent} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={st.name}>{c.name}</Text>
                <Text style={st.count}>{n} {n === 1 ? 'note' : 'notes'}</Text>
              </View>
              <Feather name="chevron-right" size={20} color={colors.secondary} />
            </Pressable>
          );
        })}
      </View>
    </Page>
  );
}

const st = StyleSheet.create({
  row: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
  },
  name: { fontFamily: fonts.medium, fontSize: 14, color: colors.text },
  count: { fontFamily: fonts.regular, fontSize: 11, color: colors.secondary, marginTop: 2 },
});
