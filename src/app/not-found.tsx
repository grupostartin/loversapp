import Link from "next/link";

export const metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <div className="container problem">
      <p className="problem-code">404</p>
      <h1>Essa flecha errou o alvo</h1>
      <p className="muted">A página que você procurou não existe ou saiu do ar.</p>
      <div className="row">
        <Link className="btn" href="/">Ver eventos</Link>
        <Link className="btn secondary" href="/meus-ingressos">Meus ingressos</Link>
      </div>
    </div>
  );
}
