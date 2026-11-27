// A flat-shaded triangle soup builder: every triangle gets its own face normal,
// which gives the plane, the buildings and the trees their crisp low-poly look.
// Terrain uses its own smooth builder in terrain.js; everything else comes here.

import { cross, normalize, sub } from './math.js';

export function createBuilder() {
  const positions = [];
  const normals = [];
  const colors = [];

  function triangle(a, b, c, color) {
    const n = normalize(cross(sub(b, a), sub(c, a)));
    for (const v of [a, b, c]) {
      positions.push(v[0], v[1], v[2]);
      normals.push(n[0], n[1], n[2]);
      colors.push(color[0], color[1], color[2]);
    }
  }

  /** A quad as two triangles; corners in order around the face. */
  function quad(a, b, c, d, color) {
    triangle(a, b, c, color);
    triangle(a, c, d, color);
  }

  function rotateY(v, cos, sin) {
    return [v[0] * cos + v[2] * sin, v[1], -v[0] * sin + v[2] * cos];
  }

  /** An axis box of the given size, centred, optionally yawed, then moved to `at`. */
  function box(at, size, color, yaw = 0) {
    const [hx, hy, hz] = [size[0] / 2, size[1] / 2, size[2] / 2];
    const cos = Math.cos(yaw); const sin = Math.sin(yaw);
    const corner = (x, y, z) => {
      const r = rotateY([x, y, z], cos, sin);
      return [at[0] + r[0], at[1] + r[1], at[2] + r[2]];
    };
    const c000 = corner(-hx, -hy, -hz); const c100 = corner(hx, -hy, -hz);
    const c110 = corner(hx, hy, -hz); const c010 = corner(-hx, hy, -hz);
    const c001 = corner(-hx, -hy, hz); const c101 = corner(hx, -hy, hz);
    const c111 = corner(hx, hy, hz); const c011 = corner(-hx, hy, hz);
    quad(c001, c101, c111, c011, color); // south (+z)
    quad(c100, c000, c010, c110, color); // north (-z)
    quad(c101, c100, c110, c111, color); // east (+x)
    quad(c000, c001, c011, c010, color); // west (-x)
    quad(c011, c111, c110, c010, color); // top
    quad(c000, c100, c101, c001, color); // bottom
  }

  /** A tapered box (frustum): different half-extents at the bottom and the top. Good for fuselages. */
  function frustum(at, bottom, top, height, color, yaw = 0) {
    const cos = Math.cos(yaw); const sin = Math.sin(yaw);
    const corner = (hx, y, hz) => {
      const r = rotateY([hx, y, hz], cos, sin);
      return [at[0] + r[0], at[1] + r[1], at[2] + r[2]];
    };
    const y0 = -height / 2; const y1 = height / 2;
    const b = [[-bottom[0], y0, -bottom[1]], [bottom[0], y0, -bottom[1]], [bottom[0], y0, bottom[1]], [-bottom[0], y0, bottom[1]]];
    const t = [[-top[0], y1, -top[1]], [top[0], y1, -top[1]], [top[0], y1, top[1]], [-top[0], y1, top[1]]];
    const B = b.map(([x, y, z]) => corner(x, y, z));
    const T = t.map(([x, y, z]) => corner(x, y, z));
    quad(B[2], B[1], T[1], T[2], color);
    quad(B[0], B[3], T[3], T[0], color);
    quad(B[3], B[2], T[2], T[3], color);
    quad(B[1], B[0], T[0], T[1], color);
    quad(T[3], T[2], T[1], T[0], color);
    quad(B[0], B[1], B[2], B[3], color);
  }

  /** A cone of the given radius and height, apex up, centred at its base centre + height/2. */
  function cone(at, radius, height, color, segments = 7) {
    const apex = [at[0], at[1] + height, at[2]];
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const p0 = [at[0] + Math.cos(a0) * radius, at[1], at[2] + Math.sin(a0) * radius];
      const p1 = [at[0] + Math.cos(a1) * radius, at[1], at[2] + Math.sin(a1) * radius];
      triangle(p0, p1, apex, color);
    }
  }

  /** A cylinder along the Y axis. */
  function cylinder(at, radius, height, color, segments = 10) {
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const p0 = [at[0] + Math.cos(a0) * radius, at[1] - height / 2, at[2] + Math.sin(a0) * radius];
      const p1 = [at[0] + Math.cos(a1) * radius, at[1] - height / 2, at[2] + Math.sin(a1) * radius];
      const p2 = [at[0] + Math.cos(a1) * radius, at[1] + height / 2, at[2] + Math.sin(a1) * radius];
      const p3 = [at[0] + Math.cos(a0) * radius, at[1] + height / 2, at[2] + Math.sin(a0) * radius];
      quad(p0, p1, p2, p3, color);
    }
  }

  /** A ring (torus) lying in the XZ plane, facing along Y; rotate when adding to a mesh. */
  function torus(at, radius, tube, color, segments = 28, sides = 8) {
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      for (let j = 0; j < sides; j += 1) {
        const b0 = (j / sides) * Math.PI * 2;
        const b1 = ((j + 1) / sides) * Math.PI * 2;
        const point = (a, b) => [
          at[0] + (radius + tube * Math.cos(b)) * Math.cos(a),
          at[1] + tube * Math.sin(b),
          at[2] + (radius + tube * Math.cos(b)) * Math.sin(a),
        ];
        quad(point(a0, b0), point(a1, b0), point(a1, b1), point(a0, b1), color);
      }
    }
  }

  function build() {
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      colors: new Float32Array(colors),
      vertexCount: positions.length / 3,
    };
  }

  return { triangle, quad, box, frustum, cone, cylinder, torus, build };
}
