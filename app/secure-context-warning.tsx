'use client';

import { useEffect, useState } from 'react';

// The camera (getUserMedia) and geolocation APIs only work in a secure context.
// If the app is opened over plain http (other than localhost), warn loudly —
// nothing in /scan or enrollment will function otherwise.
export function SecureContextWarning() {
  const [insecure, setInsecure] = useState(false);

  useEffect(() => {
    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    setInsecure(!window.isSecureContext && !isLocalhost);
  }, []);

  if (!insecure) return null;

  return (
    <div className="bg-signal-amber/15 border-b border-signal-amber/40 px-4 py-2.5 text-center text-xs text-signal-amber">
      ⚠ Insecure origin (http). Camera and location require HTTPS — deploy to
      Vercel or use localhost. Live scanning will not work here.
    </div>
  );
}
