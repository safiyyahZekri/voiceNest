// Your categories: list of the user's categories with note counts.
import { Go, Screen } from '@/components/screen';

export default function Categories() {
  return (
    <Screen title="Your categories" note="A place for every thought.">
      <Go to="/category/1" label="category1" secondary />
      <Go to="/" label="Back to VoiceNest" />
    </Screen>
  );
}
