// Recording files. Owner: Person C. Used by api.ts (B) and notes-service.ts (D).
// Android/iOS: files on disk (expo-file-system). Web (iPhone home-screen app): the recorder gives a blob: URL
// that lives in memory only, so a web recording can't outlive a page reload (fine for the test build).
import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/** The whole recording as base64, for POST /api/v1/transcribe. Throws if the file is gone. */
export async function readAudioBase64(uri: string): Promise<string> {
  if (Platform.OS !== 'web') return new File(uri).base64();
  const blob = await (await fetch(uri)).blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1); // drop "data:audio/mp4;base64,"
}

/** Deletes a recording. Never throws: a missing file is already deleted. */
export async function deleteAudio(uri: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
      return;
    }
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // ignore
  }
}
