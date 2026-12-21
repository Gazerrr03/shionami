// The unwrapped Z4 fold in rest-pose model space. Units: 971 per character.
// XPBD links use rest lengths on the cut, including the curved underturn.
// Two 1/180 s substeps per tick; no frame-rate-dependent impulses.
import { cut } from './cut4.js';
const smooth = (x) => ((x = Math.max(0, Math.min(x, 1))), x * x * (3 - 2 * x));
const W = cut.cols,
  H = cut.rows.length,
  n = W * H,
  step = 1 / 180,
  h2 = step * step;
const rest = new Float64Array(cut.rest),
  Y = 985;
const C = 3 * W;
const keys = Object.keys(cut.map);
export function clothSolver() {
  const x = rest.slice(),
    last = x.slice(),
    mass = new Float64Array(3 * n),
    flow = mass.slice(),
    area = mass.slice();
  const a = [],
    b = [],
    c = [],
    alpha = [],
    length = [],
    bend = [],
    flex = [],
    bias = [];
  for (let i = 0; i < 3 * n; i += 3) {
    const t = Y - rest[i + 1];
    mass[i] = smooth((t - 241) / 54);
    flow[i] = smooth((t - 246) / 144);
    const u = i % C,
      v = i - u;
    const l = i - (u > 0 ? 3 : 0),
      r = i + (u < C - 3 ? 3 : 0),
      s = i - (v >= C ? C : 0),
      k = i + (v < (H - 1) * C ? C : 0);
    area[i] =
      0.25 *
      Math.hypot(rest[r] - rest[l], rest[r + 1] - rest[l + 1], rest[r + 2] - rest[l + 2]) *
      Math.hypot(rest[k] - rest[s], rest[k + 1] - rest[s + 1], rest[k + 2] - rest[s + 2]);
  }
  function pair(i, j, soft) {
    if (mass[i] + mass[j] === 0) return;
    a.push(i);
    b.push(j);
    alpha.push(soft / h2);
    c.push(1 / (mass[i] + mass[j] + soft / h2));
    length.push(Math.hypot(rest[i] - rest[j], rest[i + 1] - rest[j + 1], rest[i + 2] - rest[j + 2]));
  }
  for (let i = 0; i < 3 * n; i += 3) {
    if (i % C) pair(i - 3, i, 1.3e-6);
    if (i >= C) pair(i - C, i, 9e-7);
    if (i >= C && i % C) {
      pair(i - C - 3, i, 6e-6);
      pair(i - 3, i - C, 6e-6);
    }
    for (const stride of [3, C]) {
      if ((stride === 3 ? i % C : i) < 2 * stride || mass[i] === 0) continue;
      // Weak bias towards the cut's original curvature. Use the actual
      // spacing to avoid a hinge where the sample density changes.
      const d = (j) =>
        Math.hypot(
          rest[j] - rest[j - stride],
          rest[j + 1] - rest[j - stride + 1],
          rest[j + 2] - rest[j - stride + 2],
        );
      const w = d(i) / (d(i) + d(i - stride));
      bend.push(i, stride);
      bias.push(w);
      flex.push(
        (0.34 - 0.095 * flow[i]) /
          (mass[i - stride] + w * w * mass[i - 2 * stride] + (1 - w) ** 2 * mass[i]),
      );
      pair(i - 2 * stride, i, 2.8e-5);
    }
  }
  const m = a.length,
    A = Int32Array.from(a),
    B = Int32Array.from(b),
    k0 = Float64Array.from(c);
  const L = Float64Array.from(length),
    lambda = L.slice(),
    soft = Float64Array.from(alpha);
  const planes = [];
  for (const [u, b, x, y, z, r] of cut.planes) {
    const i = 3 * u,
      padding = [9, 7, 7, 9][b];
    if (!mass[i]) continue;
    // Do not push a resting edge away from the exact Z4 cut.
    planes.push(i, x, y, z, Math.max(0, r - padding));
  }
  const normals = Float64Array.from(planes);
  const drag = Math.exp(-step * 7);
  let contacts = 0;
  function integrate(t, gust, breeze) {
    for (let i = 0; i < x.length; i += 3) {
      if (!mass[i]) continue;
      const v = flow[i],
        f = v * (0.58 + 0.42 * v),
        u = i % C;
      const l = i - (u > 0 ? 3 : 0),
        r = i + (u < C - 3 ? 3 : 0),
        k = i + (i < x.length - C ? C : 0),
        j = i - C;
      const ax = x[r] - x[l],
        ay = x[r + 1] - x[l + 1],
        az = x[r + 2] - x[l + 2];
      const bx = x[k] - x[j],
        by = x[k + 1] - x[j + 1],
        bz = x[k + 2] - x[j + 2];
      let nx = ay * bz - az * by,
        ny = az * bx - ax * bz,
        nz = ax * by - ay * bx;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-12);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const phase = (0.8 * u) / C - 1.6 * v;
      const wind =
        gust * (gust < 0 ? 0.352 : 0.42) +
        breeze * (0.28 + 0.21 * Math.sin(t * 3.8 + phase) + 0.09 * Math.sin(7 * t + phase * 2));
      const vx = (x[i] - last[i]) / step,
        vy = (x[i + 1] - last[i + 1]) / step,
        vz = (x[i + 2] - last[i + 2]) / step;
      const rx = wind * 1610 - vx,
        ry = Math.abs(wind) * (450 + 180 * Math.cos(phase * 3 + t * 5)) - vy,
        rz = wind * (-1230 + 230 * Math.sin(phase * 2 + t * 4)) - vz;
      const speed = rx * nx + ry * ny + rz * nz;
      const pressure = 0.0065 * Math.abs(speed) * speed,
        skin = 0.0028 * Math.sqrt(rx * rx + ry * ry + rz * rz);
      // The doubled underturn rests in the lee of the upper arm and
      // runs just outside the belt. The free edge below it stays mobile.
      const stay =
        (1 - smooth((rest[i] - 63) / 64)) *
        (1 - smooth((-rest[i + 2] - 49) / 57)) *
        (1 - smooth((Y - rest[i + 1] - 388) / 105));
      // The bound return is several layers thick. Give it a larger
      // restoring moment than the single free panel toward the hip.
      const returnFold = smooth((rest[i] - 94) / 35) * (1 - smooth((Y - rest[i + 1] - 365) / 82));
      // Model the added tension of the loaded facing only in airflow.
      // At rest gravity must be free to settle the hanging fabric.
      const memory =
        305 + 625 * (1 - v) ** 2 + 3900 * stay + 1370 * smooth(Math.abs(wind) * 5) * returnFold;
      const move = (offset, vel, force) => {
        const p = i + offset,
          prev = x[p];
        last[p] = prev;
        x[p] += step * drag * vel + h2 * (mass[i] * force - memory * (prev - rest[p]));
      };
      move(0, vx, f * (pressure * nx + skin * rx));
      move(1, vy, f * (pressure * ny + skin * ry) - 5120);
      move(2, vz, f * (pressure * nz + skin * rz));
    }
  }
  function solve(iter) {
    // Alternate propagation to avoid bias along either edge.
    for (let h = 0; h < m; h++) {
      const z = iter % 2 ? h : m - 1 - h,
        i = A[z],
        j = B[z];
      const dx = x[i] - x[j],
        dy = x[i + 1] - x[j + 1],
        dz = x[i + 2] - x[j + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-14);
      const dl = (L[z] - d - soft[z] * lambda[z]) * k0[z];
      lambda[z] += dl;
      const s = (mass[i] * dl) / d,
        q = (mass[j] * dl) / d;
      x[i] += dx * s;
      x[i + 1] += dy * s;
      x[i + 2] += dz * s;
      x[j] -= dx * q;
      x[j + 1] -= dy * q;
      x[j + 2] -= dz * q;
    }
    for (let z = 0; z < flex.length; z++) {
      const i = bend[2 * z],
        j = i - bend[2 * z + 1],
        k = 2 * j - i,
        w = bias[z];
      for (let d = 0; d < 3; d++) {
        const pull =
          flex[z] *
          (x[j + d] - rest[j + d] - w * (x[k + d] - rest[k + d]) - (1 - w) * (x[i + d] - rest[i + d]));
        x[i + d] += mass[i] * (1 - w) * pull;
        x[k + d] += mass[k] * w * pull;
        x[j + d] -= mass[j] * pull;
      }
    }
    contacts = 0;
    for (let z = 0; z < normals.length; z += 5) {
      const i = normals[z],
        nx = normals[z + 1],
        ny = normals[z + 2],
        nz = normals[z + 3];
      const d =
        normals[z + 4] +
        (x[i] - rest[i]) * nx +
        (x[i + 1] - rest[i + 1]) * ny +
        (x[i + 2] - rest[i + 2]) * nz;
      if (d >= 0) continue;
      x[i] -= nx * d;
      x[i + 1] -= ny * d;
      x[i + 2] -= nz * d;
      contacts++;
    }
  }
  let front = 0;
  function tick(t, gust = 0, air = 0) {
    front += (gust - front) * (1 - Math.exp(-1 / 11));
    for (let s = 0; s < 2; s++) {
      integrate(t + s * step, front, air);
      lambda.fill(0);
      for (let it = 0; it < 7; it++) solve(it);
    }
  }
  function stats() {
    let max = 0,
      anchor = 0,
      sum = 0,
      peak = 0;
    for (let i = 0; i < x.length; i += 3) {
      const d = Math.hypot(x[i] - rest[i], x[i + 1] - rest[i + 1], x[i + 2] - rest[i + 2]);
      if (!mass[i]) anchor = Math.max(anchor, d);
      max = Math.max(max, d);
    }
    for (let z = 0; z < m; z++) {
      const i = A[z],
        j = B[z];
      const strain = Math.abs(Math.hypot(x[i] - x[j], x[i + 1] - x[j + 1], x[i + 2] - x[j + 2]) / L[z] - 1);
      peak = Math.max(strain, peak);
      sum += strain;
    }
    return { nodes: n, links: m, contacts, anchor, max, peak, mean: sum / m };
  }
  const draped = x.slice();
  const reset = (drop = false) => {
    x.set(drop ? rest : draped);
    last.set(x);
    front = 0;
  };
  function settle() {
    for (let i = 0; i < 168; i++) tick(0);
    draped.set(x);
    reset();
  }
  return { x, rest, stats, tick, reset, settle };
}
// Smooth the displacement on the unrolled pattern with an anisotropic kernel.
// Physical distances prevent a compressed fan of edges from turning inside
// out. A second intrinsic distance prevents a jump across opposing folds.
export function denseBinding() {
  const fine = 139 * 85,
    heads = new Uint32Array(fine + 1),
    list = [],
    weight = [];
  const s = cut.surface;
  for (let f = 0; f < fine; f++) {
    const x = s[f * 3],
      y = s[f * 3 + 1],
      z = s[f * 3 + 2],
      r = Math.floor(f / 85),
      c = f % 85;
    const gain = smooth((985 - y - 252) / 73);
    heads[f] = list.length;
    if (!gain) continue;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const j = 3 * i;
      const d = (rest[j] - x) ** 2 + (rest[j + 1] - y) ** 2 + (rest[j + 2] - z) ** 2;
      const du = (i % W) * 4 - c,
        dv = cut.rows[Math.floor(i / W)] - r;
      const t = smooth((-z - 61) / 40);
      const u = (d + (1 - t) * (0.34 * du * du + 0.4 * dv * dv)) / (2 * (10 + 8 * t) ** 2);
      if (u >= 7) continue;
      const w = Math.exp(-u) - 0.000911882;
      list.push(j);
      weight.push(w);
      sum += w;
    }
    if (!sum) throw Error('Unbound cut at ' + f);
    for (let k = heads[f]; k < list.length; k++) weight[k] *= gain / sum;
  }
  heads[fine] = list.length;
  const ids = new Uint16Array(list),
    weights = new Float32Array(weight);
  const d = new Float32Array(3 * fine),
    offset = new Float32Array(rest.length);
  function update(x) {
    for (let i = 0; i < rest.length; i++) offset[i] = (x[i] - rest[i]) / 971;
    for (let i = 0, p = 0; i < d.length; i += 3, p++) {
      let a = 0,
        b = 0,
        c = 0;
      for (let j = heads[p]; j < heads[p + 1]; j++) {
        const k = ids[j],
          w = weights[j];
        a += offset[k] * w;
        b += offset[k + 1] * w;
        c += offset[k + 2] * w;
      }
      d[i] = a;
      d[i + 1] = b;
      d[i + 2] = c;
    }
    return d;
  }
  function deform(name, out, ref) {
    const map = cut.map[name];
    if (map.length * 3 !== out.length) throw Error('Cut vertex count mismatch: ' + name);
    for (let i = 0, j = 0; i < map.length; i++, j += 3) {
      const t = map[i],
        p = Math.floor(t),
        u = t - p,
        l = p * 3;
      for (let h = 0; h < 3; h++)
        out[j + h] = (ref ? ref[j + h] : 0) + (u ? d[l + h] * (1 - u) + d[l + h + 3] * u : d[l + h]);
    }
  }
  return { deform, update };
}
export function makeCloth(root) {
  const sim = clothSolver(),
    bind = denseBinding(),
    targets = [];
  root.traverse((o) => {
    if (!o.isMesh || o.userData.part !== 'cape') return;
    const name = keys.find((key) => o.name.endsWith(key));
    if (!name) return;
    const g = o.geometry,
      pos = g.attributes.position;
    o.frustumCulled = false;
    targets.push({ name, g, pos, ref: pos.array.slice() });
  });
  if (targets.length !== keys.length) throw Error('Expected a Z4 cut with three trimmings');
  function apply() {
    bind.update(sim.x);
    for (const { name, g, pos, ref } of targets) {
      bind.deform(name, pos.array, ref);
      pos.needsUpdate = true;
      g.computeVertexNormals();
    }
  }
  sim.settle();
  apply();
  return {
    apply,
    tick: sim.tick,
    stats: sim.stats,
    targets,
    reset: (drop = false) => {
      sim.reset(drop);
      apply();
    },
  };
}
