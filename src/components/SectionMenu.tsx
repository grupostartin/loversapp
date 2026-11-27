"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/** No celular, as abas viram um botão: ao tocar, desce a lista para escolher a seção. */
export function SectionMenu({ options, current }: { options: { key: string; label: string; href: string }[]; current: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.key === current) ?? options[0];

  useEffect(() => setOpen(false), [current]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => !root.current?.contains(event.target as Node) && setOpen(false);
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className={`section-menu ${open ? "open" : ""}`}>
      <button type="button" aria-expanded={open} aria-controls="section-options" onClick={() => setOpen(!open)}>
        <span>
          <small>Seção do evento</small>
          {selected.label}
        </span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <ul id="section-options">
          {options.map((option) => (
            <li key={option.key}>
              <Link href={option.href} aria-current={option.key === current ? "page" : undefined} onClick={() => setOpen(false)}>
                {option.label}
                {option.key === current && <span aria-hidden="true">✓</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
