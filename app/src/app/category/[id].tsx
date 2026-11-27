// Notes in one category.
import { useLocalSearchParams } from 'expo-router';
import { Go, Screen } from '@/components/screen';

export default function Category() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen title={`Category ${id}`} note="Notes in this category.">
      <Go to="/note/1" label="A quieter morning" secondary />
      <Go to="/new-note" label="New note" />
    </Screen>
  );
}
