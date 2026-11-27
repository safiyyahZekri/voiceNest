// Home: big mic button, search bar, "write a note instead".
import { Go, Screen } from '@/components/screen';

export default function Home() {
  return (
    <Screen title="Capture a thought." note="Home: mic button, search bar, write-a-note link.">
      <Go to="/recording" label="Tap to record" />
      <Go to="/new-note" label="Write a note instead" secondary />
      <Go to="/categories" label="Your categories" secondary />
    </Screen>
  );
}
