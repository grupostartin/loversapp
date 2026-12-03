"use client";

// Só aparece se o próprio layout do site falhar: precisa trazer a página inteira e o estilo junto.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body
        style={{
          margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", justifyItems: "center", gap: 12,
          padding: 24, textAlign: "center", background: "#0a0a0a", color: "#f5f5f5", fontFamily: "system-ui, sans-serif",
        }}
      >
        <title>Algo deu errado | LoversApp</title>
        <h1 style={{ margin: 0 }}>Algo deu errado</h1>
        <p style={{ margin: 0, color: "#a6a6a6" }}>O site está com um problema. Tente de novo em instantes.</p>
        <button
          type="button"
          onClick={() => retry()}
          style={{ background: "#e50914", color: "#fff", border: 0, borderRadius: 8, padding: "12px 22px", font: "inherit", fontWeight: 700 }}
        >
          Tentar de novo
        </button>
        {error.digest && <small style={{ color: "#a6a6a6" }}>Código do erro: {error.digest}</small>}
      </body>
    </html>
  );
}
