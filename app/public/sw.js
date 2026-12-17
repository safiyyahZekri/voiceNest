// VoiceNest service worker (web app only). Shows reminder notifications that arrive by Web Push
// (sent by the server at the reminder's time, see api/lib/reminders) and opens the note when tapped.
// iOS requires every push to show a notification, so this always shows one.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = {};
  }
  const title = data.title || 'VoiceNest reminder';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icon-192.png',
      tag: data.noteId || undefined, // a newer reminder for the same note replaces the old one
      data: { noteId: data.noteId || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const noteId = event.notification.data && event.notification.data.noteId;
  const url = noteId ? '/note/' + encodeURIComponent(noteId) : '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of windows) {
        if ('focus' in w) {
          await w.focus();
          if (noteId) w.postMessage({ type: 'open-note', noteId }); // the app navigates (no reload)
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
