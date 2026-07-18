'use client';

import { useEffect } from 'react';

// Registers the PWA service worker on the client. Kept in its own component so the
// root layout can stay a server component.
export function RegisterServiceWorker() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;
    if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') {
      // SW + camera + geolocation all require a secure context.
      return;
    }
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // non-fatal for the demo
    });
  }, []);

  return null;
}
