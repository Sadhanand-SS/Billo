'use client';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          background: 'var(--billo-color-surface-base, Canvas)',
          color: 'var(--billo-color-text-primary, CanvasText)',
        }}
      >
        <div
          style={{
            maxWidth: 440,
            width: '100%',
            padding: 24,
            borderRadius: 16,
            border: '1px solid var(--billo-color-border-default, GrayText)',
            background: 'var(--billo-color-surface-raised, Canvas)',
            textAlign: 'center',
          }}
        >
          <h1 style={{ margin: '0 0 8px', fontSize: '1.25rem' }}>Unable to load Billo</h1>
          <p style={{ margin: '0 0 18px', fontSize: '0.9375rem', opacity: 0.85 }}>
            An unexpected error interrupted this screen.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              padding: '10px 18px',
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
              background: 'var(--billo-color-primary-main, ButtonFace)',
              color: 'var(--billo-color-primary-on, ButtonText)',
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
