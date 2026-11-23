"use client";

// Last-resort screen when the root layout itself fails. Must render its own <html>.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "flex", minHeight: "100vh", alignItems: "center", justifyContent: "center", margin: 0, background: "#fafaf9" }}>
        <div style={{ maxWidth: 420, padding: 32, textAlign: "center", background: "#fff", border: "1px solid #e7e5e4", borderRadius: 16 }}>
          <h1 style={{ fontSize: 18, margin: 0 }}>Une erreur inattendue est survenue</h1>
          <p style={{ color: "#78716c", fontSize: 14 }}>Rechargez la page. Si le problème persiste, contactez le support.</p>
          <button type="button" onClick={reset} style={{ marginTop: 12, padding: "10px 16px", borderRadius: 12, border: 0, background: "#1c1917", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
            Réessayer
          </button>
        </div>
      </body>
    </html>
  );
}
