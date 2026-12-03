/** Flecha do cupido com coração na ponta: a marca do cabeçalho e do rodapé. */
export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 40 24" aria-hidden="true">
      <path d="M3 12h22" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" />
      <path d="M3 12l-1-6 8 6-8 6z" fill="currentColor" />
      <path d="M38 12c-3-1.500-5.500-3-7.500-5.400C28.500 4.200 24 5 24 8.800c0 1.400.700 2.400 1.600 3.200-.900.800-1.600 1.800-1.600 3.200 0 3.800 4.500 4.600 6.500 2.200C32.500 15 35 13.500 38 12z" fill="var(--brand)" />
    </svg>
  );
}
