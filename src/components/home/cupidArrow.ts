// Flecha do cupido em 3D, apontando para +X, com um coração na ponta.
import * as THREE from "three";

function heartGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -1.5);
  shape.bezierCurveTo(-0.3, -1.15, -1.7, -0.25, -1.7, 0.65);
  shape.bezierCurveTo(-1.7, 1.75, -0.4, 2.0, 0, 1.0);
  shape.bezierCurveTo(0.4, 2.0, 1.7, 1.75, 1.7, 0.65);
  shape.bezierCurveTo(1.7, -0.25, 0.3, -1.15, 0, -1.5);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.35,
    bevelEnabled: true,
    bevelThickness: 0.34,
    bevelSize: 0.24,
    bevelSegments: 20,
    curveSegments: 56,
  });
  geometry.center();
  // Gira para a ponta de baixo do coração virar a ponta da flecha.
  geometry.rotateZ(Math.PI / 2);
  return geometry;
}

function featherGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0.75, 0);
  shape.quadraticCurveTo(0.1, 0.62, -0.95, 0.72);
  shape.quadraticCurveTo(-0.62, 0.34, -0.7, 0.02);
  shape.lineTo(0.75, 0);
  return new THREE.ShapeGeometry(shape, 24);
}

/** Medidas no eixo X, em relação ao centro do grupo. */
export const ARROW_TIP = 3.45;
export const ARROW_TAIL = -3.35;

export function createCupidArrow({ heartScale = 0.5, thickness = 1 } = {}) {
  const arrow = new THREE.Group();

  const gold = new THREE.MeshPhysicalMaterial({ color: 0xf2b84b, metalness: 1, roughness: 0.24 });
  const red = new THREE.MeshPhysicalMaterial({
    color: 0xe00716,
    metalness: 0.4,
    roughness: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    emissive: 0x3a0004,
  });
  const feather = new THREE.MeshStandardMaterial({
    color: 0xff2735,
    roughness: 0.5,
    metalness: 0.15,
    emissive: 0x4a0006,
    side: THREE.DoubleSide,
  });

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.075 * thickness, 0.075 * thickness, 5.3, 24), gold);
  shaft.rotation.z = -Math.PI / 2;
  shaft.position.x = -0.35;

  const heart = new THREE.Mesh(heartGeometry(), red);
  heart.scale.setScalar(heartScale);
  // A ponta do coração fica sempre em ARROW_TIP.
  heart.position.x = ARROW_TIP - 1.64 * heartScale;
  const neck = ARROW_TIP - 3.28 * heartScale + 0.45;

  arrow.add(shaft, heart);
  arrow.userData.setHeartScale = (scale: number) => {
    heart.scale.setScalar(scale);
    heart.position.x = ARROW_TIP - 1.64 * scale;
  };

  for (const x of [neck - 0.28, neck - 0.1, -1.65]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11 * thickness, 0.035 * thickness, 12, 32), gold);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = x;
    arrow.add(ring);
  }

  const plume = featherGeometry();
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Group();
    const mesh = new THREE.Mesh(plume, feather);
    mesh.position.x = -2.4;
    blade.add(mesh);
    blade.rotation.x = (i / 3) * Math.PI * 2 + 0.25;
    arrow.add(blade);
  }

  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 20), gold);
  knob.position.x = -3.02;
  arrow.add(knob);

  return arrow;
}
