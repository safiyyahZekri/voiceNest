// Organize: AI-suggested category and reminder time, both changeable, then save.
import { Go, Screen } from '@/components/screen';

export default function Organize() {
  return (
    <Screen title="Where does it go?" note="Organize: suggested category and reminder, user can change both.">
      <Go to="/categories" label="Save" />
      <Go to="/new-note" label="Back to the text" secondary />
    </Screen>
  );
}
