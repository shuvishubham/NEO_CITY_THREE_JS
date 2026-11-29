import { BufferAttribute, BufferGeometry, Color } from "three";

export type RGB = readonly [number, number, number];

/** Face flags for {@link MeshBuilder.box}'s `skip` option. */
export const Face = {
  PX: 1,
  NX: 2,
  PY: 4,
  NY: 8,
  PZ: 16,
  NZ: 32,
} as const;

export interface BoxOptions {
  /** Bitmask of {@link Face} values not to emit (hidden faces cost nothing). */
  skip?: number;
  /**
   * Baked contact shadow: darkens the bottom `aoHeight` metres of the side
   * faces to this brightness (0–1). Cheap stand-in for screen-space AO.
   */
  ao?: number;
  aoHeight?: number;
}

/**
 * Accumulates boxes and quads into one indexed, vertex-coloured geometry, so a
 * whole district of buildings becomes a single draw call.
 */
export class MeshBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  get vertexCount() {
    return this.positions.length / 3;
  }

  /** Quad from four corners in counter-clockwise order (seen from the front). */
  quad(
    a: RGB,
    b: RGB,
    c: RGB,
    d: RGB,
    normal: RGB,
    color: RGB,
    shade: readonly [number, number, number, number] = [1, 1, 1, 1],
  ) {
    const base = this.vertexCount;
    const corners = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      const p = corners[i];
      this.positions.push(p[0], p[1], p[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      const s = shade[i];
      this.colors.push(color[0] * s, color[1] * s, color[2] * s);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Axis-aligned box from min corner to max corner. */
  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: RGB,
    { skip = 0, ao, aoHeight = 1.2 }: BoxOptions = {},
  ) {
    const side = (
      face: number,
      corner: (u: number, y: number) => RGB,
      normal: RGB,
    ) => {
      if (skip & face) return;
      if (ao !== undefined && y1 - y0 > aoHeight) {
        const ym = y0 + aoHeight;
        this.quad(corner(0, y0), corner(1, y0), corner(1, ym), corner(0, ym), normal, color, [ao, ao, 1, 1]);
        this.quad(corner(0, ym), corner(1, ym), corner(1, y1), corner(0, y1), normal, color);
      } else {
        const s = ao ?? 1;
        this.quad(corner(0, y0), corner(1, y0), corner(1, y1), corner(0, y1), normal, color, [s, s, 1, 1]);
      }
    };

    side(Face.PZ, (u, y) => [u ? x1 : x0, y, z1], [0, 0, 1]);
    side(Face.NZ, (u, y) => [u ? x0 : x1, y, z0], [0, 0, -1]);
    side(Face.PX, (u, y) => [x1, y, u ? z0 : z1], [1, 0, 0]);
    side(Face.NX, (u, y) => [x0, y, u ? z1 : z0], [-1, 0, 0]);

    if (!(skip & Face.PY)) {
      this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], color);
    }
    if (!(skip & Face.NY)) {
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], color);
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    const index =
      this.vertexCount > 65535 ? new Uint32Array(this.indices) : new Uint16Array(this.indices);
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return geometry;
  }
}

const scratch = new Color();

/** Hex → linear RGB triple (vertex colours are interpreted as linear). */
export function rgb(hex: string, intensity = 1): RGB {
  scratch.set(hex);
  return [scratch.r * intensity, scratch.g * intensity, scratch.b * intensity];
}

/** Multiply a colour's brightness, e.g. for per-building variation. */
export function shade(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k];
}
