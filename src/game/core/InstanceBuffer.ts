import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { RGB } from "./MeshBuilder";

const m = new Matrix4();
const p = new Vector3();
const q = new Quaternion();
const s = new Vector3();
const e = new Euler();

/** Packed transforms (+ optional colours) for one InstancedMesh. */
export class InstanceBuffer {
  private matrices: number[] = [];
  private colors: number[] = [];

  get count() {
    return this.matrices.length / 16;
  }

  add(
    x: number,
    y: number,
    z: number,
    {
      rotY = 0,
      scale = [1, 1, 1],
      color = [1, 1, 1],
    }: { rotY?: number; scale?: RGB; color?: RGB } = {},
  ) {
    q.setFromEuler(e.set(0, rotY, 0));
    m.compose(p.set(x, y, z), q, s.set(scale[0], scale[1], scale[2]));
    for (let i = 0; i < 16; i++) this.matrices.push(m.elements[i]);
    this.colors.push(color[0], color[1], color[2]);
  }

  toData(): InstanceData {
    return {
      count: this.count,
      matrices: new Float32Array(this.matrices),
      colors: new Float32Array(this.colors),
    };
  }
}

export interface InstanceData {
  count: number;
  matrices: Float32Array;
  colors: Float32Array;
}
