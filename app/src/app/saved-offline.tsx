// Figma 14 · Saved offline (?noteId=<id>). Owner: Person D.
// Reassures the user the recording is kept. It watches the note, so if the offline queue transcribes it
// while this screen is open, it switches to "Your note is ready" with an "Open note" button.
import { router, useLocalSearchParams } from 'expo-router';
import { StatusScreen } from '@/components/status-screen';
import { useNote } from '@/lib/hooks';

export default function SavedOffline() {
  const { noteId } = useLocalSearchParams<{ noteId?: string }>();
  const { data: note } = useNote(noteId ?? '');
  const done = note?.status === 'ready'; // the offline queue may finish while this screen is open

  return (
    <StatusScreen
      bar="Saved offline"
      icon={done ? 'check-circle' : 'cloud-off'}
      title={done ? 'Your note is ready' : 'Your recording is safe'}
      body={
        done
          ? 'We turned your recording into text.'
          : 'You’re offline. We kept the audio on your phone and will turn it into text when you’re back online.'
      }
      primary={
        done && note
          ? { label: 'Open note', onPress: () => router.replace({ pathname: '/note/[id]', params: { id: note.id } }) }
          : { label: 'Back to voiceNest', onPress: () => router.navigate('/') }
      }
      secondary={done ? { label: 'Back to voiceNest', onPress: () => router.navigate('/') } : undefined}
    />
  );
}
