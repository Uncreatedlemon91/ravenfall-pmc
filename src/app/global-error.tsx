"use client";

/**
 * Last-resort fallback when the root layout itself fails. Renders its own
 * document without the site's stylesheet, so styles are inline.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#1b1c1f", color: "#ececec", fontFamily: "system-ui, sans-serif" }}>
        <title>Comms down · Ravenfall</title>
        <main style={{ maxWidth: 480, padding: 24 }}>
          <p style={{ color: "#f07a1a", fontFamily: "monospace", fontSize: 12, letterSpacing: "0.2em", textTransform: "uppercase" }}>Signal lost</p>
          <h1 style={{ fontSize: 36, textTransform: "uppercase", letterSpacing: "0.08em", margin: "12px 0" }}>Comms down</h1>
          <p style={{ color: "#9b9ea6", lineHeight: 1.6 }}>The site hit an unexpected error. Try again in a moment.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ marginTop: 24, padding: "10px 20px", background: "#f07a1a", color: "#1b1c1f", border: 0, borderRadius: 2, fontWeight: 600, letterSpacing: "0.15em", textTransform: "uppercase", cursor: "pointer" }}
          >
            Retry
          </button>
        </main>
      </body>
    </html>
  );
}
