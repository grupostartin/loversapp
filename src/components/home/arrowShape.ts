// Medidas da flecha 3D, sem depender do three.js. Quem só precisa dos números não
// obriga o navegador a baixar a biblioteca 3D.

/** Posições no eixo X, em relação ao centro do grupo da flecha. */
export const ARROW_TIP = 3.45;
export const ARROW_TAIL = -3.35;
/** Do encaixe na corda (-3.1 no modelo) até a ponta. */
export const ARROW_LENGTH = ARROW_TIP + 3.1;

/**
 * Imagem da flecha usada na rolagem (680x200): a flecha 3D de cupidArrow.ts fotografada uma
 * vez, de lado, com câmera reta e o recorte abaixo. Se a flecha mudar, gerar de novo.
 */
export const SPRITE_URL = "/hero/flecha.webp";
export const SPRITE_LEFT = ARROW_TAIL - 0.15;
export const SPRITE_RIGHT = ARROW_TIP + 0.15;
/** Posição horizontal da ponta dentro da imagem (0 a 1). */
export const SPRITE_TIP = (ARROW_TIP - SPRITE_LEFT) / (SPRITE_RIGHT - SPRITE_LEFT);
