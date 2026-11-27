// m4a → mp3 with ffmpeg. Cohere does not accept m4a. Files live in /tmp (the only writable folder on Vercel).
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { AppError } from './errors';

/** Mono 16 kHz 64 kbps: what speech models expect, and small. */
export async function m4aToMp3(m4a: Buffer): Promise<Buffer> {
  if (!ffmpegPath) throw new AppError(500, 'server_misconfigured', 'ffmpeg binary not found.');
  const id = randomUUID();
  const input = join(tmpdir(), `${id}.m4a`);
  const output = join(tmpdir(), `${id}.mp3`);
  try {
    await writeFile(input, m4a);
    await new Promise<void>((resolve, reject) => {
      execFile(
        ffmpegPath as string,
        ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', '-f', 'mp3', output],
        { timeout: 10000 },
        (err, _stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve()),
      );
    });
    return await readFile(output);
  } catch (e) {
    // ffmpeg couldn't read it: the client sent something that isn't audio.
    throw new AppError(400, 'bad_audio', `Could not read the audio: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`);
  } finally {
    // Recordings are personal data: never leave them behind.
    await Promise.all([rm(input, { force: true }), rm(output, { force: true })]);
  }
}
