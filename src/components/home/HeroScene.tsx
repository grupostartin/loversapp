"use client";

import { useEffect, useRef } from "react";

/** Fundo da hero: nuvens vermelhas, o nome gigante e uma névoa na frente. */
export function HeroScene() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let alive = true;
    // O three.js só é baixado depois que o texto e o cupido já estão na tela.
    void import("./heroSceneRender").then((scene) => {
      if (alive) cleanup = scene.mountHeroScene(host.current!);
    });
    return () => {
      alive = false;
      cleanup?.();
    };
  }, []);

  return <div ref={host} className="hero-scene" aria-hidden="true" />;
}
