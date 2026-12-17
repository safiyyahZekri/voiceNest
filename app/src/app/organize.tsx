// Old route (Figma 04 · Categorize and save). Round 3 merged it into the one "Review and save" screen
// (/new-note, Figma 03c), so any old link to /organize?noteId= simply opens that note there.
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function Organize() {
  const { noteId } = useLocalSearchParams<{ noteId?: string }>();
  return <Redirect href={noteId ? { pathname: '/new-note', params: { noteId } } : '/new-note?mode=typed'} />;
}
