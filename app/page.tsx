import Link from 'next/link';
import { SecureContextWarning } from './secure-context-warning';

export default function Home() {
  return (
    <main className="console-grid min-h-dvh flex flex-col">
      <SecureContextWarning />

      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <div className="mb-3 flex items-center gap-2 text-signal-cyan">
          <span className="h-2 w-2 rounded-full bg-signal-cyan animate-pulse" />
          <span className="text-xs uppercase tracking-[0.4em]">System Online</span>
        </div>

        <h1 className="text-5xl font-black tracking-[0.2em] text-white">SENTINEL</h1>
        <p className="mt-3 max-w-md text-sm text-console-muted">
          Facial-recognition watchlist operations console.
          <span className="block mt-1 text-signal-amber/80">
            Demonstration system — not for real surveillance use.
          </span>
        </p>

        <div className="mt-10 flex flex-col gap-3 w-full max-w-xs">
          <Link href="/login" className="btn-primary w-full">
            Operator Login
          </Link>
          <Link href="/signup" className="btn-ghost w-full">
            Create Account
          </Link>
        </div>

        <p className="mt-10 text-[11px] text-console-muted/70 max-w-sm">
          Admins enroll subjects and monitor detections. Operators run live camera
          matching. Requires camera + location permission on a secure (HTTPS) origin.
        </p>
      </div>
    </main>
  );
}
