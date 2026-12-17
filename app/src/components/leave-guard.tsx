// "Save your changes?" when leaving a note that isn't saved (canvas 07d edit note, 03c9 review and save).
// Catches every way out of the screen (the back arrow, Android's back button, the nest menu) while `dirty`
// is true. The dialog offers Save, Keep editing and Discard. Call allowLeave() just before the screen
// navigates away on purpose (after saving, deleting, or going to /split), so the dialog doesn't show then.
import { usePreventRemove } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Dialog, OutlineButton, PrimaryButton } from '@/components/ui';
import { fonts, makeStyles } from '@/theme';

export function useLeaveGuard({
  dirty,
  title,
  sub,
  saveLabel,
  discardLabel,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  title: string;
  sub: string;
  saveLabel: string;
  discardLabel: string;
  /** Saves; return false when the save navigates by itself or failed (the dialog just closes). */
  onSave: () => Promise<boolean | void>;
  onDiscard?: () => Promise<void>;
}) {
  const st = useSt();
  const [released, setReleased] = useState(false);
  const [blocked, setBlocked] = useState<{ repeat: () => void } | null>(null);
  const disable = usePreventRemove(dirty && !released, ({ repeat }) => setBlocked({ repeat }));

  const leave = () => {
    const go = blocked;
    setBlocked(null);
    setReleased(true);
    go?.repeat();
  };

  const element = blocked ? (
    <Dialog title={title} sub={sub} onClose={() => setBlocked(null)}>
      <PrimaryButton
        label={saveLabel}
        style={{ flex: 0 }}
        onPress={async () => {
          if ((await onSave()) === false) setBlocked(null);
          else leave();
        }}
      />
      <OutlineButton label="Keep editing" onPress={() => setBlocked(null)} />
      <Pressable
        onPress={async () => {
          await onDiscard?.();
          leave();
        }}
        style={st.discard}
        accessibilityRole="button"
      >
        <Text style={st.discardText}>{discardLabel}</Text>
      </Pressable>
    </Dialog>
  ) : null;

  return {
    element,
    /** Call right before navigating away on purpose (after saving or deleting). */
    allowLeave: () => {
      setReleased(true);
      setBlocked(null);
      disable();
    },
  };
}

const useSt = makeStyles((colors) => ({
  discard: { height: 48, alignItems: 'center', justifyContent: 'center' },
  discardText: { fontFamily: fonts.medium, fontSize: 14, color: colors.danger },
}));
