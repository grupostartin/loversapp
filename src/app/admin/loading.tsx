// Aparece na hora do clique, enquanto o servidor busca os dados.
export default function Loading() {
  return (
    <div className="skeleton" role="status" aria-label="Carregando">
      <div className="bone title" />
      <div className="bone line" />
      <div className="skeleton-grid">
        <div className="bone big" />
        <div className="skeleton-cards">
          <div className="bone" />
          <div className="bone" />
          <div className="bone" />
          <div className="bone" />
        </div>
      </div>
    </div>
  );
}
