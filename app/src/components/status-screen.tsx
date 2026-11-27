// Layout shared by 13 · Mic not allowed and 14 · Saved offline
import { Feather } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, lh } from '@/theme';
import { Page, PrimaryButton, OutlineButton, TopBar, type IconName } from './ui';

export function StatusScreen(props: {
  bar: string;
  icon: IconName;
  title: string;
  body: string;
  primary: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
}) {
  return (
    <Page
      header={<TopBar title={props.bar} back="/" />}
      actions={
        <>
          <View style={{ flexDirection: 'row' }}>
            <PrimaryButton label={props.primary.label} onPress={props.primary.onPress} />
          </View>
          {props.secondary ? <OutlineButton label={props.secondary.label} onPress={props.secondary.onPress} /> : null}
        </>
      }
    >
      <View style={st.center}>
        <View style={st.halo}>
          <Feather name={props.icon} size={52} color={colors.primary} />
        </View>
        <Text style={st.title}>{props.title}</Text>
        <Text style={st.body}>{props.body}</Text>
      </View>
    </Page>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 40 },
  halo: { width: 160, height: 160, borderRadius: 80, backgroundColor: colors.chip, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.medium, fontSize: 22, lineHeight: lh(22), color: colors.text, marginTop: 28, textAlign: 'center' },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: lh(14), color: colors.secondary, marginTop: 8, textAlign: 'center' },
});
