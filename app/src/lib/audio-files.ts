// Recording files on disk. Owner: Person C. Used by api.ts (B) and notes-service.ts (D).
import { File } from 'expo-file-system';

/** The whole recording as base64, for POST /api/v1/transcribe. Throws if the file is gone. */
export function readAudioBase64(uri: string): Promise<string> {
  return new File(uri).base64();
}

/** Deletes a recording. Never throws: a missing file is already deleted. */
export async function deleteAudio(uri: string): Promise<void> {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // ignore
  }
}
