"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="container problem">
      <h1>Algo deu errado</h1>
      <p className="muted">
        Não conseguimos carregar esta página. Se você acabou de pagar, não pague de novo: confira em Meus ingressos.
      </p>
      <div className="row">
        <button type="button" className="btn" onClick={() => retry()}>Tentar de novo</button>
        <Link className="btn secondary" href="/">Ir para o início</Link>
      </div>
      {error.digest && <p className="muted small-text">Código do erro: {error.digest}</p>}
    </div>
  );
}
