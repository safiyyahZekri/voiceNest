// Edit transcript: the text from speech (or typed), editable before saving.
import { Go, Screen } from '@/components/screen';

export default function NewNote() {
  return (
    <Screen title="Check your note" note="Edit transcript: editable text from the recording, or typed.">
      <Go to="/organize" label="Next" />
      <Go to="/recording" label="Record again" secondary />
    </Screen>
  );
}
