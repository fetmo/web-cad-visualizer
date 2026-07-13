/**
 * Reusable Three.js geometry builders (CONCEPT.md §8.1, §12). 1 unit = 1 meter.
 *
 * INVARIANT #7 (the three axis mappings — encoded here and guarded by tests):
 *  - Extrusion: build the shape in `(x, -z)`, extrude along +Z, then
 *    `rotation.x = -PI/2` so the extrude becomes height (+Y).
 *  - Ground:   `ShapeGeometry` lies in XY → `rotation.x = +PI/2`; its normal then
 *    points down, so use `DoubleSide`.
 *  - Roofs:    own `BufferGeometry`, `DoubleSide` (avoid winding artifacts).
 */
import * as THREE from 'three';

/** A footprint ring in local 3D ground coordinates `[x, z]` (meters). */
export type RingXZ = ReadonlyArray<readonly [number, number]>;

function shapeFromRingXZ(ring: RingXZ): THREE.Shape {
  const shape = new THREE.Shape();
  ring.forEach(([x, z], i) => {
    // Build in (x, -z): ExtrudeGeometry/ShapeGeometry lie in the shape's XY plane.
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  return shape;
}

/**
 * Extrude a footprint from height `y0` to `y1` (meters). The shape is built in
 * `(x, -z)` and the mesh is rotated `rotation.x = -PI/2`, turning the extrude
 * depth into vertical height.
 */
export function extrudeFootprint(
  ring: RingXZ,
  y0: number,
  y1: number,
  material: THREE.Material,
): THREE.Mesh {
  const geom = new THREE.ExtrudeGeometry(shapeFromRingXZ(ring), {
    depth: Math.max(0, y1 - y0),
    bevelEnabled: false,
  });
  const mesh = new THREE.Mesh(geom, material);
  mesh.rotation.x = -Math.PI / 2; // extrude (+Z) → up (+Y)
  mesh.position.y = y0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * A flat ground polygon at height `y`. `ShapeGeometry` lies in XY, so
 * `rotation.x = +PI/2` lays it on the ground plane; its normal faces down, hence
 * `DoubleSide`.
 */
export function groundShape(
  ring: RingXZ,
  material: THREE.Material,
  y = 0,
): THREE.Mesh {
  const geom = new THREE.ShapeGeometry(shapeFromRingXZ(ring));
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geom, material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * A gable roof as its own `BufferGeometry` (`DoubleSide`). The ridge runs
 * front→back at the mid-line between the left and right eaves; two sloped quads
 * meet at it. `FL/FR/BL/BR` are the eave corners in local `[x, z]`.
 */
export function gableRoof(
  FL: readonly [number, number],
  FR: readonly [number, number],
  BL: readonly [number, number],
  BR: readonly [number, number],
  eaveY: number,
  ridgeY: number,
  material: THREE.Material,
): THREE.Mesh {
  const fl = new THREE.Vector3(FL[0], eaveY, FL[1]);
  const fr = new THREE.Vector3(FR[0], eaveY, FR[1]);
  const bl = new THREE.Vector3(BL[0], eaveY, BL[1]);
  const br = new THREE.Vector3(BR[0], eaveY, BR[1]);
  const rf = new THREE.Vector3(
    (FL[0] + FR[0]) / 2,
    ridgeY,
    (FL[1] + FR[1]) / 2,
  );
  const rb = new THREE.Vector3(
    (BL[0] + BR[0]) / 2,
    ridgeY,
    (BL[1] + BR[1]) / 2,
  );

  const geom = fromTriangles([
    // left slope
    fl,
    bl,
    rb,
    fl,
    rb,
    rf,
    // right slope
    fr,
    rf,
    rb,
    fr,
    rb,
    br,
  ]);
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = true;
  return mesh;
}

/** A flat roof: a single quad at height `y`, `DoubleSide`. */
export function flatRoof(
  FL: readonly [number, number],
  FR: readonly [number, number],
  BL: readonly [number, number],
  BR: readonly [number, number],
  y: number,
  material: THREE.Material,
): THREE.Mesh {
  const fl = new THREE.Vector3(FL[0], y, FL[1]);
  const fr = new THREE.Vector3(FR[0], y, FR[1]);
  const bl = new THREE.Vector3(BL[0], y, BL[1]);
  const br = new THREE.Vector3(BR[0], y, BR[1]);
  const geom = fromTriangles([fl, fr, br, fl, br, bl]);
  material.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Build a non-indexed `BufferGeometry` from a flat list of triangle vertices. */
function fromTriangles(verts: THREE.Vector3[]): THREE.BufferGeometry {
  const positions = new Float32Array(verts.length * 3);
  verts.forEach((v, i) => {
    positions[i * 3] = v.x;
    positions[i * 3 + 1] = v.y;
    positions[i * 3 + 2] = v.z;
  });
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}
