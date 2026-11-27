// Recording: shows that the mic is on, with a stop button.
import { Go, Screen } from '@/components/screen';

export default function Recording() {
  return (
    <Screen title="Listening…" note="Recording: mic indicator and timer.">
      <Go to="/new-note" label="Stop" />
    </Screen>
  );
}
