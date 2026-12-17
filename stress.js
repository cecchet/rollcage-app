// Load tests (the rollcage app's last part): how the cage, as drawn on the
// 3D model, deflects under a load -- the FIA's homologation static load
// tests, the same tests elsewhere on the cage, center loads on the hoops,
// an A-pillar strike, a side impact on the door bars and foot impacts (see
// runTest). The FIA's tests (FIA homologation regulations for safety cages,
// Art. 2.3 "Static load tests"):
//  - main rollbar, vertical: 7.5 x w daN (w = car weight + 150 kg) pushed
//    straight down on the top of the main rollbar by a rigid stamp as wide
//    as the hoop (+100 mm), 250 mm deep; at most 50 mm under load.
//  - front rollbar: 3.5 x w daN on its top, driver's side, where it meets
//    the front transverse member, through a 450 x 250 mm stamp tilted 5 deg
//    (front/down) and 25 deg (outward/down); at most 100 mm.
//  - main rollbar side load: 3.5 x w daN horizontally on the main rollbar's
//    upright, 550 mm above its foot; at most 50 mm.
// The cage is fixed at its mounting feet, as on the test rig.
//
// The model: every lit tube's centerline (extracted from its 3D mesh, so
// whatever the model shows -- its options, leans, bends -- is what's
// tested), welded to the tubes it touches, as a linear-elastic 3D frame of
// steel beams (12 dof beam elements, solved with a skyline Cholesky). It
// answers "how stiff is this layout, and which tubes carry the load": a
// comparison between designs, not a certification -- the model shows the
// cage's layout, not its measured dimensions, welds and plates are ideal,
// and past yield (utilization > 100%) a real tube bends more than shown.
//
// Units: mm, N, N/mm2 (MPa).
(function () {
  "use strict";

  const E = 205000; // Young's modulus of steel
  const G = 79300; // shear modulus
  // Typical minimum yield strengths, for each tube material the app knows;
  // past yield (solvePlastic): weld, the strength left at a weld (the heat-
  // affected zone of a heat-treated or high-strength tube is weaker), and
  // duct, the share of a mild steel tube's ductility (how far it bends or
  // stretches before it breaks). Estimates, for comparing designs.
  const MATERIALS = {
    cds_dom: { label: "DOM", yield: 480, weld: 1, duct: 1 },
    cds: { label: "CDS", yield: 350, weld: 1, duct: 1 },
    erw: { label: "ERW", yield: 310, weld: 0.9, duct: 0.9 },
    docol_r8: { label: "Docol R8", yield: 690, weld: 0.9, duct: 0.8 },
    t45: { label: "T45", yield: 620, weld: 0.85, duct: 0.8 },
    chromoly_4130: { label: "4130 chromoly", yield: 435, weld: 0.8, duct: 0.7 },
    other: { label: "steel", yield: 350, weld: 0.9, duct: 0.9 },
  };
  // A plastic hinge's rotation before the tube gives up (rad): in the tube
  // (it crumples), at a weld (it tears); a tube's stretch before it breaks.
  // (A tube kinks a long way before it tears -- crash pictures show 30 degrees and
  // more; a weld tears sooner.)
  const HINGE_ROTATION = 0.6, WELD_HINGE_ROTATION = 0.3, BREAK_STRAIN = 0.1;
  // A tube whose end is welded onto another one (coped, a cluster joint: a
  // door bar onto the pillar, the windshield bar onto the front hoop's
  // corner, a halo's pillar under the halo's bend) passes all it carries
  // through that one weld round its end: weaker than the tube (END_WELD of
  // the weld's strength) and quicker to tear (END_WELD_ROTATION) than a tube
  // running on through the joint, which only has the other tube's end
  // welded to its side.
  const END_WELD = 0.8, END_WELD_ROTATION = 0.2;
  // ...and it shears off: what crosses that weld sideways (the tube's shear
  // force there) beyond its shear strength -- the tube's plastic shear
  // (2A/pi of its wall, at fy/sqrt 3) at the weld's strength -- tears it
  // there, bent or not. (A plate pushing a tube just short of its end
  // weld -- an A-pillar struck at its top, under a halo's corner -- sends
  // it all across that weld.) Only what pushes along the tube it's welded
  // onto, though: the end is coped round that tube, so pushed across it, it
  // bears on it (a halo's pillar pressing on the halo's bend). A tube
  // running through a joint keeps its wall all round: it bends rather than shears.
  // A buckled tube's share of its buckling load it still carries: it bows
  // and shortens from there, but it's still there -- welded at its ends,
  // bending -- not gone, and like a plastic hinge (which keeps its moment) it
  // keeps that load while it gives. (Taking it out of the cage made a braced
  // corner weaker than one with no brace: the brace drew the load, buckled,
  // and with it gone the corner's own tube was cut loose; dropping to half
  // its load still left the braced corner deflecting twice as much.)
  const BUCKLE_RESIDUAL = 1;
  const DEFAULT_MATERIAL = "cds";

  // ---- small vector helpers ----
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const dist = (a, b) => len(sub(a, b));

  // ---- 1. Tube centerlines from a mesh (a triangle soup, mm) ----
  // Each triangle's surface, sampled, moved inward along its normal by the
  // tube's radius lands on the tube's axis; the radius (and which way the
  // normals face) is whichever collapses the samples thinnest. The axis
  // points, voxelized, are then walked end to end (the graph's longest
  // shortest path), smoothed and simplified into a polyline -- bends and
  // all. Returns [{ pts: [[x,y,z]...], r }] (a mesh can hold more than one tube).
  function extractTubes(positions) {
    const samples = []; // [sx, sy, sz, nx, ny, nz]
    const triCount = positions.length / 9;
    for (let t = 0; t < triCount; t++) {
      const o = t * 9;
      const a = [positions[o], positions[o + 1], positions[o + 2]];
      const b = [positions[o + 3], positions[o + 4], positions[o + 5]];
      const c = [positions[o + 6], positions[o + 7], positions[o + 8]];
      const n = cross(sub(b, a), sub(c, a));
      const area = len(n) / 2;
      if (area < 1e-6) continue;
      const nu = mul(n, 1 / (2 * area));
      // (by area, and by length too: a long sliver running the tube's length needs samples all along it)
      const longest = Math.max(dist(a, b), dist(b, c), dist(c, a));
      const k = Math.min(400, Math.max(1, Math.ceil(area / 30), Math.ceil(longest / 10)));
      for (let i = 0; i < k; i++) {
        // A deterministic spread over the triangle (same model, same result).
        const r1 = ((i + 0.5) * 0.6180339887) % 1, r2 = (i + 0.5) / k;
        const s = Math.sqrt(r1);
        const p = [
          a[0] * (1 - s) + b[0] * s * (1 - r2) + c[0] * s * r2,
          a[1] * (1 - s) + b[1] * s * (1 - r2) + c[1] * s * r2,
          a[2] * (1 - s) + b[2] * s * (1 - r2) + c[2] * s * r2,
        ];
        samples.push([p[0], p[1], p[2], nu[0], nu[1], nu[2]]);
      }
    }
    if (samples.length < 10) return [];

    // The radius and normal direction that collapse the samples thinnest.
    const stride = Math.max(1, Math.floor(samples.length / 3000));
    let best = null;
    const tryR = (sgn, R) => {
      const seen = new Set();
      for (let i = 0; i < samples.length; i += stride) {
        const q = samples[i];
        const x = Math.floor((q[0] - sgn * R * q[3]) / 3), y = Math.floor((q[1] - sgn * R * q[4]) / 3), z = Math.floor((q[2] - sgn * R * q[5]) / 3);
        seen.add(x * 73856093 ^ y * 19349663 ^ z * 83492791);
      }
      if (!best || seen.size < best.score) best = { score: seen.size, R, sgn };
    };
    // Coarse, then fine around the best.
    for (const sgn of [1, -1]) for (let R = 6; R <= 40; R += 2) tryR(sgn, R);
    const coarse = best;
    for (let R = Math.max(4, coarse.R - 2); R <= coarse.R + 2; R += 0.5) tryR(coarse.sgn, R);
    const R = best.R, sgn = best.sgn;
    const axisPts = samples.map((q) => [q[0] - sgn * R * q[3], q[1] - sgn * R * q[4], q[2] - sgn * R * q[5]]);

    // Voxelize the axis points.
    const V = 10;
    const vox = new Map();
    const cells = [];
    axisPts.forEach((p) => {
      const key = Math.floor(p[0] / V) + "," + Math.floor(p[1] / V) + "," + Math.floor(p[2] / V);
      let c = vox.get(key);
      if (!c) { c = { key, ix: Math.floor(p[0] / V), iy: Math.floor(p[1] / V), iz: Math.floor(p[2] / V), sum: [0, 0, 0], n: 0 }; vox.set(key, c); cells.push(c); }
      c.sum[0] += p[0]; c.sum[1] += p[1]; c.sum[2] += p[2]; c.n++;
    });
    // Sparse voxels are the caps' and noise's, not the axis's.
    const maxN = cells.reduce((m, c) => Math.max(m, c.n), 0);
    const kept = cells.filter((c) => c.n >= Math.max(2, maxN * 0.02));
    kept.forEach((c, i) => { c.i = i; c.p = mul(c.sum, 1 / c.n); });
    const byKey = new Map(kept.map((c) => [c.key, c]));
    const nbrs = kept.map((c) => {
      const out = [];
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) {
        if (!dx && !dy && !dz) continue;
        const o = byKey.get((c.ix + dx) + "," + (c.iy + dy) + "," + (c.iz + dz));
        if (o) out.push([o.i, dist(c.p, o.p)]);
      }
      return out;
    });

    // Shortest paths over the voxel graph (a binary heap Dijkstra).
    function dijkstra(src, alive) {
      const d = new Float64Array(kept.length).fill(Infinity), prev = new Int32Array(kept.length).fill(-1);
      const heap = [[0, src]];
      d[src] = 0;
      while (heap.length) {
        const [du, u] = heapPop(heap);
        if (du > d[u]) continue;
        for (const [v, w] of nbrs[u]) {
          if (!alive[v]) continue;
          const nd = du + w;
          if (nd < d[v]) { d[v] = nd; prev[v] = u; heapPush(heap, [nd, v]); }
        }
      }
      return { d, prev };
    }

    const alive = new Uint8Array(kept.length).fill(1);
    const tubes = [];
    for (let guard = 0; guard < 8; guard++) {
      const start = alive.indexOf(1);
      if (start < 0) break;
      const d0 = dijkstra(start, alive);
      let A = start;
      for (let i = 0; i < kept.length; i++) if (alive[i] && isFinite(d0.d[i]) && d0.d[i] > d0.d[A]) A = i;
      const dA = dijkstra(A, alive);
      let B = A;
      for (let i = 0; i < kept.length; i++) if (alive[i] && isFinite(dA.d[i]) && dA.d[i] > dA.d[B]) B = i;
      const path = [];
      for (let v = B; v !== -1; v = dA.prev[v]) path.push(kept[v].p);
      // Everything near this path is this tube; anything left (in this
      // connected piece or another) is another tube of the same mesh.
      const reach = R * 2.5 + V;
      for (let i = 0; i < kept.length; i++) {
        if (!alive[i]) continue;
        if (!isFinite(dA.d[i])) continue; // another piece: left for later
        let near = false;
        for (let k = 0; k < path.length && !near; k += 1) near = dist(kept[i].p, path[k]) < reach;
        if (near) alive[i] = 0;
      }
      const lengthMM = dA.d[B];
      if (lengthMM < Math.max(40, R * 3)) continue;
      let pts = resample(path, 8);
      pts = smooth(pts, 3);
      pts = trimHooks(pts, R);
      pts = extendEnds(pts, samples, R);
      pts = simplify(pts, 2.5);
      tubes.push({ pts, r: R });
    }
    return tubes;
  }

  function heapPush(h, x) {
    h.push(x);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (h[p][0] <= h[i][0]) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }
  function heapPop(h) {
    const top = h[0], last = h.pop();
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < h.length && h[l][0] < h[m][0]) m = l;
        if (r < h.length && h[r][0] < h[m][0]) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  }

  // Points every `step` mm along a polyline.
  function resample(pts, step) {
    if (pts.length < 2) return pts.slice();
    const out = [pts[0]];
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const L = dist(a, b);
      let t = step - carry;
      while (t <= L) { out.push(add(a, mul(sub(b, a), t / L))); t += step; }
      carry = L - (t - step);
    }
    if (dist(out[out.length - 1], pts[pts.length - 1]) > step * 0.3) out.push(pts[pts.length - 1]);
    return out;
  }
  function smooth(pts, w) {
    return pts.map((p, i) => {
      const lo = Math.max(0, i - w), hi = Math.min(pts.length - 1, i + w);
      const h = Math.min(i - lo, hi - i); // symmetric window (ends stay put)
      let s = [0, 0, 0];
      for (let k = i - h; k <= i + h; k++) s = add(s, pts[k]);
      return mul(s, 1 / (2 * h + 1));
    });
  }
  // A coped (fishmouthed) end leaves a hook at the end of the axis points:
  // the last few points veer off the tube's line. They go (extendEnds then
  // carries the end out along the line).
  function trimHooks(pts, R) {
    if (pts.length < 20) return pts;
    let out = pts.slice();
    [0, 1].forEach((side) => {
      const p = side ? out.slice().reverse() : out;
      // The line through the points 50-130 mm in from this end.
      const a = p[Math.min(p.length - 1, 16)], b = p[Math.min(p.length - 1, 6)];
      const d = norm(sub(b, a));
      let cut = 0;
      for (let k = 0; k < 6; k++) {
        const v = sub(p[k], b);
        const perp = len(sub(v, mul(d, dot(v, d))));
        if (perp > R * 0.4) cut = k + 1;
      }
      if (!cut) return;
      const kept = p.slice(cut);
      out = side ? kept.reverse() : kept;
    });
    return out;
  }
  // Each end carried out to the tube's real end: the farthest surface sample
  // along the end's direction, within the tube.
  function extendEnds(pts, samples, R) {
    if (pts.length < 3) return pts;
    const out = pts.slice();
    [0, 1].forEach((side) => {
      const end = side ? out[out.length - 1] : out[0];
      const back = side ? out[Math.max(0, out.length - 1 - 6)] : out[Math.min(out.length - 1, 6)];
      const d = norm(sub(end, back));
      let maxT = 0;
      for (const q of samples) {
        const v = [q[0] - end[0], q[1] - end[1], q[2] - end[2]];
        const t = dot(v, d);
        if (t < -2 * R || t > 6 * R) continue;
        const perp = len(sub(v, mul(d, t)));
        if (perp <= R * 1.6 && t > maxT) maxT = t;
      }
      const p = add(end, mul(d, maxT));
      if (side) out[out.length - 1] = p; else out[0] = p;
    });
    return out;
  }
  // Douglas-Peucker.
  function simplify(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [i, j] = stack.pop();
      const a = pts[i], b = pts[j];
      const ab = sub(b, a), L2 = dot(ab, ab) || 1;
      let worst = -1, wd = tol;
      for (let k = i + 1; k < j; k++) {
        const t = Math.max(0, Math.min(1, dot(sub(pts[k], a), ab) / L2));
        const dd = dist(pts[k], add(a, mul(ab, t)));
        if (dd > wd) { wd = dd; worst = k; }
      }
      if (worst > 0) { keep[worst] = 1; stack.push([i, worst], [worst, j]); }
    }
    return pts.filter((_, k) => keep[k]);
  }

  // ---- 2. The frame: tubes welded where they touch, fixed at the feet ----
  // parts: [{ file, positions }] (the lit tubes, mm); feet: [{ min, max }]
  // (the mounting plates' boxes, mm); section(file) -> { D, t, material }.
  // (Each mesh's centerlines are kept: a tube that hasn't moved isn't extracted again.)
  const tubeCache = new Map();
  function cachedTubes(part) {
    const p = part.positions;
    let h = p.length;
    // (whole vertices, all 3 coordinates: a mesh only moved up or down -- the
    // roof come down -- is a new one too)
    const step = 3 * Math.max(1, Math.floor(p.length / 3 / 97));
    for (let i = 0; i + 2 < p.length; i += step) h = (((h * 31 + Math.round(p[i] * 10)) * 31 + Math.round(p[i + 1] * 10)) * 31 + Math.round(p[i + 2] * 10)) | 0;
    const key = part.file + "|" + h;
    if (!tubeCache.has(key)) {
      if (tubeCache.size > 300) tubeCache.clear();
      tubeCache.set(key, extractTubes(p));
    }
    return tubeCache.get(key).map((t) => ({ pts: t.pts.map((q) => q.slice()), r: t.r }));
  }

  // A tube straight through its middle is straight end to end: bends right
  // at its ends are the model's (an end shaped for 3D printing, or coped to
  // fit), not the tube's. Its ends kept where they reach along its line.
  function straightened(pts, r) {
    if (pts.length < 3) return pts;
    const L = pts.reduce((t, p, i) => (i ? t + dist(pts[i - 1], p) : 0), 0);
    if (L < 150) return pts;
    const dense = resample(pts, 10);
    const inner = dense.slice(Math.floor(dense.length * 0.15), Math.ceil(dense.length * 0.85));
    if (inner.length < 3) return pts;
    const a = inner[0], b = inner[inner.length - 1], d = norm(sub(b, a));
    const off = (p) => { const v = sub(p, a); return len(sub(v, mul(d, dot(v, d)))); };
    // (Within a voxel and a bit of the line -- the axis points are found to
    // 10 mm: a jog that size, like the dash bar's, is the extraction's, not
    // a bend in the tube.)
    if (inner.some((p) => off(p) > Math.max(12, 0.2 * r))) return pts;
    const onLine = (p) => add(a, mul(d, dot(sub(p, a), d)));
    return [onLine(pts[0]), onLine(pts[pts.length - 1])];
  }

  // ---- The cage made exactly symmetrical, left to right ----
  // The 3D model's tubes and feet are a few mm off from side to side (and
  // their traced axes more): a symmetrical cage would load a little
  // differently left and right. Mirrored about the cage's middle plane
  // (y = yMid, between the left and right feet): each foot plate with its
  // mirror, averaged; each tube with its mirror tube (the one whose
  // mirror image lies along it), averaged -- the right one then the left's
  // mirror image exactly; a tube across the middle with its own mirror
  // image. A tube with no mirror (a single diagonal, a half bar of an X
  // whose mirror is a continuous bar) is left as it is.
  function feetMidY(feet) {
    if (!feet.length) return null;
    return feet.reduce((t, f) => t + (f.min[1] + f.max[1]) / 2, 0) / feet.length;
  }
  function symmetricFeet(feet) {
    const yMid = feetMidY(feet);
    if (yMid == null) return feet;
    const out = feet.map((f) => Object.assign({}, f, { min: f.min.slice(), max: f.max.slice() }));
    out.forEach((f) => {
      if (!/_left$/.test(f.row || "")) return;
      const g = out.find((h) => h.row === f.row.replace(/_left$/, "_right"));
      if (!g) return;
      // (the left box and the right one's mirror image, averaged; the right one its mirror)
      const lo = [(f.min[0] + g.min[0]) / 2, (f.min[1] + (2 * yMid - g.max[1])) / 2, (f.min[2] + g.min[2]) / 2];
      const hi = [(f.max[0] + g.max[0]) / 2, (f.max[1] + (2 * yMid - g.min[1])) / 2, (f.max[2] + g.max[2]) / 2];
      f.min = lo; f.max = hi;
      g.min = [lo[0], 2 * yMid - hi[1], lo[2]];
      g.max = [hi[0], 2 * yMid - lo[1], hi[2]];
    });
    return out;
  }
  function symmetrize(bars, yMid) {
    if (yMid == null || !bars.length) return;
    const mirror = (p) => [p[0], 2 * yMid - p[1], p[2]];
    const len = (pts) => pts.reduce((t, p, i) => (i ? t + dist(pts[i - 1], p) : 0), 0);
    // N points evenly along a polyline.
    const along = (pts, n) => {
      const L = len(pts);
      if (L < 1e-6) return Array.from({ length: n }, () => pts[0].slice());
      const out = [];
      for (let k = 0; k < n; k++) {
        let s = (L * k) / (n - 1), i = 1;
        for (; i < pts.length - 1 && s > dist(pts[i - 1], pts[i]); i++) s -= dist(pts[i - 1], pts[i]);
        const a = pts[i - 1], b = pts[i], d = dist(a, b) || 1;
        out.push(add(a, mul(sub(b, a), Math.min(1, s / d))));
      }
      return out;
    };
    // How far apart two polylines are, point for point (either way round): { d, flip }.
    const gap = (A, B) => {
      const fwd = A.reduce((m, p, i) => Math.max(m, dist(p, B[i])), 0);
      const rev = A.reduce((m, p, i) => Math.max(m, dist(p, B[B.length - 1 - i])), 0);
      return fwd <= rev ? { d: fwd, flip: false } : { d: rev, flip: true };
    };
    const N = 41, TOL = 40;
    const samp = bars.map((b) => along(b.pts, N));
    const done = new Set();
    bars.forEach((A, i) => {
      if (done.has(i)) return;
      const LA = len(A.pts);
      if (LA < 1) return;
      let best = null;
      bars.forEach((B, j) => {
        if (done.has(j) && j !== i) return;
        const LB = len(B.pts);
        if (Math.abs(LA - LB) > Math.max(30, 0.08 * LA)) return;
        const g = gap(samp[i], samp[j].map(mirror));
        if (g.d <= TOL && (!best || g.d < best.d)) best = { j, d: g.d, flip: g.flip };
      });
      if (!best) return;
      const B = bars[best.j];
      // (A's points and B's mirrored onto A, averaged station by station --
      // every 10 mm, so a bend keeps its shape -- then simplified again)
      const n = Math.max(N, Math.ceil(LA / 10) + 1);
      const sa = along(A.pts, n), sb = along(B.pts, n);
      const mB = (best.flip ? sb.slice().reverse() : sb).map(mirror);
      const avg = sa.map((p, k) => mul(add(p, mB[k]), 0.5));
      let pts;
      if (best.j === i && best.flip) {
        // (A tube that's its own mirror image -- the main hoop across the car:
        // one half simplified, the other its mirror image, so its points --
        // and the elements between them -- are symmetrical too.)
        const h = Math.floor((avg.length - 1) / 2), odd = avg.length % 2 === 1;
        const half = simplify(avg.slice(0, h + 1), 1);
        const back = (odd ? half.slice(0, -1) : half).slice().reverse().map(mirror);
        pts = half.concat(back);
      } else pts = simplify(avg, 1);
      if (best.j === i) {
        A.pts = pts;
      } else {
        A.r = B.r = Math.max(A.r, B.r);
        A.pts = pts;
        const back = pts.map(mirror);
        B.pts = best.flip ? back.reverse() : back;
      }
      done.add(i); done.add(best.j);
    });
  }

  // (symmetric false: the model as drawn, left and right as they are)
  function buildFrame(parts, feet, section, symmetric) {
    if (symmetric !== false) feet = symmetricFeet(feet);
    const bars = [];
    parts.forEach((part) => {
      cachedTubes(part).map((t) => ({ pts: straightened(t.pts, t.r), raw: t.pts.map((q) => q.slice()), r: t.r })).forEach((tube, k) => {
        const sec = section(part.file) || {};
        const D = sec.D || tube.r * 2, t = sec.t || 2.5;
        bars.push({ file: part.file, k, pts: tube.pts, raw: tube.raw, r: Math.max(tube.r, D / 2), D, t, material: sec.material || DEFAULT_MATERIAL });
      });
    });
    // (the cage exactly symmetrical: see symmetrize)
    if (symmetric !== false) symmetrize(bars, feetMidY(feet));

    // Closest point on a bar's polyline to p: { seg, t, q, d }.
    function closestOnBar(bar, p) {
      let best = null;
      for (let s = 0; s < bar.pts.length - 1; s++) {
        const a = bar.pts[s], b = bar.pts[s + 1], ab = sub(b, a);
        const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
        const q = add(a, mul(ab, t)), d = dist(p, q);
        if (!best || d < best.d) best = { seg: s, t, q, d };
      }
      return best;
    }
    // Puts a vertex on a bar's polyline where it passes closest to p: an
    // existing vertex within 6 mm, else a new one (at p itself if exact,
    // else at the closest point). Returns the vertex.
    function insertPoint(bar, p, exact) {
      const c = closestOnBar(bar, p);
      const a = bar.pts[c.seg], b = bar.pts[c.seg + 1];
      if (dist(a, c.q) < 6) return a;
      if (dist(b, c.q) < 6) return b;
      const v = exact ? p.slice() : c.q;
      bar.pts.splice(c.seg + 1, 0, v);
      return v;
    }
    const isEnd = (B, c) => (c.seg === 0 && c.t < 1e-6) || (c.seg === B.pts.length - 2 && c.t > 1 - 1e-6);

    // A tube whose end merges into another one at a shallow angle (like the
    // A-pillar reinforcement into the pillar near the corner) overlaps it
    // for a while before it ends: it ends where it first meets it, or the
    // overlap would be 2 parallel tubes where there's one. (A square T-joint
    // only overlaps about the 2 radii: left as is.)
    const onFoot = (p, pad) => feet.some((f) => p[0] >= f.min[0] - pad && p[0] <= f.max[0] + pad && p[1] >= f.min[1] - pad && p[1] <= f.max[1] + pad && p[2] >= f.min[2] - pad && p[2] <= f.max[2] + pad);
    bars.forEach((A) => {
      [0, 1].forEach((side) => {
        const pts = side ? A.pts.slice().reverse() : A.pts.slice();
        if (pts.length < 2) return;
        // (Not an end on a mounting foot: it's welded to the plate -- a door
        // bar or rear diagonal landing by the backstay's foot, alongside it.)
        if (onFoot(pts[0], 30)) return;
        const dense = resample(pts, 10);
        let best = null;
        // (Not into a tube in line with it -- the other piece of the same
        // tube -- nor where both end together, the tip of a V.)
        const endDir = norm(sub(dense[0], dense[Math.min(dense.length - 1, 8)]));
        // (Only into the tube it ends on: a sill bar running alongside a door
        // bar into the front leg still ends on the leg.)
        // (the nearest tube passing through there -- not one ending there too)
        let endsOn = null;
        bars.forEach((B) => {
          if (B === A) return;
          const d = closestOnBar(B, dense[0]).d;
          if (d > A.r + B.r + 15) return;
          if (Math.min(dist(dense[0], B.pts[0]), dist(dense[0], B.pts[B.pts.length - 1])) < A.r + B.r + 15) return;
          if (!endsOn || d < endsOn.d) endsOn = { B, d };
        });
        bars.forEach((B) => {
          if (B === A || !endsOn || B !== endsOn.B) return;
          const c0 = closestOnBar(B, dense[0]);
          if (Math.abs(dot(endDir, norm(sub(B.pts[c0.seg + 1], B.pts[c0.seg])))) > 0.97) return;
          if (Math.min(dist(dense[0], B.pts[0]), dist(dense[0], B.pts[B.pts.length - 1])) < A.r + B.r + 15) return;
          // (Nor by a leg's foot: 253-15's lower bar starts there with the door
          // bars and the sill, alongside the leg -- cut, it'd land up on the door bar.)
          if ([B.pts[0], B.pts[B.pts.length - 1]].some((E) => onFoot(E, 30) && dist(dense[0], E) < 150)) return;
          let k = 0;
          for (; k < dense.length - 1; k++) if (closestOnBar(B, dense[k]).d > A.r + B.r) break;
          // (Counted from where it crosses B's axis: an end a little past it -- a V's tip
          // on the windshield bar or the main hoop -- isn't running along it.)
          let k0 = 0;
          for (let j = 1; j < k; j++) if (closestOnBar(B, dense[j]).d < closestOnBar(B, dense[k0]).d) k0 = j;
          const run = (k - k0) * 10;
          if (run > Math.max(60, 1.6 * (A.r + B.r)) && (!best || run > best.run)) best = { run, k, k0 };
        });
        if (!best || best.k >= dense.length - 3) return;
        // (A halo's front pillar meets the halo's side at a shallow angle, but
        // it's welded on just there, where the model has it: it ends where its
        // axis crosses the halo's -- not cut back, then moved along the halo
        // to the roof bar's joint on its bend.)
        if (/^Halo pillar /.test(A.file || "")) {
          if (best.k0 > 0) {
            const cut = best.k0;
            const rest = pts.filter((p) => {
              let acc = 0;
              for (let i = 1; i < pts.length; i++) { acc += dist(pts[i - 1], pts[i]); if (pts[i] === p) return acc > cut * 10; }
              return false;
            });
            const kept2 = [dense[cut]].concat(rest);
            A.pts = side ? kept2.reverse() : kept2;
          }
          return;
        }
        // (Only where another tube joins there too -- the A-pillar
        // reinforcement leaving the pillar at the windshield bar. Leaving a
        // leg where nothing else does, it keeps its own end: down with the
        // sill bar at the leg's foot.)
        const kept = [dense[best.k]].concat(pts.filter((p) => {
          // (the original vertices past the cut)
          let acc = 0;
          for (let i = 1; i < pts.length; i++) { acc += dist(pts[i - 1], pts[i]); if (pts[i] === p) return acc > best.k * 10; }
          return false;
        }));
        kept[0].trimmed = true;
        A.pts = side ? kept.reverse() : kept;
      });
    });
    // Ends welded to other tubes. A tube passing through (not ending there)
    // takes the weld: the end moves onto its axis, and every other
    // through-tube that close gets the same point. Only ends meeting with
    // no tube passing through meet halfway. (Not an end on a mounting foot:
    // it's welded to the plate, whatever else lands there.) Twice over, so
    // an end moved by another's weld still finds its own.
    const GAP = 15;
    for (let pass = 0; pass < 2; pass++) bars.forEach((A) => {
      [0, A.pts.length - 1].forEach((ei) => {
        const P = A.pts[ei];
        if (onFoot(P, 30)) return;
        const near = [];
        bars.forEach((B) => {
          if (B === A) return;
          const c = closestOnBar(B, P);
          if (c.d <= A.r + B.r + GAP) near.push({ B, c });
        });
        if (!near.length) return;
        // (A tube in line with this end -- the other piece of the same tube,
        // overlapping past what they meet at -- isn't what it's welded to,
        // while a tube crossing there is.)
        // (The end's direction over 80 mm or more: a coped end bends the last few.)
        const step = ei === 0 ? 1 : -1;
        let k = ei + step;
        while (k > 0 && k < A.pts.length - 1 && dist(A.pts[k], P) < 80) k += step;
        const dA = norm(sub(P, A.pts[k]));
        // (In line and meeting end to end: the other piece of the same tube.
        // Only parallel -- a reinforcement's foot along a pillar's leg -- is a weld.)
        const inLine = (x) => Math.abs(dot(dA, norm(sub(x.B.pts[x.c.seg + 1], x.B.pts[x.c.seg])))) > 0.9 &&
          Math.min(dist(P, x.B.pts[0]), dist(P, x.B.pts[x.B.pts.length - 1])) < 2 * (A.r + x.B.r) + GAP;
        // (Nor one whose own end is right there -- an X's door bar starting by
        // the leg's foot alongside the sill bar: it ends there too, it doesn't
        // pass through. Taken as passing, the leg would be bent onto it.)
        // (Not a leg's end down on its foot: welded to the plate, a leg still passes the bars landing just above.)
        const endsHere = (x) => isEnd(x.B, x.c) || [x.B.pts[0], x.B.pts[x.B.pts.length - 1]].some((E) => dist(x.c.q, E) < A.r + x.B.r + GAP && !onFoot(E, 30));
        let through = near.filter((x) => !endsHere(x)).sort((x, y) => x.c.d - y.c.d);
        if (through.some((x) => !inLine(x))) through = through.filter((x) => !inLine(x));
        if (through.length > 1 && through.filter((x) => !inLine(x)).length > 1) {
          // Landing where several tubes pass (the foot of a pillar, with its
          // door bars and sill): welded to all of them, at one point between.
          const all = through.filter((x) => !inLine(x));
          // (On the thickest of them -- a primary pillar keeps its own axis,
          // the thinner bars move onto it: halfway between, it'd be kinked.)
          // (by the tubing's own size: the model draws every tube alike)
          const size = (b) => b.D || 2 * b.r;
          const dMax = Math.max(...all.map((x) => size(x.B)));
          const thick = all.filter((x) => size(x.B) >= dMax - 1);
          const J = mul(thick.reduce((t, x) => add(t, x.c.q), [0, 0, 0]), 1 / thick.length);
          // (Each tube's vertex there -- maybe one other tube ends already
          // share -- moved, in place, to that one point.)
          const vs = all.map((x) => insertPoint(x.B, J));
          vs.forEach((v) => { v[0] = J[0]; v[1] = J[1]; v[2] = J[2]; });
          A.pts[ei] = vs[0];
        } else if (through.length) {
          // (Within 12 cm of where another tube ends on it -- the foot of a
          // pillar where the sill bar lands, say -- at that junction instead.)
          // (Only an end cut where it ran alongside a tube: its own end was
          // the model's guess.)
          // (A roof bar sliding into the pillar's top corner along the roof
          // rail is one: it reaches the corner, with the transverse member.)
          const B = through[0].B;
          let q = through[0].c.q;
          // (Only an end running along the tube it lands on, as that roof bar
          // does: a tube meeting it square -- the dash bar into the pillar,
          // its coped end trimmed -- stays where it meets it, not 10 cm down
          // at the door bar's junction, a kink it doesn't have.)
          const c0 = through[0].c;
          const alongB = Math.abs(dot(dA, norm(sub(B.pts[c0.seg + 1], B.pts[c0.seg])))) > 0.5;
          if (P.trimmed && alongB) {
            let bestD = 120;
            bars.forEach((C) => {
              if (C === A || C === B) return;
              [C.pts[0], C.pts[C.pts.length - 1]].forEach((p) => {
                const c = closestOnBar(B, p);
                if (c.d > B.r + C.r + GAP) return;
                const d = dist(c.q, through[0].c.q);
                if (d < bestD) { bestD = d; q = c.q; }
              });
            });
          }
          through[0].c.q = q;
          const J = insertPoint(through[0].B, through[0].c.q);
          A.pts[ei] = J;
          through.slice(1).forEach((x) => { if (!inLine(x) && closestOnBar(x.B, J).d <= A.r + x.B.r + GAP) insertPoint(x.B, J, true); });
        } else {
          // (each tube's end nearest this one)
          const ends = near.map((x) => ({ B: x.B, bi: dist(P, x.B.pts[0]) <= dist(P, x.B.pts[x.B.pts.length - 1]) ? 0 : x.B.pts.length - 1 }));
          const J = mul(ends.reduce((s, x) => add(s, x.B.pts[x.bi]), P.slice()), 1 / (ends.length + 1));
          A.pts[ei] = J;
          ends.forEach((x) => { x.B.pts[x.bi] = J; });
        }
      });
    });
    // Tube ends landing on a tube within about its radius of each other (a
    // backstay and a roof rail on the main hoop's corner) are one joint: met
    // at one point between them. (Each end goes to its own nearest point on
    // the tube, and those only merge within 6 mm: a few mm off in the 3D model
    // made one corner a joint and its mirror image 2, with a stub of hoop
    // between -- a symmetrical cage loading differently left and right.)
    {
      const endVerts = new Set();
      bars.forEach((b) => { if (b.pts.length) { endVerts.add(b.pts[0]); endVerts.add(b.pts[b.pts.length - 1]); } });
      bars.forEach((B) => {
        const tol = Math.max(15, B.r + 5);
        const own = new Set([B.pts[0], B.pts[B.pts.length - 1]]);
        const vs = [...new Set(B.pts.filter((v) => endVerts.has(v) && !own.has(v)))];
        // (Each group of ends within tol of one another, a chain included, met
        // at their mean -- not pair by pair along the tube: a hoop runs up one
        // leg and down the other, so its mirror image's ends came in the other
        // order, and 3 ends by a foot made one joint on one side and 2 on the other.)
        const grp = vs.map((_, i) => i);
        const root = (i) => (grp[i] === i ? i : (grp[i] = root(grp[i])));
        for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) if (dist(vs[i], vs[j]) < tol) grp[root(i)] = root(j);
        const groups = new Map();
        vs.forEach((v, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(v); });
        groups.forEach((g) => {
          if (g.length < 2) return;
          const m = mul(g.reduce((t, v) => add(t, v), [0, 0, 0]), 1 / g.length);
          g.forEach((x) => { x[0] = m[0]; x[1] = m[1]; x[2] = m[2]; });
        });
        // (and the tube's own bend points that close to a joint: on it -- not a
        // stub of tube a few mm long beside it)
        B.pts.forEach((w, k) => {
          if (k === 0 || k === B.pts.length - 1 || endVerts.has(w)) return;
          const v = vs.find((x) => dist(x, w) < tol);
          if (v) { w[0] = v[0]; w[1] = v[1]; w[2] = v[2]; }
        });
        // (the same point twice in a row is one node: see nodeAt)
      });
      // (and each joint where its mirror image is: the 2 averaged -- an end
      // landing on its tube's vertex there, its mirror image on a point between
      // 2, were a few mm apart: enough for a plate to meet them differently)
      const ym = symmetric !== false ? feetMidY(feet) : null;
      if (ym != null) {
        const vs = [...endVerts], done = new Set();
        const mir = (p) => [p[0], 2 * ym - p[1], p[2]];
        vs.forEach((v) => {
          if (done.has(v)) return;
          let w = null, bd = 20;
          vs.forEach((x) => { if (done.has(x)) return; const d = dist(x, mir(v)); if (d < bd) { bd = d; w = x; } });
          if (!w) return;
          const m = mul(add(v, mir(w)), 0.5);
          if (w === v || dist(v, w) < 1e-6) m[1] = ym;
          // (every end at either one -- several tubes' ends meet at a joint)
          const at = (q) => vs.filter((x) => dist(x, q) < 1e-6);
          const vg = at(v), wg = at(w), mm = mir(m);
          vg.forEach((x) => { x[0] = m[0]; x[1] = m[1]; x[2] = m[2]; done.add(x); });
          if (wg.some((x) => !vg.includes(x))) wg.forEach((x) => { x[0] = mm[0]; x[1] = mm[1]; x[2] = mm[2]; done.add(x); });
        });
        // (each tube's own points snapped onto a joint above: onto it again, moved)
        bars.forEach((B) => {
          const tol = Math.max(15, B.r + 5);
          const own = new Set([B.pts[0], B.pts[B.pts.length - 1]]);
          const js = B.pts.filter((v) => endVerts.has(v) && !own.has(v));
          B.pts.forEach((w, k) => {
            if (k === 0 || k === B.pts.length - 1 || endVerts.has(w)) return;
            const v = js.find((x) => dist(x, w) < tol);
            if (v) { w[0] = v[0]; w[1] = v[1]; w[2] = v[2]; }
          });
        });
      }
    }
    // Tubes crossing mid-span (an X): welded where their axes pass closest.
    for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
      const A = bars[i], B = bars[j];
      for (let s = 0; s < A.pts.length - 1; s++) for (let u = 0; u < B.pts.length - 1; u++) {
        const c = segSeg(A.pts[s], A.pts[s + 1], B.pts[u], B.pts[u + 1]);
        if (!c || c.d > (A.r + B.r) * 0.75) continue;
        const da = dist(A.pts[s], A.pts[s + 1]), db = dist(B.pts[u], B.pts[u + 1]);
        const inA = c.s * da > A.r + B.r && (1 - c.s) * da > A.r + B.r;
        const inB = c.t * db > A.r + B.r && (1 - c.t) * db > A.r + B.r;
        // (Near either one's end, it's that end welded on: done above.)
        if (!inA || !inB) continue;
        const ang = Math.abs(dot(norm(sub(A.pts[s + 1], A.pts[s])), norm(sub(B.pts[u + 1], B.pts[u]))));
        if (ang > 0.985) continue; // (near-parallel tubes side by side, not a crossing)
        // (On the thicker one's axis -- halfway between, a primary tube
        // crossing a thinner bar would be kinked there; same size: halfway.)
        const dA = A.D || 2 * A.r, dB = B.D || 2 * B.r;
        const m = dA > dB + 1 ? c.p : dB > dA + 1 ? c.q : mul(add(c.p, c.q), 0.5);
        // (Both tubes' vertex there moved, in place, to that one point -- each
        // on its own axis, up to a tube's width apart, they'd be 2 nodes and
        // the X not welded at all.)
        [insertPoint(A, m, true), insertPoint(B, m, true)].forEach((v) => { v[0] = m[0]; v[1] = m[1]; v[2] = m[2]; });
        s = A.pts.length; break; // (one crossing per pair of tubes)
      }
    }

    // Nodes: vertices at the same place (within 3 mm) are one node.
    const nodes = [];
    const grid = new Map();
    function nodeAt(p) {
      const key = (x, y, z) => x + "," + y + "," + z;
      const gx = Math.floor(p[0] / 5), gy = Math.floor(p[1] / 5), gz = Math.floor(p[2] / 5);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(key(gx + dx, gy + dy, gz + dz));
        if (list) for (const n of list) if (dist(nodes[n], p) < 3) return n;
      }
      nodes.push(p.slice());
      const k = key(gx, gy, gz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(nodes.length - 1);
      return nodes.length - 1;
    }
    // Elements: no longer than 150 mm (so loads and the drawn deflection
    // have nodes to work with along each tube).
    const elems = [];
    bars.forEach((bar, bi) => {
      bar.nodes = [];
      for (let s = 0; s < bar.pts.length; s++) {
        const p = bar.pts[s];
        if (s > 0) {
          const a = bar.pts[s - 1], L = dist(a, p);
          const n = Math.ceil(L / 150);
          for (let k = 1; k < n; k++) bar.nodes.push(nodeAt(add(a, mul(sub(p, a), k / n))));
        }
        bar.nodes.push(nodeAt(p));
      }
      for (let s = 1; s < bar.nodes.length; s++) {
        const n1 = bar.nodes[s - 1], n2 = bar.nodes[s];
        if (n1 === n2) continue;
        elems.push({ n1, n2, bar: bi, D: bar.D, t: bar.t, material: bar.material });
      }
    });

    // Supports: whatever sits on a mounting foot (the tube ends welded to it).
    const fixed = new Set();
    nodes.forEach((p, n) => { if (onFoot(p, 30)) fixed.add(n); });
    // (A tube end down on the floor elsewhere -- a brace to the tunnel, say --
    // sits on a plate of its own: fixed too.)
    const floorZ = feet.length ? Math.min(...feet.map((f) => f.max[2])) + 40 : -Infinity;
    const endCount = new Map();
    bars.forEach((b) => b.nodes.forEach((n, i) => { if (i === 0 || i === b.nodes.length - 1) endCount.set(n, (endCount.get(n) || 0) + 1); }));
    const used = new Map();
    elems.forEach((e) => { used.set(e.n1, (used.get(e.n1) || 0) + 1); used.set(e.n2, (used.get(e.n2) || 0) + 1); });
    nodes.forEach((p, n) => { if (p[2] <= floorZ && used.get(n) === 1 && endCount.get(n)) fixed.add(n); });
    // (And one ahead of the front feet -- the transverse bars or a 253-25
    // reaching the strut tower: welded to a plate there, like a foot.)
    const frontX = feet.length ? Math.min(...feet.map((f) => f.min[0])) : -Infinity;
    // (those, the strut towers', for a strut tower impact)
    const strutNodes = [];
    // (a tip: every tube there ends there -- one, or a 253-25's upper and lower bars meeting on the tower)
    nodes.forEach((p, n) => { if (p[0] < frontX - 50 && endCount.get(n) && endCount.get(n) === used.get(n)) { fixed.add(n); strutNodes.push(n); } });
    // Each foot's nodes, by its row (feet[i].row), for a foot impact.
    const footNodes = {};
    feet.forEach((f) => {
      if (!f.row) return;
      footNodes[f.row] = [...fixed].filter((n) => { const p = nodes[n]; return p[0] >= f.min[0] - 30 && p[0] <= f.max[0] + 30 && p[1] >= f.min[1] - 30 && p[1] <= f.max[1] + 30 && p[2] >= f.min[2] - 30 && p[2] <= f.max[2] + 30; });
    });

    // Only what's connected to a foot carries anything.
    const adj = nodes.map(() => []);
    elems.forEach((e, i) => { adj[e.n1].push(i); adj[e.n2].push(i); });
    const reached = new Uint8Array(nodes.length);
    const queue = [...fixed];
    queue.forEach((n) => (reached[n] = 1));
    while (queue.length) {
      const n = queue.pop();
      for (const ei of adj[n]) {
        const e = elems[ei], o = e.n1 === n ? e.n2 : e.n1;
        if (!reached[o]) { reached[o] = 1; queue.push(o); }
      }
    }
    const loose = [...new Set(elems.filter((e) => !reached[e.n1]).map((e) => bars[e.bar].file))];
    return { nodes, elems: elems.filter((e) => reached[e.n1]), bars, fixed: [...fixed], footNodes, strutNodes, loose };
  }

  // Closest points between segments ab and cd: { s, t, p, q, d }.
  function segSeg(a, b, c, d) {
    const u = sub(b, a), v = sub(d, c), w = sub(a, c);
    const A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), Ee = dot(v, w);
    const den = A * C - B * B;
    if (den < 1e-9) return null;
    let s = (B * Ee - C * D) / den, t = (A * Ee - B * D) / den;
    s = Math.max(0, Math.min(1, s)); t = Math.max(0, Math.min(1, t));
    const p = add(a, mul(u, s)), q = add(c, mul(v, t));
    return { s, t, p, q, d: dist(p, q) };
  }

  // ---- 3. Beam elements ----
  function sectionProps(D, t) {
    const d = Math.max(0, D - 2 * t);
    const A = Math.PI / 4 * (D * D - d * d);
    const I = Math.PI / 64 * (D ** 4 - d ** 4);
    return { A, I, J: 2 * I, c: D / 2 };
  }
  // Local axes: ex along the element, ey/ez any perpendicular pair (a round tube bends the same either way).
  function localAxes(p1, p2) {
    const ex = norm(sub(p2, p1));
    const ref = Math.abs(ex[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const ey = norm(cross(ref, ex));
    const ez = cross(ex, ey);
    return [ex, ey, ez];
  }
  function localStiffness(L, s) {
    const k = Array.from({ length: 12 }, () => new Float64Array(12));
    const EA = E * s.A / L, GJ = G * s.J / L, EI = E * s.I;
    const set = (i, j, v) => { k[i][j] += v; if (i !== j) k[j][i] += v; };
    set(0, 0, EA); set(6, 6, EA); set(0, 6, -EA);
    set(3, 3, GJ); set(9, 9, GJ); set(3, 9, -GJ);
    const a = 12 * EI / L ** 3, b = 6 * EI / L ** 2, c = 4 * EI / L, d = 2 * EI / L;
    // v / thz
    set(1, 1, a); set(7, 7, a); set(1, 7, -a);
    set(1, 5, b); set(1, 11, b); set(5, 7, -b); set(7, 11, -b);
    set(5, 5, c); set(11, 11, c); set(5, 11, d);
    // w / thy
    set(2, 2, a); set(8, 8, a); set(2, 8, -a);
    set(2, 4, -b); set(2, 10, -b); set(4, 8, b); set(8, 10, b);
    set(4, 4, c); set(10, 10, c); set(4, 10, d);
    return k;
  }
  // A beam's geometric stiffness for axial force N (tension positive): a
  // compressed tube (or a whole compressed frame) gets less stiff sideways,
  // down to buckling -- without it a hoop with no diagonal would seem as
  // stable as one with. (The standard consistent matrix, torsion left out.)
  function geometricStiffness(L, N) {
    const k = Array.from({ length: 12 }, () => new Float64Array(12));
    const c = N / L, a = 6 / 5, b = L / 10, d = 2 * L * L / 15, e = L * L / 30;
    const put = (idx, m) => idx.forEach((i, r) => idx.forEach((j, s) => { k[i][j] += c * m[r][s]; }));
    put([1, 5, 7, 11], [[a, b, -a, b], [b, d, -b, -e], [-a, -b, a, -b], [b, -e, -b, d]]);
    put([2, 4, 8, 10], [[a, -b, -a, -b], [-b, d, b, -e], [-a, b, a, b], [-b, -e, b, d]]);
    return k;
  }
  // T (12x12) from global to local: block diagonal of the axes as rows.
  function toLocal(axes, g) {
    const out = new Float64Array(12);
    for (let blk = 0; blk < 4; blk++) for (let r = 0; r < 3; r++) {
      out[blk * 3 + r] = axes[r][0] * g[blk * 3] + axes[r][1] * g[blk * 3 + 1] + axes[r][2] * g[blk * 3 + 2];
    }
    return out;
  }

  // ---- 4. A skyline (profile) Cholesky solver ----
  // dof numbering follows a reverse Cuthill-McKee order of the nodes, which
  // keeps the profile narrow.
  function rcmOrder(nNodes, elems, extraLinks) {
    const adj = Array.from({ length: nNodes }, () => new Set());
    elems.forEach((e) => { adj[e.n1].add(e.n2); adj[e.n2].add(e.n1); });
    (extraLinks || []).forEach(([a, b]) => { adj[a].add(b); adj[b].add(a); });
    const order = [], seen = new Uint8Array(nNodes);
    const deg = (n) => adj[n].size;
    for (;;) {
      let start = -1;
      for (let n = 0; n < nNodes; n++) if (!seen[n] && (start < 0 || deg(n) < deg(start))) start = n;
      if (start < 0) break;
      const q = [start]; seen[start] = 1;
      while (q.length) {
        const n = q.shift();
        order.push(n);
        [...adj[n]].filter((m) => !seen[m]).sort((a, b) => deg(a) - deg(b)).forEach((m) => { seen[m] = 1; q.push(m); });
      }
    }
    return order.reverse();
  }

  function Skyline(n) {
    this.n = n;
    this.first = new Int32Array(n).fill(0x7fffffff);
  }
  Skyline.prototype.touch = function (i, j) { // (row i, column j, i <= j)
    if (i > j) { const x = i; i = j; j = x; }
    if (i < this.first[j]) this.first[j] = i;
  };
  Skyline.prototype.alloc = function () {
    this.base = new Int32Array(this.n + 1);
    for (let j = 0; j < this.n; j++) {
      if (this.first[j] > j) this.first[j] = j;
      this.base[j + 1] = this.base[j] + (j - this.first[j] + 1);
    }
    this.a = new Float64Array(this.base[this.n]);
  };
  Skyline.prototype.addAt = function (i, j, v) {
    if (i > j) { const x = i; i = j; j = x; }
    this.a[this.base[j] + i - this.first[j]] += v;
  };
  Skyline.prototype.get = function (i, j) {
    if (i > j) { const x = i; i = j; j = x; }
    return i < this.first[j] ? 0 : this.a[this.base[j] + i - this.first[j]];
  };
  // In place: K = U^T U.
  Skyline.prototype.factor = function () {
    const { n, first, base, a } = this;
    for (let j = 0; j < n; j++) {
      const fj = first[j], bj = base[j];
      for (let i = fj; i < j; i++) {
        const fi = first[i], bi = base[i];
        const k0 = Math.max(fi, fj);
        let s = a[bj + i - fj];
        for (let k = k0; k < i; k++) s -= a[bi + k - fi] * a[bj + k - fj];
        a[bj + i - fj] = s / a[bi + i - fi];
      }
      let s = a[bj + j - fj];
      for (let k = fj; k < j; k++) s -= a[bj + k - fj] * a[bj + k - fj];
      if (!(s > 0)) return false;
      a[bj + j - fj] = Math.sqrt(s);
    }
    return true;
  };
  Skyline.prototype.solve = function (f) {
    const { n, first, base, a } = this;
    const y = Float64Array.from(f);
    for (let j = 0; j < n; j++) {
      let s = y[j];
      for (let k = first[j]; k < j; k++) s -= a[base[j] + k - first[j]] * y[k];
      y[j] = s / a[base[j] + j - first[j]];
    }
    for (let j = n - 1; j >= 0; j--) {
      y[j] /= a[base[j] + j - first[j]];
      const xj = y[j];
      for (let k = first[j]; k < j; k++) y[k] -= a[base[j] + k - first[j]] * xj;
    }
    return y;
  };

  // ---- 5. A load test ----
  // A rigid stamp pushed along `dir` (one extra unknown: how far it moves),
  // on the contact nodes, with a total force `force` (N). Contacts that
  // would pull rather than push are let go and the cage solved again.
  function solveStamp(frame, contacts, dir, force) {
    const { nodes, elems, fixed } = frame;
    const fixedSet = new Set(fixed);
    elems.forEach((e) => {
      e.axes = localAxes(nodes[e.n1], nodes[e.n2]);
      e.L = dist(nodes[e.n1], nodes[e.n2]);
      e.sec = sectionProps(e.D, e.t);
      if (e.boost) e.sec = { A: e.sec.A * e.boost, I: e.sec.I * e.boost, J: e.sec.J * e.boost, c: e.sec.c };
      e.kl = localStiffness(e.L, e.sec);
    });
    let active = contacts.slice();
    let result = null;
    for (let iter = 0; iter < 6; iter++) {
      // Dof numbering: free nodes in RCM order, 6 each, then the stamp's 1.
      const links = active.map((n, i) => [n, active[(i + 1) % active.length]]);
      const order = rcmOrder(nodes.length, elems, links).filter((n) => !fixedSet.has(n));
      const dofOf = new Int32Array(nodes.length).fill(-1);
      order.forEach((n, i) => (dofOf[n] = i * 6));
      const nd = order.length * 6 + 1, sd = nd - 1;
      const K = new Skyline(nd);
      const edofs = (e) => {
        const out = [];
        [e.n1, e.n2].forEach((n) => { for (let k = 0; k < 6; k++) out.push(dofOf[n] < 0 ? -1 : dofOf[n] + k); });
        return out;
      };
      elems.forEach((e) => {
        const ds = edofs(e).filter((d) => d >= 0);
        for (const i of ds) for (const j of ds) K.touch(i, j);
      });
      active.forEach((n) => { if (dofOf[n] >= 0) for (let k = 0; k < 3; k++) K.touch(dofOf[n] + k, sd); });
      K.touch(sd, sd);
      K.alloc();
      elems.forEach((e) => {
        const kg = globalStiffness(e);
        const ds = edofs(e);
        // (each upper-triangle entry once)
        for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
          if (ds[i] >= 0 && ds[j] >= 0 && ds[i] <= ds[j]) K.addAt(ds[i], ds[j], kg[i][j]);
        }
      });
      // The stamp: stiff links along dir between it and each contact node.
      const kLink = 1e7;
      active.forEach((n) => {
        if (dofOf[n] < 0) return;
        K.addAt(sd, sd, kLink);
        for (let a = 0; a < 3; a++) {
          K.addAt(dofOf[n] + a, sd, -kLink * dir[a]);
          // (along the push, tied to the stamp; across it, held: the stamp
          // stays where it bears -- the FIA's stamp "remains in the area" of
          // its corner -- so what it pushes doesn't slide out from under it.
          // Not a strut tower's: frame.slides, see runTest.)
          const across = frame.slides ? 0 : kLink;
          for (let b = a; b < 3; b++) K.addAt(dofOf[n] + a, dofOf[n] + b, kLink * dir[a] * dir[b] + across * ((a === b ? 1 : 0) - dir[a] * dir[b]));
        }
      });
      if (!active.length) K.addAt(sd, sd, 1);
      // (A pushed foot moves with the floor but stays flat on it: its rotations held.)
      (frame.rotFixed || []).forEach((n) => { if (dofOf[n] >= 0) for (let k = 3; k < 6; k++) K.addAt(dofOf[n] + k, dofOf[n] + k, 1e12); });
      const f = new Float64Array(nd);
      f[sd] = force;
      if (!K.factor()) return { error: "The cage can't be solved as drawn: part of it moves freely (a mechanism)." };
      const x = K.solve(f);
      const u = nodes.map((_, n) => {
        const out = new Float64Array(6);
        if (dofOf[n] >= 0) for (let k = 0; k < 6; k++) out[k] = x[dofOf[n] + k];
        return out;
      });
      const stampMove = x[sd];
      // Contact forces: k (s - dir.u) >= 0 to push.
      // (Only let go of a contact that clearly pulls -- not one that carries
      // next to nothing either way, which would make 2 mirror-image contacts
      // fall on different sides of zero and the load lopsided.)
      const pushing = active.filter((n) => kLink * (stampMove - dot(dir, [u[n][0], u[n][1], u[n][2]])) > -0.02 * force / active.length);
      result = { u, stampMove, contacts: active };
      // (A foot's tubes are welded to the plate pushed: none let go, pulling or not.)
      if (frame.bonded || pushing.length === active.length || !pushing.length) break;
      active = pushing;
    }
    // Stresses at each element's ends.
    elems.forEach((e) => {
      const g = new Float64Array(12);
      for (let k = 0; k < 6; k++) { g[k] = result.u[e.n1][k]; g[6 + k] = result.u[e.n2][k]; }
      const ul = toLocal(e.axes, g);
      const fl = new Float64Array(12);
      for (let i = 0; i < 12; i++) { let s = 0; for (let j = 0; j < 12; j++) s += e.kl[i][j] * ul[j]; fl[i] = s; }
      const N = fl[6], T = fl[9], s = e.sec;
      const vm = (My, Mz) => {
        const sig = Math.abs(N) / s.A + Math.hypot(My, Mz) * s.c / s.I;
        const tau = Math.abs(T) * s.c / s.J;
        return Math.sqrt(sig * sig + 3 * tau * tau);
      };
      const fy = (MATERIALS[e.material] || MATERIALS[DEFAULT_MATERIAL]).yield;
      e.ul = ul;
      e.stress = [vm(fl[4], fl[5]), vm(fl[10], fl[11])];
      e.util = e.stress.map((v) => v / fy);
      e.axial = N;
    });
    return result;
  }
  function globalStiffness(e) {
    // Tt k T, by 3x3 blocks.
    const R = e.axes, k = e.kl;
    const out = Array.from({ length: 12 }, () => new Float64Array(12));
    for (let bi = 0; bi < 4; bi++) for (let bj = 0; bj < 4; bj++) {
      // block = R^T k_b R
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        let s = 0;
        for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) s += R[p][i] * k[bi * 3 + p][bj * 3 + q] * R[q][j];
        out[bi * 3 + i][bj * 3 + j] = s;
      }
    }
    return out;
  }

  // ---- 5b. Past yield: plastic hinges, ruptures, buckling ----
  // The load goes on in steps, each up to the next event:
  //  - hinge: a tube end reaches its plastic moment (Z fy, less with the
  //    axial force; at a weld, the weld's strength): it keeps that moment and
  //    turns freely from there on -- the tube bends for good there;
  //  - rupture: a hinge has turned more than the tube (or the weld) takes,
  //    or a tube in tension has stretched more than it takes: it breaks
  //    there, what it carried goes to the rest of the cage;
  //  - buckle: a tube in compression (between its junctions) reaches its
  //    buckling load: it shortens from there, keeping that load
  //    (BUCKLE_RESIDUAL) and its bending, but no more stiffness along it;
  //  - yield: a tube in tension reaches its yield load: it stretches from
  //    there on.
  // The stamp is pushed in step by step and the force it takes read off;
  // the cage's shape follows (each tube's stretch measured against its own
  // length), so a folding tube pulls on what holds its ends. A comparison of
  // designs, not a crash simulation.
  const MAX_EVENTS = 600;
  function invSmall(m) {
    const n = m.length, a = m.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
    const scale = m.reduce((mx, r) => r.reduce((x, v) => Math.max(x, Math.abs(v)), mx), 0) || 1;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
      if (Math.abs(a[p][c]) < 1e-9 * scale) return null;
      [a[c], a[p]] = [a[p], a[c]];
      const d = a[c][c];
      for (let j = 0; j < 2 * n; j++) a[c][j] /= d;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = a[r][c];
        if (f) for (let j = 0; j < 2 * n; j++) a[r][j] -= f * a[c][j];
      }
    }
    return a.map((r) => r.slice(n));
  }
  // An element's local dofs let go: an end's bending rotations (a hinge),
  // its axial (yield), or all six (broken).
  function releasedDofs(e) {
    const out = [];
    [0, 1].forEach((k) => {
      const b = k * 6;
      if (e.broken[k]) { for (let i = 0; i < 6; i++) out.push(b + i); return; }
      e.rel[k].forEach((i) => out.push(b + i));
    });
    return out;
  }
  // Its stiffness with those let go, and how the released dofs follow the
  // node's: cond (released x the 12). A released dof is the element's own,
  // tied to the node's by a spring: none when broken, a little of its
  // stiffness after a hinge or a yield -- steel gets a bit stronger as it
  // yields (strain hardening), and a hinge with nothing at all would leave a
  // folding tube a loose chain. Then condensed out (static condensation).
  const HARDENING = 0.02;
  function condensed(e) {
    if (e.kc) return e.kc;
    // (Broken at one end and hinged at the other: a loose piece, carrying nothing.)
    if ((e.broken[0] && (e.rel[1].size || e.broken[1])) || (e.broken[1] && e.rel[0].size)) { e.kc = { k: null, rel: [], ret: null, cond: null }; return e.kc; }
    const rel = releasedDofs(e);
    if (!rel.length) { e.kc = { k: e.kt || e.kl, rel, ret: null, cond: null }; return e.kc; }
    const relSet = new Set(rel);
    const all = Array.from({ length: 12 }, (_, i) => i);
    const spring = rel.map((r) => {
      if (e.broken[r < 6 ? 0 : 1]) return 0;
      const i = r % 6;
      if (i === 0) return HARDENING * E * e.sec.A / e.L;
      if (i === 4 || i === 5) return HARDENING * 4 * E * e.sec.I / e.L;
      return 0;
    });
    // Kii (the element's own released dofs), Kin (to the node's 12).
    const km = e.kt || e.kl;
    const kii = rel.map((i, a) => rel.map((j, b) => km[i][j] + (a === b ? spring[a] : 0)));
    const kin = rel.map((i, a) => all.map((j) => (relSet.has(j) ? (j === i ? -spring[a] : 0) : km[i][j])));
    const inv = invSmall(kii);
    if (!inv) { e.kc = { k: null, rel, ret: all, cond: null }; return e.kc; }
    const cond = rel.map((_, a) => all.map((j) => { let s = 0; rel.forEach((_, b) => { s -= inv[a][b] * kin[b][j]; }); return s; }));
    const k = Array.from({ length: 12 }, () => new Float64Array(12));
    all.forEach((i) => all.forEach((j) => {
      let s = relSet.has(i) || relSet.has(j) ? (i === j ? spring[rel.indexOf(i)] : 0) : km[i][j];
      // + Kni cond
      rel.forEach((_, a) => { s += kin[a][i] * cond[a][j]; });
      k[i][j] = s;
    }));
    e.kc = { k, rel, ret: all, cond };
    return e.kc;
  }  function toGlobalMatrix(axes, k) {
    const out = Array.from({ length: 12 }, () => new Float64Array(12));
    for (let bi = 0; bi < 4; bi++) for (let bj = 0; bj < 4; bj++) {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        let s = 0;
        for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) s += axes[p][i] * k[bi * 3 + p][bj * 3 + q] * axes[q][j];
        out[bi * 3 + i][bj * 3 + j] = s;
      }
    }
    return out;
  }
  function localToGlobal(axes, f, off) {
    return [0, 1, 2].map((c) => axes[0][c] * f[off] + axes[1][c] * f[off + 1] + axes[2][c] * f[off + 2]);
  }

  // Gussets (gussets: [{ file, min, max }], their boxes in mm, from the 3D
  // model): each welded into the tube junction it sits at -- the junction
  // (2 tubes or more) nearest its middle, within reach of it. There, the
  // weld no longer gives first (the gusset carries the joint: a tube's full
  // strength, and its usual bend before breaking), and the tubes beside it
  // are stiffer and stronger along the gusset's length -- twice, over that
  // share of their first element -- so a tube bends for good past the
  // gusset's end rather than at the joint. (A gusset to the car's own
  // A-pillar is PILLAR_BOOST's, not one of these.) The junctions gusseted.
  // How far each gusset has to move to stay on its tubes as simulated: the
  // tubes are straightened, made symmetrical and snapped to their junctions,
  // a cm or more from where the model draws them (and the gusset with them).
  // { file: [dx, dy, dz] } (mm): the mean of the 2 nearest tubes' own moves there.
  function gussetOffsets(frame, gussets) {
    const near = (pts, p) => {
      let best = null;
      for (let s = 0; s < pts.length - 1; s++) {
        const a = pts[s], ab = sub(pts[s + 1], a);
        const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
        const q = add(a, mul(ab, t)), d = dist(p, q);
        if (!best || d < best.d) best = { q, d };
      }
      return best;
    };
    const out = {};
    gussets.forEach((g) => {
      const c = mul(add(g.min, g.max), 0.5);
      const tubes = frame.bars.filter((b) => b.raw && b.raw.length > 1 && b.pts.length > 1)
        .map((b) => ({ b, r: near(b.raw, c) })).filter((x) => x.r.d < 150).sort((x, y) => x.r.d - y.r.d).slice(0, 2);
      if (!tubes.length) return;
      // (each: where its simulated tube is, against where it was modeled, nearest the gusset)
      const moves = tubes.map(({ b, r }) => sub(near(b.pts, r.q).q, r.q));
      out[g.file] = mul(moves.reduce((t, m) => add(t, m), [0, 0, 0]), 1 / moves.length);
    });
    return out;
  }
  // Each junction gusset as the load test's tubes have it: a triangle from
  // the junction along the 2 tubes it bridges (those whose middle direction
  // points to where the gusset sits), its legs about the gusset's own size --
  // drawn in place of the model's plate, which sits on the model's tubes, not
  // these (straightened, symmetrical, snapped). { file: [J, A, B] } (mm).
  // (The gussets to the car's own A- and B-pillars, and 253-9's bend gusset: none -- drawn as modeled.)
  function gussetTriangles(frame, gussets) {
    const { nodes, elems, bars } = frame;
    const barsAt = new Map();
    bars.forEach((b, bi) => (b.nodes || []).forEach((n) => { if (!barsAt.has(n)) barsAt.set(n, new Set()); barsAt.get(n).add(bi); }));
    const out = {};
    gussets.forEach((g) => {
      if (/^[AB]-pillar gusset/i.test(g.file || "")) return;
      // (Nor 253-9's bend bars' gusset: a long plate between the 2 door bars, at no junction -- drawn as modeled.)
      if (/^Door bar gusset 253-9/i.test(g.file || "")) return;
      const c = mul(add(g.min, g.max), 0.5);
      const half = len(sub(g.max, g.min)) / 2, reach = Math.max(80, half * 1.5);
      // (its legs: as long as the model's plate is across -- its box's longest
      // side, less a tube's half width the plate's edge wraps; a triangle with
      // legs L at angle a spans max(L, 2 L sin(a/2)))
      const span = Math.max(...sub(g.max, g.min)) - 20;
      // The junction and the 2 tubes leaving it whose triangle's middle is
      // nearest the plate's: the corner it fills -- not just the nearest
      // junction (a roof corner gusset's middle is nearer where 253-31 meets
      // the windshield bar than the corner it's welded into.)
      let best = null;
      barsAt.forEach((set, n) => {
        if (set.size < 2 || dist(nodes[n], c) > reach) return;
        const J = nodes[n];
        // (the tubes leaving the junction: each element's direction from it)
        const dirs = elems.filter((e) => e.n1 === n || e.n2 === n).map((e) => norm(sub(nodes[e.n1 === n ? e.n2 : e.n1], J)));
        for (let i = 0; i < dirs.length; i++) for (let j = i + 1; j < dirs.length; j++) {
          const cos = dot(dirs[i], dirs[j]);
          if (cos > 0.97 || cos < -0.97) continue; // (in line: no corner between them)
          const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
          const L = Math.max(50, Math.min(220, span / Math.max(1, 2 * Math.sin(ang / 2))));
          const d = dist(add(J, mul(add(dirs[i], dirs[j]), L / 3)), c);
          if (!best || d < best.d) best = { d, tri: [J, add(J, mul(dirs[i], L)), add(J, mul(dirs[j], L))] };
        }
      });
      if (best) out[g.file] = best.tri;
    });
    return out;
  }
  function markGussets(frame, gussets) {
    const { nodes, elems, bars } = frame;
    const barsAt = new Map();
    bars.forEach((b, bi) => (b.nodes || []).forEach((n) => { if (!barsAt.has(n)) barsAt.set(n, new Set()); barsAt.get(n).add(bi); }));
    const junctions = [...barsAt.keys()].filter((n) => barsAt.get(n).size >= 2);
    const done = new Set();
    gussets.forEach((g) => {
      if (/^A-pillar gusset/i.test(g.file || "")) return;
      const c = mul(add(g.min, g.max), 0.5);
      const half = len(sub(g.max, g.min)) / 2;
      let best = null, bd = Math.max(80, half * 1.5);
      junctions.forEach((n) => { const d = dist(nodes[n], c); if (d < bd) { bd = d; best = n; } });
      if (best == null) return;
      done.add(best);
      // (its legs: about the box's half diagonal, 60 to 150 mm)
      const reach = Math.max(60, Math.min(150, half));
      elems.forEach((e) => {
        if (e.n1 !== best && e.n2 !== best) return;
        const gb = 1 + Math.min(1, reach / (dist(nodes[e.n1], nodes[e.n2]) || 1));
        e.boost = Math.max(e.boost || 1, gb);
        e.gusset = e.gusset || [false, false];
        e.gusset[e.n1 === best ? 0 : 1] = true;
      });
    });
    return [...done];
  }
  function solvePlastic(frame, contacts, dir, force, toFailure, pending) {
    // (toFailure: no force to stop at -- pushed until the cage gives way,
    // on to MAX_PUSH; force still sizes the first steps.)
    const { nodes, elems, fixed, bars } = frame;
    const nodes0 = nodes.map((p) => p.slice()); // (where they were: see seedFold)
    const fixedSet = new Set(fixed);
    const barsAt = new Map();
    bars.forEach((b, bi) => (b.nodes || []).forEach((n) => { if (!barsAt.has(n)) barsAt.set(n, new Set()); barsAt.get(n).add(bi); }));
    const degree = new Map();
    elems.forEach((e) => [e.n1, e.n2].forEach((n) => degree.set(n, (degree.get(n) || 0) + 1)));
    const isWeld = (n) => fixedSet.has(n) || (barsAt.get(n) || new Set()).size > 1;
    // Each element end where its tube ends, welded onto another tube there
    // (see END_WELD) -- not on a foot (welded to the plate), nor where
    // another piece of the same tube carries on: one ending there too in line
    // with it (a tube the model draws in 2 pieces), or one the cage declares
    // the same bent tube (frame.sameTube(fileA, fileB): a halo's windshield
    // bar and its sides, one U).
    const endWeld = new Map(); // "elemIndex:k" -> the axis of the tube it's welded onto there (null: none to bear on)
    {
      const endsAt = new Map(); // node -> [{ e, i, k, dir }] (elements at the end of their bar there)
      bars.forEach((b, bi) => {
        const ns = b.nodes || [];
        if (ns.length < 2) return;
        [[ns[0], ns[1]], [ns[ns.length - 1], ns[ns.length - 2]]].forEach(([n, m]) => {
          const i = elems.findIndex((e) => e.bar === bi && ((e.n1 === n && e.n2 === m) || (e.n2 === n && e.n1 === m)));
          if (i < 0) return;
          if (!endsAt.has(n)) endsAt.set(n, []);
          // (its direction over 50 mm or more: a node a mm or 2 away would skew it)
          const order = n === ns[0] ? ns : ns.slice().reverse();
          const far = order.find((q) => dist(nodes[q], nodes[n]) >= 50) || order[order.length - 1];
          endsAt.get(n).push({ i, k: elems[i].n1 === n ? 0 : 1, bi, dir: norm(sub(nodes[far], nodes[n])) });
        });
      });
      endsAt.forEach((list, n) => {
        if (fixedSet.has(n) || (barsAt.get(n) || new Set()).size < 2) return;
        // The tube running on through here, its axis: one passing through
        // (its neighbours either side), else 2 pieces of one tube ending here
        // (in line, or a bend's 2 legs: the bend's axis at its apex).
        let chord = null;
        (barsAt.get(n) || new Set()).forEach((bi) => {
          if (chord) return;
          const ns = bars[bi].nodes || [], j = ns.indexOf(n);
          if (j > 0 && j < ns.length - 1) {
            // (over 50 mm or more each way: a node a mm or 2 from the joint
            // would skew it -- one side's corner differing from its mirror image's)
            let a = j - 1, c = j + 1;
            while (a > 0 && dist(nodes[ns[a]], nodes[n]) < 50) a--;
            while (c < ns.length - 1 && dist(nodes[ns[c]], nodes[n]) < 50) c++;
            chord = norm(sub(nodes[ns[c]], nodes[ns[a]]));
          }
        });
        // (2 ends in line are one tube drawn in 2 pieces only where nothing
        // runs on through there: a roof rail and a backstay meeting at the main
        // hoop's corner, nearly in line, are each welded onto the hoop)
        const joined = (x, y) => y !== x && y.bi !== x.bi && ((!chord && dot(x.dir, y.dir) < -0.9) ||
          (frame.sameTube && frame.sameTube(bars[x.bi].file, bars[y.bi].file)));
        const pieces = (x) => list.filter((y) => y !== x && list.some((z) => joined(y, z)));
        list.forEach((x) => {
          if (list.some((y) => joined(x, y))) return;
          let c = chord;
          if (!c) {
            const ps = pieces(x);
            const y = ps[0], z = y && ps.find((q) => joined(y, q));
            if (y && z) c = norm(sub(y.dir, z.dir));
          }
          endWeld.set(x.i + ":" + x.k, c && isFinite(c[0]) ? c : null);
        });
      });
    }
    elems.forEach((e, ei) => {
      e.axes = localAxes(nodes[e.n1], nodes[e.n2]);
      e.L = dist(nodes[e.n1], nodes[e.n2]);
      e.sec = sectionProps(e.D, e.t);
      const b = e.boost || 1;
      if (e.boost) e.sec = { A: e.sec.A * b, I: e.sec.I * b, J: e.sec.J * b, c: e.sec.c };
      e.kl = localStiffness(e.L, e.sec);
      e.rel = [new Set(), new Set()];
      e.broken = [false, false];
      e.removed = false;
      e.kc = null;
      e.fTot = new Float64Array(12);
      e.ulTot = new Float64Array(12);
      e.th = [[0, 0], [0, 0]];
      e.elong = 0;
      const m = MATERIALS[e.material] || MATERIALS[DEFAULT_MATERIAL];
      const d = Math.max(0, e.D - 2 * e.t);
      const Z = (e.D ** 3 - d ** 3) / 6 * b;
      e.cap = [e.n1, e.n2].map((n, k) => {
        // (a gusseted joint: the weld no longer the weak point -- see markGussets)
        const atJoint = isWeld(n) && !(e.gusset && e.gusset[k]);
        const end = atJoint && endWeld.has(ei + ":" + k);
        // (The weld itself: a tube's end welded onto another (END_WELD) or onto
        // a foot's plate. A tube running on through the joint -- the other
        // tube's end welded to its side, or 2 pieces of one bent tube, a halo's
        // U at its corner -- has the weld's heat-affected strength, but bends
        // as far as a plain tube before it tears.)
        const weld = end || (atJoint && fixedSet.has(n));
        const w = atJoint ? m.weld * (end ? END_WELD : 1) : 1;
        const A0 = Math.PI / 4 * (e.D ** 2 - d ** 2);
        return { Mp: Z * m.yield * w, Np: e.sec.A * m.yield * w, rot: (end ? END_WELD_ROTATION : weld ? WELD_HINGE_ROTATION : HINGE_ROTATION) * m.duct, weld,
          Vp: end ? (2 * A0 / Math.PI) * (m.yield / Math.sqrt(3)) * w : 0, chord: end ? endWeld.get(ei + ":" + k) : null };
      });
      e.breakStretch = BREAK_STRAIN * m.duct;
    });
    // Members (a tube between its junctions) for buckling.
    const pairKey = (a, b2, bar) => Math.min(a, b2) + "-" + Math.max(a, b2) + "-" + bar;
    const byPair = new Map(elems.map((e) => [pairKey(e.n1, e.n2, e.bar), e]));
    let memberId = 0;
    const members = [];
    bars.forEach((bar, bi) => {
      let cur = null;
      const ns = bar.nodes || [];
      for (let i = 1; i < ns.length; i++) {
        const e = byPair.get(pairKey(ns[i - 1], ns[i], bi));
        if (!e) { cur = null; continue; }
        if (!cur) { cur = { id: memberId++, elems: [], L: 0 }; members.push(cur); }
        cur.elems.push(e); cur.L += e.L; e.member = cur;
        if (isWeld(ns[i]) || degree.get(ns[i]) !== 2) cur = null;
      }
    });
    elems.forEach((e) => { if (!e.member) { const m = { id: memberId++, elems: [e], L: e.L }; members.push(m); e.member = m; } });
    members.forEach((m) => {
      const e = m.elems[0];
      const pcr = Math.PI ** 2 * E * e.sec.I / (m.L * m.L);
      m.Pcap = Math.min(pcr, e.cap[0].Np, e.cap[1].Np);
      m.buckled = false;
    });

    // Tubes the stamp reaches as it goes (pending: [node, how far in]):
    // in the links' layout from the start, each pushed once it's reached --
    // from there, its link pulls from where the stamp and it then were.
    // eng: node -> { s, u } (the stamp's travel and the node's displacement
    // when it was reached; the first contacts at 0).
    const gapOf = new Map(pending || []);
    const eng = new Map(contacts.map((n) => [n, { s: 0, u: new Float64Array(6) }]));
    contacts = contacts.concat([...gapOf.keys()].filter((n) => !eng.has(n)));
    // Dofs: free nodes (RCM order), 6 each, then the stamp's 1.
    const links = contacts.map((n, i) => [n, contacts[(i + 1) % contacts.length]]);
    const order = rcmOrder(nodes.length, elems, links).filter((n) => !fixedSet.has(n));
    const dofOf = new Int32Array(nodes.length).fill(-1);
    order.forEach((n, i) => (dofOf[n] = i * 6));
    const nd = order.length * 6 + 1, sd = nd - 1;
    const K = new Skyline(nd);
    const edofs = (e) => {
      const out = [];
      [e.n1, e.n2].forEach((n) => { for (let k = 0; k < 6; k++) out.push(dofOf[n] < 0 ? -1 : dofOf[n] + k); });
      return out;
    };
    elems.forEach((e) => { const ds = edofs(e).filter((d) => d >= 0); for (const i of ds) for (const j of ds) K.touch(i, j); });
    contacts.forEach((n) => { if (dofOf[n] >= 0) for (let k = 0; k < 3; k++) K.touch(dofOf[n] + k, sd); });
    K.touch(sd, sd);
    K.alloc();
    const kLink = 1e7;
    const kAcross = frame.slides ? 0 : kLink;

    const uTot = nodes.map(() => new Float64Array(6));
    const orig = nodes.map((p) => p.slice());
    let sTot = 0, rTot = 0;
    const marks = [];
    let events = 0, stopped = false, why = null, reachedTarget = false, foldPending = false;
    const hingedAt = new Set(); // node + bar with a hinge (the tube's other end there stays rigid)
    const BIG = 1e9;
    // Compression's share of the geometric stiffness: all of it until the
    // frame goes unstable; then none (see seedFold), so the fold can grow.
    let kgScale = 1, folding = false, unstableAt = null;
    // Solves spent following the fold (after the frame gave way, to MAX_PUSH):
    // only for the animation -- the result's settled by then -- so capped. A
    // piece the push has cut loose, held by nothing, snaps faster than the
    // stamp moves: the fold's taken a sliver at a time then, and thousands of
    // slivers held a test up for over a minute.
    let foldSolves = 0;
    const MAX_FOLD_SOLVES = 600;

    // The cage's shape now: each element's axes, length and stiffness.
    function reshape() {
      elems.forEach((e) => {
        e.axes = localAxes(nodes[e.n1], nodes[e.n2]);
        e.L = Math.max(1, dist(nodes[e.n1], nodes[e.n2]));
        e.kl = localStiffness(e.L, e.sec);
        // (its stiffness as it is now: elastic + geometric, for the axial force it carries)
        let N = e.removed ? 0 : e.fTot[6];
        if (N < 0) N *= kgScale;
        if (N) {
          const kg = geometricStiffness(e.L, N);
          e.kt = e.kl.map((row, i) => row.map((v, j) => v + kg[i][j]));
        } else e.kt = null;
        e.kc = null;
      });
    }
    // The elements no longer tied to anything that holds the cage (a foot, or
    // the stamp pushing it): joined through elements whole at both ends; one
    // broken at an end hangs on its other end's node.
    function looseElems() {
      const parent = new Int32Array(nodes.length).map((_, i) => i);
      const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
      elems.forEach((e) => { if (!e.removed && !e.broken[0] && !e.broken[1]) parent[find(e.n1)] = find(e.n2); });
      const grounded = new Set();
      fixed.forEach((n) => grounded.add(find(n)));
      contacts.forEach((n) => { if (eng.has(n)) grounded.add(find(n)); });
      return elems.filter((e) => {
        if (e.removed) return false;
        const n = !e.broken[0] ? e.n1 : !e.broken[1] ? e.n2 : -1;
        return n < 0 || !grounded.has(find(n));
      });
    }
    // One linear solve of the cage as it is now: load vector F, and the
    // stamp pushed in by sp (null: free).
    function solveNow(F, sp) {
      if (folding) foldSolves++;
      K.a.fill(0);
      const stiff = new Uint8Array(nodes.length);
      elems.forEach((e) => {
        if (e.removed) return;
        const c = condensed(e);
        if (!c.k) return;
        const kg = toGlobalMatrix(e.axes, c.k);
        const ds = edofs(e);
        for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) if (ds[i] >= 0 && ds[j] >= 0 && ds[i] <= ds[j]) K.addAt(ds[i], ds[j], kg[i][j]);
        if (!e.broken[0]) stiff[e.n1] = 1;
        if (!e.broken[1]) stiff[e.n2] = 1;
      });
      const live = contacts.filter((n) => dofOf[n] >= 0 && stiff[n] && eng.has(n));
      live.forEach((n) => {
        K.addAt(sd, sd, kLink);
        for (let a = 0; a < 3; a++) {
          K.addAt(dofOf[n] + a, sd, -kLink * dir[a]);
          // (across the push, held: the stamp keeps what it pushes from sliding off -- unless frame.slides)
          for (let b2 = a; b2 < 3; b2++) K.addAt(dofOf[n] + a, dofOf[n] + b2, kLink * dir[a] * dir[b2] + kAcross * ((a === b2 ? 1 : 0) - dir[a] * dir[b2]));
        }
      });
      // (A node nothing holds any more stays put; a tiny spring on every
      // dof keeps a free hinge's node from making the solve singular -- a
      // real mechanism then shows as a huge displacement.)
      order.forEach((n) => {
        const d0 = dofOf[n];
        for (let k = 0; k < 6; k++) K.addAt(d0 + k, d0 + k, stiff[n] ? (k < 3 ? 1 : 1e3) : 1e6);
      });
      K.addAt(sd, sd, 1);
      const rhs = Float64Array.from(F);
      if (sp != null) { K.addAt(sd, sd, BIG); rhs[sd] += BIG * sp; }
      (frame.rotFixed || []).forEach((n) => { if (dofOf[n] >= 0) for (let k = 3; k < 6; k++) K.addAt(dofOf[n] + k, dofOf[n] + k, 1e11); });
      if (!K.factor()) return null;
      const x = K.solve(rhs);
      const du = nodes.map((_, n) => {
        const o = new Float64Array(6);
        if (dofOf[n] >= 0) for (let k = 0; k < 6; k++) o[k] = x[dofOf[n] + k];
        return o;
      });
      // The force the stamp pushes with: its links' pull.
      let dr = 0;
      live.forEach((n) => { dr += kLink * (x[sd] - (dir[0] * du[n][0] + dir[1] * du[n][1] + dir[2] * du[n][2])); });
      // Each element: its local displacements (released dofs following the
      // others), forces, hinge rotation and plastic stretch per unit step.
      const per = elems.map((e) => {
        if (e.removed) return null;
        const g = new Float64Array(12);
        for (let k = 0; k < 6; k++) { g[k] = du[e.n1][k]; g[6 + k] = du[e.n2][k]; }
        const un = toLocal(e.axes, g); // (as the nodes move)
        const ul = Float64Array.from(un);
        const c = condensed(e);
        if (c.cond) c.rel.forEach((r, a) => { let s = 0; c.ret.forEach((j, jj) => { s += c.cond[a][jj] * un[j]; }); ul[r] = s; });
        const f = new Float64Array(12);
        if (c.k) for (let i = 0; i < 12; i++) { let s = 0; for (let j = 0; j < 12; j++) s += e.kl[i][j] * ul[j]; f[i] = s; }
        const th = [0, 1].map((k) => [un[4 + 6 * k] - ul[4 + 6 * k], un[5 + 6 * k] - ul[5 + 6 * k]]);
        const el = (un[6] - un[0]) - (ul[6] - ul[0]);
        return { ul, f, th, el };
      });
      return { du, ds: x[sd], dr, per };
    }
    // The frame just went unstable (it buckles as a whole). To show the fold
    // rather than stop: the shape it buckles into -- found by solving just
    // short of the critical point, where that shape dominates any small load
    // -- is started off (a few mm), then compression's geometric stiffness is
    // dropped so the solve keeps going; the cage's shape following step by
    // step is what lets the fold grow (and hinges form where it bends).
    function seedFold() {
      unstableAt = { s: sTot, R: rTot };
      let lo = 0, hi = 1;
      for (let it = 0; it < 7; it++) {
        kgScale = (lo + hi) / 2;
        reshape();
        if (solveNow(new Float64Array(nd), null)) lo = kgScale; else hi = kgScale;
      }
      kgScale = lo;
      reshape();
      // (a small, uneven load on every free node: near the critical point the answer is the buckled shape)
      // (Each node's from where it was, measured from the side pushed: a test
      // on the right gets the mirror image of the same test's on the left --
      // from the solver's node order, the fold started differently on each side.)
      const P = new Float64Array(nd);
      const ym = fixed.length ? fixed.reduce((t, n) => t + nodes0[n][1], 0) / fixed.length : 0;
      const cy = contacts.length ? contacts.reduce((t, n) => t + nodes0[n][1], 0) / contacts.length - ym : 0;
      const sg = cy < -1 ? -1 : 1;
      const rnd = (a, b, c, k) => {
        let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791) ^ Math.imul(k + 1, 2654435761)) >>> 0;
        h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0; h = (h ^ (h >>> 16)) >>> 0;
        return h / 4294967296 - 0.5;
      };
      order.forEach((n) => {
        const p = nodes0[n], X = Math.round(p[0] / 5), Y = Math.round(sg * (p[1] - ym) / 5), Z = Math.round(p[2] / 5);
        P[dofOf[n]] = rnd(X, Y, Z, 0); P[dofOf[n] + 1] = sg * rnd(X, Y, Z, 1); P[dofOf[n] + 2] = rnd(X, Y, Z, 2);
      });
      const mode = solveNow(P, 0);
      kgScale = 0;
      folding = true;
      if (!mode) { reshape(); return false; }
      const big = mode.du.reduce((m, u) => Math.max(m, Math.hypot(u[0], u[1], u[2])), 0);
      if (!(big > 0)) { reshape(); return false; }
      const k = 3 / big; // (started off by 3 mm at most)
      mode.du.forEach((u, n) => {
        for (let c = 0; c < 3; c++) { nodes[n][c] += k * u[c]; uTot[n][c] += k * u[c]; }
      });
      reshape();
      axialUpdate();
      return true;
    }
    // A tube's axial force from how much it's really stretched (its length now
    // against its original one, less any plastic stretch) -- step by step
    // updates alone would let a folding tube lengthen for free, and the
    // pull of a folding pillar on its ends is what brings the corner down.
    function axialUpdate() {
      elems.forEach((e) => {
        if (e.removed || e.broken[0] || e.broken[1] || e.rel[0].has(0)) return;
        const N = (E * e.sec.A / e.L0) * (e.L - e.L0 - e.elong);
        e.fTot[6] = N; e.fTot[0] = -N;
      });
    }
    // What isn't in balance at each node (the stamp's push less what the
    // tubes hold), to go on with the next step.
    function linkForce(n) {
      const g = eng.get(n);
      if (!g) return 0;
      const du = [0, 1, 2].map((c) => uTot[n][c] - g.u[c]);
      return kLink * ((sTot - g.s) - (dir[0] * du[0] + dir[1] * du[1] + dir[2] * du[2]));
    }
    // A pending tube reached: the stamp's face (pushed in sTot) where it
    // is now (its gap in, less how far it's moved along the push).
    function engage() {
      gapOf.forEach((gap, n) => {
        if (eng.has(n) || dofOf[n] < 0) return;
        const along = dir[0] * uTot[n][0] + dir[1] * uTot[n][1] + dir[2] * uTot[n][2];
        if (sTot >= gap + along) eng.set(n, { s: sTot, u: Float64Array.from(uTot[n]) });
      });
    }
    function residual() {
      const r = new Float64Array(nd);
      elems.forEach((e) => {
        if (e.removed) return;
        [0, 1].forEach((k) => {
          const n = k ? e.n2 : e.n1;
          if (dofOf[n] < 0 || e.broken[k]) return;
          const fg = localToGlobal(e.axes, e.fTot, 6 * k), mg = localToGlobal(e.axes, e.fTot, 6 * k + 3);
          for (let c = 0; c < 3; c++) { r[dofOf[n] + c] -= fg[c]; r[dofOf[n] + 3 + c] -= mg[c]; }
        });
      });
      contacts.forEach((n) => {
        const g = eng.get(n);
        if (dofOf[n] < 0 || !g) return;
        const L = linkForce(n);
        // (across the push, held where it was reached)
        const u = [0, 1, 2].map((c) => uTot[n][c] - g.u[c]), along = dir[0] * u[0] + dir[1] * u[1] + dir[2] * u[2];
        for (let c = 0; c < 3; c++) r[dofOf[n] + c] += dir[c] * L - kAcross * (u[c] - dir[c] * along);
      });
      return r;
    }
    function stampForce() {
      const held = new Set();
      elems.forEach((e) => { if (e.removed) return; if (!e.broken[0]) held.add(e.n1); if (!e.broken[1]) held.add(e.n2); });
      return contacts.reduce((t, n) => t + (held.has(n) ? linkForce(n) : 0), 0);
    }
    // Applies one step in full -- load vector F, the stamp pushed in by sp
    // (null: free; 0: held) -- event by event, the cage's shape following
    // as it goes. False when it can't go on.
    function advance(F, sp, depth) {
      let remaining = 1;
      while (remaining > 1e-9) {
        if (events > MAX_EVENTS) { stopped = true; why = "events"; return false; }
        // (The fold only shown, the result already known: it's followed this far at most.)
        if (foldSolves > MAX_FOLD_SOLVES) { stopped = true; return false; }
        const step = solveNow(F, sp);
        // (The cage as a whole no longer stable -- it buckles sideways, a hoop with no diagonal folding over: it gives way.)
        if (!step) {
          why = "unstable";
          // (In what an event shed, the stamp held: the fold's started from the
          // step itself, once back out of it -- see foldPending -- not here: it
          // ended the push there, the fold never shown.)
          if (depth > 0) { if (!folding) foldPending = true; return false; }
          if (folding || !seedFold(F, sp)) return false;
          continue; // (on past it, folding)
        }
        const maxDu = step.du.reduce((m, u) => Math.max(m, Math.abs(u[0]), Math.abs(u[1]), Math.abs(u[2])), 0);
        // (A part of it free to move: in the push itself, it's gone; in what a
        // break let go, that piece can't take it -- the rest is dropped.)
        // (Folding, it can snap faster than the stamp pushes: taken a slice at a time then -- 2 cm of movement at most.)
        let slice = remaining;
        if (folding && depth === 0 && maxDu * remaining > 20) slice = Math.max(1e-4, 20 / maxDu);
        else if (maxDu * remaining > 400) { if (depth > 0) return true; why = "mechanism"; return false; }
        // The next event: how much more of the step until it happens.
        let best = remaining;
        const found = [];
        const note = (amount, ev) => {
          if (!(amount >= 0)) return;
          if (amount < best - 1e-12) best = amount;
          found.push([amount, ev]);
        };
        // (The test's force reached: the deflection it's judged by.)
        if (depth === 0 && !toFailure && !reachedTarget && step.dr > 0 && rTot + remaining * step.dr >= force) note(Math.max(0, (force - rTot) / step.dr), { type: "target" });
        elems.forEach((e, ei) => {
          if (e.removed) return;
          const p = step.per[ei];
          const N = (d) => e.fTot[6] + d * p.f[6];
          [0, 1].forEach((k) => {
            if (e.broken[k]) return;
            const cap = e.cap[k], o = 6 * k;
            const M = (d) => Math.hypot(e.fTot[o + 4] + d * p.f[o + 4], e.fTot[o + 5] + d * p.f[o + 5]);
            const hinged = e.rel[k].has(4);
            const node = k ? e.n2 : e.n1;
            if (!hinged && !hingedAt.has(node + ":" + e.bar)) {
              const over = (d) => M(d) / (cap.Mp * Math.cos(Math.PI / 2 * Math.min(1, Math.abs(N(d)) / cap.Np))) - 1;
              if (over(0) >= 0) note(0, { type: "hinge", e, k });
              else if (over(remaining) >= 0) {
                let lo = 0, hi = remaining;
                for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (over(mid) >= 0) hi = mid; else lo = mid; }
                note(hi, { type: "hinge", e, k });
              }
            }
            // (an end weld sheared off: see END_WELD)
            if (cap.Vp) {
              // (its shear force, global; only along the tube it's welded onto, if any)
              const v = (d) => {
                const f1 = e.fTot[o + 1] + d * p.f[o + 1], f2 = e.fTot[o + 2] + d * p.f[o + 2];
                if (!cap.chord) return Math.hypot(f1, f2) - cap.Vp;
                const ax = e.axes, c = cap.chord;
                return Math.abs((ax[1][0] * f1 + ax[2][0] * f2) * c[0] + (ax[1][1] * f1 + ax[2][1] * f2) * c[1] + (ax[1][2] * f1 + ax[2][2] * f2) * c[2]) - cap.Vp;
              };
              if (v(0) >= 0) note(0, { type: "rupture", e, k, why: "shear" });
              else if (v(remaining) >= 0) {
                let lo = 0, hi = remaining;
                for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (v(mid) >= 0) hi = mid; else lo = mid; }
                note(hi, { type: "rupture", e, k, why: "shear" });
              }
            }
            if (hinged) {
              const t0 = e.th[k], dt = p.th[k];
              const r = (d) => Math.hypot(t0[0] + d * dt[0], t0[1] + d * dt[1]) - cap.rot;
              if (r(0) >= 0) note(0, { type: "rupture", e, k, why: "hinge" });
              else if (r(remaining) >= 0) {
                let lo = 0, hi = remaining;
                for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (r(mid) >= 0) hi = mid; else lo = mid; }
                note(hi, { type: "rupture", e, k, why: "hinge" });
              }
            }
          });
          // Tension: yield, then break; compression: buckle.
          const Np = Math.min(e.cap[0].Np, e.cap[1].Np);
          if (!e.rel[0].has(0) && p.f[6] > 0) note(Math.max(0, (Np - e.fTot[6]) / p.f[6]), { type: "yield", e });
          if (e.rel[0].has(0) && p.el > 0) note(Math.max(0, (e.breakStretch * e.member.L - e.elong) / p.el), { type: "rupture", e, k: 0, why: "stretch" });
          if (!e.member.buckled && p.f[6] < 0) note(Math.max(0, (-e.member.Pcap - e.fTot[6]) / p.f[6]), { type: "buckle", e });
        });
        // (Folding, after the frame gave way: whole steps, whatever happened
        // in one dealt with at its end -- the exact moment no longer matters,
        // and a fold forms hinges by the dozen.)
        if (folding && depth === 0) best = slice;
        const d = Math.max(0, Math.min(best, remaining));
        // Apply that much, and move the cage's shape along.
        step.du.forEach((u, n) => {
          for (let k = 0; k < 6; k++) uTot[n][k] += d * u[k];
          nodes[n][0] += d * u[0]; nodes[n][1] += d * u[1]; nodes[n][2] += d * u[2];
        });
        sTot += d * step.ds;
        if (depth === 0) rTot += d * step.dr;
        elems.forEach((e, ei) => {
          const p = step.per[ei];
          if (!p) return;
          for (let i = 0; i < 12; i++) e.fTot[i] += d * p.f[i];
          [0, 1].forEach((k) => { e.th[k][0] += d * p.th[k][0]; e.th[k][1] += d * p.th[k][1]; });
          e.elong += d * p.el;
        });
        reshape();
        axialUpdate();
        remaining -= d;
        if (depth === 0) { rTot = stampForce(); path.push([sTot, rTot]); }
        if (d >= best - 1e-12 && found.length) {
          // Everything that happens there (or within 1% of it).
          const unbalanced = new Float64Array(nd);
          let anyUnbalanced = false;
          // Part of what it carries (f, its local end forces) let go: to the nodes it held.
          const shed = (e, f) => {
            [0, 1].forEach((k) => {
              const n = k ? e.n2 : e.n1;
              if (dofOf[n] < 0) return;
              const fg = localToGlobal(e.axes, f, 6 * k), mg = localToGlobal(e.axes, f, 6 * k + 3);
              for (let c = 0; c < 3; c++) { unbalanced[dofOf[n] + c] += fg[c]; unbalanced[dofOf[n] + 3 + c] += mg[c]; }
              anyUnbalanced = true;
            });
            for (let i = 0; i < 12; i++) e.fTot[i] -= f[i];
          };
          // All of it.
          const release = (e) => shed(e, Float64Array.from(e.fTot));
          let target = false;
          // (Everything within a tenth of the step from it too: one solve for a
          // cluster of hinges rather than one each -- a fold forms dozens.)
          const within = folding && depth === 0 ? d + 1e-9 : best + Math.max(0.01 * best, 0.1 * Math.min(1, remaining + d)) + 1e-12;
          // (in the order they happen -- not the elements' order: a hinge
          // either side of a joint is a different fold, and which one forms
          // can't depend on which way the tube's elements were numbered)
          // (Only hinges and yields go early with the cluster: a break or a
          // buckle only once it's reached -- set off early, a weld nearly at
          // its limit broke on one side of a symmetrical cage and not the
          // other, the rest of the cage folding differently from there.)
          const reached = folding && depth === 0 ? within : best + 1e-9 + 1e-6 * best;
          found.filter(([amount, ev]) => amount <= (ev.type === "rupture" || ev.type === "buckle" ? reached : within)).sort((x, y) => x[0] - y[0]).forEach(([, ev]) => {
            if (ev.type === "target") { target = true; return; }
            const e = ev.e;
            if (e.removed) return;
            events++;
            if (ev.type === "hinge") {
              if (e.rel[ev.k].has(4) || e.broken[ev.k]) return;
              const node = ev.k ? e.n2 : e.n1;
              if (hingedAt.has(node + ":" + e.bar)) return;
              e.rel[ev.k].add(4); e.rel[ev.k].add(5); e.kc = null;
              hingedAt.add(node + ":" + e.bar);
              marks.push({ kind: "hinge", node, bar: e.bar, weld: e.cap[ev.k].weld });
            } else if (ev.type === "yield") {
              if (e.rel[0].has(0)) return;
              e.rel[0].add(0); e.kc = null;
              // (one mark per tube between its junctions, not one per element of it)
              if (!e.member.yieldMarked) { e.member.yieldMarked = true; marks.push({ kind: "yield", node: e.n1, n2: e.n2, bar: e.bar }); }
            } else if (ev.type === "buckle") {
              const m = e.member;
              if (m.buckled) return;
              m.buckled = true;
              // (Its axial force down to the residual -- the rest to the cage --
              // and free to shorten from there; its ends still welded.)
              m.elems.forEach((x) => {
                if (x.removed) return;
                const f = new Float64Array(12);
                f[0] = x.fTot[0] * (1 - BUCKLE_RESIDUAL); f[6] = x.fTot[6] * (1 - BUCKLE_RESIDUAL);
                shed(x, f);
                x.rel[0].add(0); x.kc = null;
              });
              const mid = m.elems[Math.floor(m.elems.length / 2)];
              marks.push({ kind: "buckle", node: mid.n1, n2: mid.n2, bar: e.bar });
            } else if (ev.type === "rupture") {
              if (e.broken[ev.k]) return;
              release(e);
              e.broken[ev.k] = true; e.kc = null;
              if (e.broken[0] && e.broken[1]) e.removed = true;
              const node = ev.k ? e.n2 : e.n1;
              marks.push({ kind: "rupture", node, bar: e.bar, weld: e.cap[ev.k].weld, why: ev.why });
            }
          });
          // A piece a break cut loose from the cage (a tube broken at both its
          // welds): nothing holds it, so it'd swing about at every step and take
          // the steps' movement -- dropped, left where it broke.
          if (found.some(([amount, ev]) => ev.type === "rupture" && amount <= reached)) {
            const loose = looseElems();
            if (loose.length) {
              const looseNode = new Set();
              loose.forEach((x) => { x.removed = true; x.fTot.fill(0); x.kc = null; looseNode.add(x.n1); looseNode.add(x.n2); });
              // (what the break shed onto its own loose nodes goes with it)
              const held = new Set();
              elems.forEach((x) => { if (x.removed) return; if (!x.broken[0]) held.add(x.n1); if (!x.broken[1]) held.add(x.n2); });
              looseNode.forEach((n) => { if (held.has(n) || dofOf[n] < 0) return; for (let c = 0; c < 6; c++) unbalanced[dofOf[n] + c] = 0; });
            }
          }
          if (anyUnbalanced) {
            if (depth > 30) { stopped = true; why = "depth"; return false; }
            // (The stamp held where it is while that redistributes.)
            if (!advance(unbalanced, 0, depth + 1)) return false;
          }
          if (target) { reachedTarget = true; atTarget = { s: sTot, u: uTot.map((u) => Float64Array.from(u)), marks: marks.length }; return true; }
        }
      }
      return true;
    }
    // Pushes the stamp in step by step (the force it takes read off each
    // step): to the test's force -- that's the result -- or, if the cage
    // can't take it, on to MAX_PUSH, to show how it folds.
    const MAX_PUSH = 200;
    const path = [[0, 0]];
    // The cage at each step, for the animation: how far the stamp is in,
    // with what force, where every node is, how loaded each tube end is,
    // which are broken, and how many events so far.
    const utilOf = (e, k) => {
      if (e.removed || e.broken[k]) return 2;
      const o = 6 * k, cap = e.cap[k];
      return Math.min(1, Math.hypot(e.fTot[o + 4], e.fTot[o + 5]) / cap.Mp + Math.abs(e.fTot[6]) / cap.Np);
    };
    const frames = [];
    function snap() {
      const u = new Float32Array(nodes.length * 3);
      uTot.forEach((v, n) => { u[3 * n] = v[0]; u[3 * n + 1] = v[1]; u[3 * n + 2] = v[2]; });
      const util = new Float32Array(elems.length * 2), broken = new Uint8Array(elems.length * 2);
      elems.forEach((e, i) => { [0, 1].forEach((k) => { util[2 * i + k] = utilOf(e, k); broken[2 * i + k] = e.removed || e.broken[k] ? 1 : 0; }); });
      frames.push({ s: sTot, R: rTot, u, util, broken, marks: marks.length });
    }
    let atTarget = null;
    const zero = new Float64Array(nd);
    reshape();
    elems.forEach((e) => { e.L0 = e.L; });
    const first = solveNow(zero, 1);
    const sEl = first && first.dr > 0 ? force / first.dr : 10; // (mm, if it stayed elastic)
    let ds = Math.min(5, Math.max(0.05, sEl / 15));
    let peak = 0, sPeak = 0;
    snap();
    for (let i = 0; i < 600 && sTot < MAX_PUSH; i++) {
      foldPending = false;
      let ok = advance(residual(), ds, 0);
      // (unstable in what an event shed: the fold started here, and on -- as when the step itself is)
      if (!ok && foldPending && !folding && !stopped) { foldPending = false; ok = seedFold(); }
      engage();
      snap();
      if (!ok) break;
      if (rTot > peak) { peak = rTot; sPeak = sTot; }
      if (reachedTarget) break;
      // (It's not getting there: past its peak and down to half of it.)
      // (folding after the frame gave way: on to MAX_PUSH, to show the fold)
      if (!folding && sTot > 2 * sPeak + 20 && rTot < 0.5 * peak) break;
      // (Folding, and the stamp now pushing on nothing -- what it pushes on cut
      // loose: the fold's shown as far as that.)
      if (folding && sTot > sPeak + 20 && rTot < 0.02 * peak) break;
      // (Pushed to failure: once it has given way -- past its peak, the force
      // down to 80% of it -- that's the failure, for every cage alike: not on
      // through the fold, which one cage can be followed through and
      // another not.)
      if (toFailure && peak > 0 && sTot > sPeak + 0.5 && rTot < 0.8 * peak) break;
      ds = Math.min(5, Math.max(ds, sTot * 0.04));
    }
    const collapsed = !reachedTarget;
    // For the results and drawing: at the test's force when reached, else as
    // far as it was pushed. The model's own shape back as it was.
    const shown = atTarget ? atTarget.u : uTot;
    nodes.forEach((p, n) => { p[0] = orig[n][0]; p[1] = orig[n][1]; p[2] = orig[n][2]; });
    reshape();
    elems.forEach((e) => {
      e.straight = true;
      e.util = [0, 1].map((k) => {
        if (e.removed || e.broken[k]) return 2;
        const o = 6 * k, cap = e.cap[k];
        // (an intact end at most red, "bends for good" -- past it with hardening; purple is for broken)
        const r = Math.hypot(e.fTot[o + 4], e.fTot[o + 5]) / cap.Mp + Math.abs(e.fTot[6]) / cap.Np;
        return Math.min(1, r);
      });
    });
    return {
      u: shown, stampMove: atTarget ? atTarget.s : sTot, deflection: atTarget ? atTarget.s : sPeak,
      reached: collapsed ? Math.min(1, peak / force) : 1, peak, sPeak, toFailure: !!toFailure, collapsed, unstableAt, stopped, marks: atTarget ? marks.slice(0, atTarget.marks) : marks, events, why, path, frames,
    };

  }

  // ---- 6. The load cases ----
  // spec: { kind, side: "left" | "right", foot, from }
  //  - main_vertical / front_vertical: a rigid plate as wide as the hoop on
  //    its top, pushed straight down (the FIA's main rollbar test; on the
  //    front hoop, the same test where the FIA has none).
  //  - main_corner / front_corner: a 450 x 250 mm plate on the hoop's top
  //    corner, tilted 5 deg along the car and 25 deg outward (the FIA's
  //    front rollbar test; on the main hoop, the same test tilted rearward).
  //    _down: the same plate flat, pushed straight down on the corner;
  //    _side: upright, pushed in from the side on the corner; _front / _rear:
  //    upright, its long side across, pushed along the car on the corner.
  //  - main_side / front_side: horizontally on the hoop's upright, 550 mm
  //    above its foot (the FIA's main rollbar side test).
  //  - main_center / front_center: a 250 x 250 mm plate pushed straight
  //    down on the middle of the hoop's top (_front / _rear: upright, along the car).
  //  - a_pillar: the middle of the A-pillar (the front hoop's windshield
  //    lateral, from its top corner down to where the leg goes upright)
  //    struck from the front.
  //  - dash: where the dash bar meets the front hoop's leg, struck from the
  //    side, the front or 45 deg between (spec.from).
  //  - tree: the same, upright, on up to the roof's side rail: the door bars first, then each tube further in as it reaches it.
  //  - side_impact: a vertical bar pushed in on the door bars where they
  //    cross, from the sill bar to the top door bar.
  //  - foot: one mounting foot pushed in (that foot no longer fixed): from
  //    the front/rear, the side or 45 deg between them, or up from the bottom (spec.from).
  //  - strut: one side's strut tower, where a 253-25 or the transverse dash
  //    bars reach it (no longer fixed), pushed from the front, the side
  //    (inward), the top (down) or the bottom (up) (spec.from).
  // Left is low y in this model; "inward" is toward the car's center.
  // opts: { weightKg, mainHoop(file), frontHoop(file), doorBar(file), dashBar(file),
  // pillarGusset: { left, right } }. A side whose A-pillar tube is gusseted
  // to the car's own A-pillar counts that stretch as tube + car pillar: a
  // car's A-pillar is a closed sheet-steel box about as stiff and strong as
  // the tube itself or more, so PILLAR_BOOST times the tube's, in every load.
  const PILLAR_BOOST = 2.5;
  const TESTS = {
    main_vertical: { factor: 7.5, limit: 50, fia: true },
    main_corner: { factor: 3.5, limit: 100, fia: false },
    main_corner_down: { factor: 3.5, limit: 100, fia: false },
    main_corner_side: { factor: 3.5, limit: 100, fia: false },
    main_corner_front: { factor: 3.5, limit: 100, fia: false },
    main_corner_rear: { factor: 3.5, limit: 100, fia: false },
    main_center_front: { factor: 3.5, limit: 100, fia: false },
    main_center_rear: { factor: 3.5, limit: 100, fia: false },
    main_side: { factor: 3.5, limit: 50, fia: true },
    front_vertical: { factor: 7.5, limit: 50, fia: false },
    front_corner: { factor: 3.5, limit: 100, fia: true },
    front_corner_down: { factor: 3.5, limit: 100, fia: false },
    front_corner_side: { factor: 3.5, limit: 100, fia: false },
    front_corner_front: { factor: 3.5, limit: 100, fia: false },
    front_corner_rear: { factor: 3.5, limit: 100, fia: false },
    front_center_front: { factor: 3.5, limit: 100, fia: false },
    front_center_rear: { factor: 3.5, limit: 100, fia: false },
    front_side: { factor: 3.5, limit: 50, fia: false },
    main_center: { factor: 3.5, limit: 100, fia: false },
    front_center: { factor: 3.5, limit: 100, fia: false },
    a_pillar: { factor: 3.5, limit: 50, fia: false },
    dash: { factor: 3.5, limit: 50, fia: false },
    side_impact: { factor: 3.5, limit: 50, fia: false },
    lateral_side: { factor: 3.5, limit: 50, fia: false },
    tree: { factor: 3.5, limit: 50, fia: false },
    foot: { factor: 3.5, limit: 50, fia: false },
    strut: { factor: 3.5, limit: 50, fia: false },
    // (the user's own: its force from spec.factor or spec.daN -- see runTest)
    custom: { factor: 3.5, limit: 50, fia: false },
    roof: { factor: 3.5, limit: 50, fia: false },
    // Modeled on the FIA's dynamic crash tests for the next World Rally cars
    // (WRC27: DEKRA, 2020-2025 -- a 10" pole at 45 km/h for the side
    // impacts, the car on a trolley into an impactor for the roof ones): the
    // same places and directions, as a static push at a reference load --
    // not the crash itself (wrc: true).
    wrc_side_cog: { factor: 3.5, limit: 50, fia: false, wrc: true },
    wrc_side_main: { factor: 3.5, limit: 50, fia: false, wrc: true },
    wrc_roof_main: { factor: 3.5, limit: 100, fia: false, wrc: true },
    wrc_roof_front: { factor: 3.5, limit: 100, fia: false, wrc: true },
    wrc_frontal: { factor: 3.5, limit: 50, fia: false, wrc: true },
    wrc_rear: { factor: 3.5, limit: 50, fia: false, wrc: true },
  };
  const FEET = ["front_left", "front_right", "main_hoop_left", "main_hoop_right", "backstay_left", "backstay_right"];
  const deg = Math.PI / 180;
  const R = 25; // (about a tube's radius: where a plate's face sits off the axes)

  function runTest(frame, spec, opts) {
    const test0 = TESTS[spec.kind];
    if (!test0) return { error: "Unknown load." };
    // (A custom test: a deflection limit of its own, mm, if it sets one.)
    const test = spec.kind === "custom" && spec.limit > 0 ? Object.assign({}, test0, { limit: spec.limit }) : test0;
    const w = (opts.weightKg || 1200) + 150;
    // (A custom test: a multiple of w of its own, or a fixed force in daN.)
    const custom = spec.kind === "custom";
    const factor = custom && spec.factor > 0 ? spec.factor : test.factor;
    const base = custom && spec.daN > 0 ? spec.daN * 10 : factor * w * 10; // daN -> N
    // (spec.force: a share of the test's own load, picked in Part 9)
    const force = base * (spec.force > 0 ? spec.force : 1);
    const { nodes, elems, bars } = frame;
    const liveNodes = () => { const s = new Set(); elems.forEach((e) => { s.add(e.n1); s.add(e.n2); }); return [...s]; };
    let live = liveNodes();
    const left = (spec.side || "left") === "left";
    const s = left ? 1 : -1; // inward, along y
    const yMid = live.reduce((t, n) => t + nodes[n][1], 0) / (live.length || 1);
    const onSide = (n) => (left ? nodes[n][1] < yMid : nodes[n][1] > yMid);
    const outward = (n) => -s * (nodes[n][1] - yMid);
    const barNodes = (pred) => {
      const used = new Set(live), out = new Set();
      bars.forEach((b) => { if (pred(b.file)) (b.nodes || []).forEach((n) => used.has(n) && out.add(n)); });
      return [...out];
    };
    const hoop = barNodes(opts.mainHoop);
    if (!hoop.length) return { error: "No main hoop on the cage as drawn." };
    const hoopFront = Math.min(...hoop.map((n) => nodes[n][0]));
    // (A leaning hoop's front at a height -- its foremost point may be at its foot only.)
    const hoopFrontAt = (z) => { const near = hoop.filter((n) => Math.abs(nodes[n][2] - z) <= 150); return near.length ? Math.min(...near.map((n) => nodes[n][0])) : hoopFront; };
    const zTopAll = Math.max(...live.map((n) => nodes[n][2]));
    const hasFrontHoop = live.some((n) => nodes[n][2] >= zTopAll - 400 && nodes[n][0] < hoopFront - 300);
    const frontHoopNodes = opts.frontHoop ? barNodes(opts.frontHoop) : [];
    // The front hoop's top corner on this side: where the pillar (rising toward
    // the rear) meets the roof (flat) and the front transverse member (maybe
    // arched) -- the highest z - 0.3 x + (outward).
    const frontCorner = (sideLeft) => {
      const out = (n) => (sideLeft ? yMid - nodes[n][1] : nodes[n][1] - yMid);
      const score = (n) => nodes[n][2] - 0.3 * nodes[n][0] + out(n);
      // (on the front hoop's own tubes when there are any -- not a reinforcement's stub past the corner)
      const pool = frontHoopNodes.length ? frontHoopNodes : live;
      let roof = pool.filter((n) => nodes[n][2] >= zTopAll - 400 && out(n) > 0 && nodes[n][0] < hoopFrontAt(nodes[n][2]) - 150);
      // (Where a member across the car -- the transverse member -- meets it,
      // when one does: a pillar laid back far enough would otherwise score
      // higher at its foot than at the roof.)
      const across = new Set();
      bars.forEach((b) => {
        if (opts.frontHoop && opts.frontHoop(b.file)) return;
        if (opts.mainHoop && opts.mainHoop(b.file)) return;
        const ns = (b.nodes || []).filter((n) => nodes[n]);
        if (ns.some((n) => nodes[n][1] < yMid - 100) && ns.some((n) => nodes[n][1] > yMid + 100)) ns.forEach((n) => across.add(n));
      });
      const zRoof = Math.max(...roof.map((n) => nodes[n][2]));
      const met = roof.filter((n) => across.has(n) && nodes[n][2] >= zRoof - 150);
      if (met.length) roof = met;
      roof.sort((a, b) => score(b) - score(a));
      return roof[0];
    };
    // (pending: [node, how far in] -- tubes the stamp reaches as it goes)
    let contacts = [], pending = [], dir, stamp, fixed = frame.fixed, rotFixed = [], bonded = false, slides = false;

    // A plate (axes a, b; half sizes) pushed along dir onto the highest
    // points under it, centered on point c.
    // (The same, set on point c itself: what's under the plate that far out along
    // dir or further -- the corner, not a rail rising a few mm behind it.)
    // (Only what's within 8 cm of c along the push: pushed along the car on the
    // main hoop, not the front hoop in line ahead of it.)
    const plateAt = (c, a, b, halfA, halfB) => {
      const under = live.filter((n) => { const v = sub(nodes[n], c); return Math.abs(dot(v, a)) <= halfA && Math.abs(dot(v, b)) <= halfB && Math.abs(dot(v, dir)) <= 80; });
      const h = dot(c, dir);
      contacts = under.filter((n) => dot(nodes[n], dir) <= h + 30);
      stamp = { center: sub(c, mul(dir, R + 20)), a, b, halfA, halfB };
    };
    const plateOn = (c, a, b, halfA, halfB) => {
      const under = live.filter((n) => { const v = sub(nodes[n], c); return Math.abs(dot(v, a)) <= halfA && Math.abs(dot(v, b)) <= halfB; });
      if (!under.length) return;
      const h = Math.min(...under.map((n) => dot(nodes[n], dir)));
      contacts = under.filter((n) => dot(nodes[n], dir) <= h + 30);
      const face = add(c, mul(dir, h - dot(c, dir)));
      stamp = { center: sub(face, mul(dir, R + 20)), a, b, halfA, halfB };
    };
    // Plate across a hoop's top, as wide as it (y0..y1), 250 mm deep (2 half), centered at x = xc.
    const topPlate = (xc, y0, y1, half = 125) => {
      const zTop = Math.max(...live.filter((n) => Math.abs(nodes[n][0] - xc) <= 150 && nodes[n][1] >= y0 - 50 && nodes[n][1] <= y1 + 50).map((n) => nodes[n][2]));
      // (Nodes right at the plate's front and back edges on every tube up
      // there, so it bears on the same places on both sides -- not wherever
      // each tube happened to be cut into elements.)
      const topSet = new Set(live.filter((n) => nodes[n][2] >= zTop - 30));
      [xc - half, xc + half].forEach((x) => splitAt(frame, (e) => topSet.has(e.n1) && topSet.has(e.n2), 0, x, topSet));
      live = liveNodes();
      contacts = live.filter((n) => Math.abs(nodes[n][0] - xc) <= half + 1 && nodes[n][1] >= y0 - 50 && nodes[n][1] <= y1 + 50 && nodes[n][2] >= zTop - 30);
      dir = [0, 0, -1];
      stamp = { center: [xc, (y0 + y1) / 2, zTop + R + 20], a: [0, 1, 0], b: [1, 0, 0], halfA: (y1 - y0) / 2 + 50, halfB: half };
    };
    // Horizontal push on an upright (group's nodes on this side), 550 mm above its foot.
    const uprightPush = (group) => {
      const side = group.filter(onSide);
      if (!side.length) return;
      const zFoot = Math.min(...side.map((n) => nodes[n][2]));
      const z0 = zFoot + 550;
      const inGroup = new Set(side);
      [z0 - 225, z0, z0 + 225].forEach((z) => splitAt(frame, (e) => inGroup.has(e.n1) && inGroup.has(e.n2), 2, z, inGroup));
      live = liveNodes();
      const band = [...inGroup].filter((n) => Math.abs(nodes[n][2] - z0) <= 226);
      if (!band.length) return;
      const out = Math.max(...band.map(outward));
      contacts = band.filter((n) => outward(n) >= out - 30);
      dir = [0, s, 0];
      const xs = contacts.map((n) => nodes[n][0]);
      stamp = { center: [(Math.min(...xs) + Math.max(...xs)) / 2, yMid - s * (out + R + 20), z0], a: [0, 0, 1], b: [1, 0, 0], halfA: 225, halfB: 125 };
    };
    const s5 = Math.sin(5 * deg), c5 = Math.cos(5 * deg), s25 = Math.sin(25 * deg), c25 = Math.cos(25 * deg);
    // The A-pillar on a side: the windshield lateral, walked down from the
    // front hoop's top corner along its tube until the leg goes upright
    // (or the walk ends). Its elements, top first.
    const aPillarElems = (sideLeft) => {
      const c0 = frontCorner(sideLeft);
      if (c0 == null) return [];
      // (how far it goes down: a run of short level steps along a halo's bend
      // -- a junction's nodes may be level -- isn't a pillar, however long)
      const runDrop = (run) => {
        if (!run.length) return 0;
        const zs = run.flatMap((e) => [nodes[e.n1][2], nodes[e.n2][2]]);
        return Math.max(...zs) - Math.min(...zs);
      };
      let run = aPillarFrom(c0);
      // (A halo's top corner is its bend, ahead of the pillar: the pillar walked
      // from where it's welded onto the halo's side instead -- the nearest
      // node at the roof's height, on this side, with a pillar down from it.)
      if (runDrop(run) < 150) {
        const out = (n) => (sideLeft ? yMid - nodes[n][1] : nodes[n][1] - yMid);
        const pool = (frontHoopNodes.length ? frontHoopNodes : live).filter((n) => n !== c0 && out(n) > 0 && nodes[n][2] >= nodes[c0][2] - 150)
          .sort((a, b) => dist(nodes[a], nodes[c0]) - dist(nodes[b], nodes[c0]));
        for (const n of pool) { const r = aPillarFrom(n); if (runDrop(r) >= 150) { run = r; break; } }
      }
      return run;
    };
    function aPillarFrom(c) {
      const at = new Map();
      elems.forEach((e) => [e.n1, e.n2].forEach((n) => { if (!at.has(n)) at.set(n, []); at.get(n).push(e); }));
      const run = [];
      const seen = new Set([c]);
      let cur = c, prevDir = null, prevBar = null;
      for (let guard = 0; guard < 200; guard++) {
        let best = null;
        (at.get(cur) || []).forEach((e) => {
          const o = e.n1 === cur ? e.n2 : e.n1;
          if (seen.has(o)) return;
          const v = sub(nodes[o], nodes[cur]), L = len(v);
          // (down only -- but a short step (under 6 cm), a junction's nodes set a little apart, may be level)
          if (L < 1 || (v[2] > -0.05 * L && L >= 60)) return;
          if (nodes[o][0] >= hoopFrontAt(nodes[o][2]) - 150) return; // (not toward the main hoop)
          const d = mul(v, 1 / L);
          // (The first step goes down and forward -- the pillar, not the roof rail.)
          const turn = prevDir ? 1 - dot(d, prevDir) : d[2] + 0.5 * d[0];
          const score = turn + (prevBar != null && e.bar !== prevBar ? 0.05 : 0) + (opts.frontHoop && !opts.frontHoop(bars[e.bar].file) ? 0.5 : 0);
          if (prevDir && dot(d, prevDir) < Math.cos(45 * deg)) return;
          if (!best || score < best.score) best = { e, o, d, score };
        });
        if (!best) break;
        // (Upright now: the windshield lateral ends here.)
        const step = dist(nodes[best.o], nodes[cur]);
        if (step >= 40 && Math.hypot(best.d[0], best.d[1]) < 0.25 * Math.abs(best.d[2])) break;
        run.push(best.e);
        seen.add(best.o);
        // (A short step (under 6 cm) -- a junction's node set a little off the tube's line -- doesn't set the way on, nor (under 4 cm) end the run.)
        if (step >= 60) prevDir = best.d;
        prevBar = best.e.bar; cur = best.o;
      }
      return run;
    }
    // The middle of a run of elements (by length): a node there, split in if needed.
    // (frac: how far down the run, from its top -- its middle by default)
    const midNode = (run, frac) => {
      const total = run.reduce((t, e) => t + dist(nodes[e.n1], nodes[e.n2]), 0);
      const at = total * (frac == null ? 0.5 : frac);
      let acc = 0;
      for (const e of run) {
        const L = dist(nodes[e.n1], nodes[e.n2]);
        if (acc + L >= at) {
          const a = nodes[e.n1], b = nodes[e.n2];
          const top = a[2] > b[2] ? a : b, bottom = a[2] > b[2] ? b : a;
          const p = add(top, mul(sub(bottom, top), (at - acc) / L));
          const group = new Set([e.n1, e.n2]);
          splitAt(frame, (x) => x === e, 2, p[2], group);
          live = liveNodes();
          return [...group].sort((x, y) => dist(nodes[x], p) - dist(nodes[y], p))[0];
        }
        acc += L;
      }
      return null;
    };
    // A plate on the middle of a hoop's top (its top nodes, across y0..y1).
    const centerPlate = (top, y0, y1) => {
      const ym = (y0 + y1) / 2;
      const topSet = new Set(top);
      splitAt(frame, (e) => topSet.has(e.n1) && topSet.has(e.n2), 1, ym, topSet);
      live = liveNodes();
      const t = [...topSet];
      const zTop = Math.max(...t.map((n) => nodes[n][2]));
      t.sort((a, b) => Math.abs(nodes[a][1] - ym) - Math.abs(nodes[b][1] - ym));
      // (_front / _rear: along the car on the top's middle, the 250 x 250 mm plate upright)
      const along = /_front$/.test(spec.kind) ? 1 : /_rear$/.test(spec.kind) ? -1 : 0;
      if (along) {
        dir = [along, 0, 0];
        plateAt(nodes[t[0]], [0, 1, 0], [0, 0, 1], 125, 125);
        return;
      }
      dir = [0, 0, -1];
      plateOn([nodes[t[0]][0], ym, zTop], [0, 1, 0], [1, 0, 0], 125, 125);
    };

    if (/^main_center(_front|_rear)?$/.test(spec.kind)) {
      const zTop = Math.max(...hoop.map((n) => nodes[n][2]));
      const ys = hoop.map((n) => nodes[n][1]);
      centerPlate(hoop.filter((n) => nodes[n][2] >= zTop - 30), Math.min(...ys), Math.max(...ys));
    } else if (/^front_center(_front|_rear)?$/.test(spec.kind)) {
      if (!hasFrontHoop) return { error: "This cage has no front hoop." };
      const cl = frontCorner(true), cr = frontCorner(false);
      if (cl == null || cr == null) return { error: "No front hoop top on the cage as drawn." };
      const xc = (nodes[cl][0] + nodes[cr][0]) / 2;
      const y0 = Math.min(nodes[cl][1], nodes[cr][1]), y1 = Math.max(nodes[cl][1], nodes[cr][1]);
      const band = live.filter((n) => Math.abs(nodes[n][0] - xc) <= 150 && nodes[n][1] >= y0 - 50 && nodes[n][1] <= y1 + 50);
      const zTop = Math.max(...band.map((n) => nodes[n][2]));
      centerPlate(band.filter((n) => nodes[n][2] >= zTop - 30), y0, y1);
    } else if (spec.kind === "a_pillar") {
      if (!hasFrontHoop) return { error: "This cage has no front hoop, so no A-pillar tube." };
      const run = aPillarElems(left);
      if (run.reduce((t, e) => t + dist(nodes[e.n1], nodes[e.n2]), 0) < 150) return { error: "No slanted A-pillar tube on this side of the cage as drawn." };
      const top = nodes[run[0].n1][2] > nodes[run[0].n2][2] ? run[0].n1 : run[0].n2;
      const last = run[run.length - 1], bottom = nodes[last.n1][2] < nodes[last.n2][2] ? last.n1 : last.n2;
      const axis = norm(sub(nodes[top], nodes[bottom]));
      // (spec.at: its top or its bottom -- the plate's 150 mm, its edge a few cm from
      // the tube's end -- else its middle)
      const len = run.reduce((t, e) => t + dist(nodes[e.n1], nodes[e.n2]), 0);
      const near = Math.min(0.25, 110 / len);
      const c = midNode(run, spec.at === "top" ? near : spec.at === "bottom" ? 1 - near : 0.5);
      // From the front, square to the tube: the rearward push less its part along the tube.
      dir = norm(sub([1, 0, 0], mul(axis, axis[0])));
      contacts = [c];
      stamp = { center: sub(nodes[c], mul(dir, R + 20)), a: axis, b: norm(cross(dir, axis)), halfA: 75, halfB: 75 };
    } else if (spec.kind === "lateral_side" && spec.at !== "middle") {
      // The upper lateral -- the roof's side rail, from the front hoop's top
      // corner back to the main hoop's -- pushed in from the side at its
      // middle by a 250 mm plate along it: something striking the car's side
      // high, above the door.
      if (!hasFrontHoop) return { error: "This cage has no front hoop, so no roof rail." };
      const fc = frontCorner(left);
      const mainTop = hoop.filter(onSide).sort((a, b) => (nodes[b][2] + 0.5 * outward(b)) - (nodes[a][2] + 0.5 * outward(a)))[0];
      if (fc == null || mainTop == null) return { error: "No roof rail on this side of the cage as drawn." };
      const A = nodes[fc], Bm = nodes[mainTop], P = mul(add(A, Bm), 0.5);
      const along = norm(sub(Bm, A));
      // (the rail's node nearest its middle: on this side, between the 2 corners, at the roof's height)
      const len = dist(A, Bm);
      const onRail = live.filter((n) => onSide(n) && Math.abs(dot(sub(nodes[n], A), along) - len / 2) < len / 2 - 50 && Math.abs(nodes[n][2] - P[2]) < 150);
      if (!onRail.length) return { error: "No roof rail on this side of the cage as drawn." };
      const c = onRail.sort((x, y) => dist(nodes[x], P) - dist(nodes[y], P))[0];
      dir = [0, s, 0];
      let a = sub(along, mul(dir, dot(along, dir)));
      a = Math.hypot(...a) > 0.2 ? norm(a) : [1, 0, 0];
      contacts = [c];
      stamp = { center: sub(nodes[c], mul(dir, R + 20)), a, b: norm(cross(dir, a)), halfA: 125, halfB: 125 };
    } else if (spec.kind === "lateral_side") {
      // (at: "middle") The A-pillar, pushed in from the side halfway down it,
      // by a 250 mm plate along it.
      if (!hasFrontHoop) return { error: "This cage has no front hoop, so no A-pillar tube." };
      const run = aPillarElems(left);
      if (run.reduce((t, e) => t + dist(nodes[e.n1], nodes[e.n2]), 0) < 150) return { error: "No slanted A-pillar tube on this side of the cage as drawn." };
      const top = nodes[run[0].n1][2] > nodes[run[0].n2][2] ? run[0].n1 : run[0].n2;
      const last = run[run.length - 1], bottom = nodes[last.n1][2] < nodes[last.n2][2] ? last.n1 : last.n2;
      const c = midNode(run, 0.5);
      dir = [0, s, 0];
      const ax = norm(sub(nodes[top], nodes[bottom]));
      let a = sub(ax, mul(dir, dot(ax, dir)));
      a = Math.hypot(...a) > 0.2 ? norm(a) : [0, 0, 1];
      contacts = [c];
      stamp = { center: sub(nodes[c], mul(dir, R + 20)), a, b: norm(cross(dir, a)), halfA: 125, halfB: 125 };
    } else if (spec.kind === "dash") {
      const dash = opts.dashBar ? barNodes(opts.dashBar).filter(onSide) : [];
      if (!dash.length) return { error: "No dash bar on the cage as drawn." };
      // (its end on this side: where it meets the front hoop's leg -- the
      // dash bar's own (the car's or a 253-29), else the transverse bars'.
      // Not their far end at the strut tower, further out.)
      const leg = new Set(frontHoopNodes);
      const dashOwn = opts.dashOwn ? barNodes(opts.dashOwn).filter(onSide) : [];
      const atLeg = (list) => list.filter((n) => leg.has(n));
      const pool = [atLeg(dashOwn), atLeg(dash), dash].find((l) => l.length);
      const c = pool.sort((a, b) => outward(b) - outward(a))[0];
      const inward = [0, s, 0], along = [1, 0, 0];
      dir = spec.from === "front" ? along : spec.from === "45" ? norm(add(along, inward)) : inward;
      contacts = [c];
      const a = [0, 0, 1], b = norm(cross(dir, a));
      stamp = { center: sub(nodes[c], mul(dir, R + 20)), a, b, halfA: 75, halfB: 75 };    } else if (spec.kind === "main_vertical") {
      const zTop = Math.max(...hoop.map((n) => nodes[n][2]));
      const top = hoop.filter((n) => nodes[n][2] >= zTop - 30);
      const xs = top.map((n) => nodes[n][0]), ys = hoop.map((n) => nodes[n][1]);
      topPlate((Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys), Math.max(...ys));
      // (The FIA's plate bears on the main hoop itself -- it "may follow the
      // transverse profile of the main rollbar" -- not on the tubes beside it:
      // a point on a roof rail a hand's width away, held rigidly to the plate,
      // only makes the load lopsided.)
      const onHoop = new Set(barNodes(opts.mainHoop));
      const hoopContacts = contacts.filter((n) => onHoop.has(n));
      if (hoopContacts.length) contacts = hoopContacts;
    } else if (spec.kind === "roof") {
      // The roof: straight down across both roof rails -- between the front
      // hoop's top corners and the main hoop's -- by a 200 mm plate as wide as
      // the cage there, a fifth of the way back from the front corners (at:
      // "front"), halfway ("middle") or four fifths of the way ("rear").
      if (!hasFrontHoop) return { error: "This cage has no front hoop, so no roof rails." };
      const fl = frontCorner(true), fr = frontCorner(false);
      const mainTop = (sideLeft) => hoop.filter((n) => (sideLeft ? nodes[n][1] < yMid : nodes[n][1] > yMid))
        .sort((a, b) => (nodes[b][2] + 0.5 * Math.abs(nodes[b][1] - yMid)) - (nodes[a][2] + 0.5 * Math.abs(nodes[a][1] - yMid)))[0];
      const ml = mainTop(true), mr = mainTop(false);
      if (fl == null || fr == null || ml == null || mr == null) return { error: "No roof rails on the cage as drawn." };
      const f = spec.at === "front" ? 0.2 : spec.at === "rear" ? 0.8 : 0.5;
      const xF = (nodes[fl][0] + nodes[fr][0]) / 2, xM = (nodes[ml][0] + nodes[mr][0]) / 2;
      const xc = xF + f * (xM - xF);
      // (the rails' width there: between where each side's corners are, at that share of the way)
      const yAt = (a, b) => nodes[a][1] + f * (nodes[b][1] - nodes[a][1]);
      const yl = yAt(fl, ml), yr = yAt(fr, mr);
      topPlate(xc, Math.min(yl, yr) - 30, Math.max(yl, yr) + 30, 100);
    } else if (spec.kind === "front_vertical") {
      if (!hasFrontHoop) return { error: "This cage has no front hoop." };
      const cl = frontCorner(true), cr = frontCorner(false);
      if (cl == null || cr == null) return { error: "No front hoop top on the cage as drawn." };
      topPlate((nodes[cl][0] + nodes[cr][0]) / 2, Math.min(nodes[cl][1], nodes[cr][1]), Math.max(nodes[cl][1], nodes[cr][1]));
    } else if (/^(front|main)_corner(_down|_side|_front|_rear)?$/.test(spec.kind)) {
      const front = /^front/.test(spec.kind);
      let c;
      if (front) {
        if (!hasFrontHoop) return { error: "This cage has no front hoop." };
        c = frontCorner(left);
        if (c == null) return { error: "No front hoop top on the cage as drawn." };
      } else {
        const side = hoop.filter(onSide);
        side.sort((a, b) => (nodes[b][2] + 0.5 * outward(b)) - (nodes[a][2] + 0.5 * outward(a)));
        if (!side.length) return { error: "No main hoop top on the cage as drawn." };
        c = side[0];
      }
      if (/_down$/.test(spec.kind)) {
        // Straight down on the corner: the same 450 x 250 mm plate, flat, its long side along the car.
        dir = [0, 0, -1];
        plateAt(nodes[c], [1, 0, 0], [0, 1, 0], 225, 125);
      } else if (/_side$/.test(spec.kind)) {
        // In from the side on the corner: the plate upright, its long side along the car.
        dir = [0, s, 0];
        plateAt(nodes[c], [1, 0, 0], [0, 0, 1], 225, 125);
      } else if (/_(front|rear)$/.test(spec.kind)) {
        // Along the car on the corner (from the front: toward the rear, +x): the plate upright, its long side across.
        dir = [/_front$/.test(spec.kind) ? 1 : -1, 0, 0];
        plateAt(nodes[c], [0, 1, 0], [0, 0, 1], 225, 125);
      } else if (front) {
        // (The plate's long axis toward the front and down 5 deg, its short one outward and down 25 deg.)
        dir = norm([s5 * c25, s * c5 * s25, -c5 * c25]);
        plateOn(nodes[c], norm([-c5, 0, -s5]), norm([0, -s * c25, -s25]), 225, 125);
      } else {
        // (Mirrored along the car: the long axis toward the rear and down 5 deg.)
        dir = norm([-s5 * c25, s * c5 * s25, -c5 * c25]);
        plateOn(nodes[c], norm([c5, 0, -s5]), norm([0, -s * c25, -s25]), 225, 125);
      }
    } else if (spec.kind === "main_side") {
      uprightPush(hoop);
    } else if (spec.kind === "front_side") {
      if (!hasFrontHoop) return { error: "This cage has no front hoop." };
      let pillar = opts.frontHoop ? barNodes(opts.frontHoop) : [];
      if (!pillar.length) pillar = live;
      // (The pillar only: well ahead of the main hoop.)
      uprightPush(pillar.filter((n) => nodes[n][0] < hoopFront - 300));
    } else if (spec.kind === "side_impact" || spec.kind === "tree" || spec.kind === "wrc_side_cog") {
      // (wrc_side_cog: the tree as a 10" (254 mm) pole -- the FIA's side impact at the centre of gravity)
      const tree = spec.kind !== "side_impact";
      const side = left ? "left" : "right";
      const fFront = frame.footNodes["front_" + side] || [], fMain = frame.footNodes["main_hoop_" + side] || [];
      if (!fFront.length || !fMain.length) return { error: "No door opening on this side: the cage has no front foot here." };
      const xFront = mean(fFront.map((n) => nodes[n]))[0], xMain = mean(fMain.map((n) => nodes[n]))[0];
      const doorNodes = barNodes(opts.doorBar).filter((n) => onSide(n) && nodes[n][0] > xFront + 50 && nodes[n][0] < xMain - 50);
      if (!doorNodes.length) return { error: "No door bars on this side of the cage as drawn." };
      // Where the door bars cross (a node 2 of them share), else halfway.
      const owners = new Map();
      bars.forEach((b, bi) => { if (opts.doorBar(b.file)) (b.nodes || []).forEach((n) => { if (!owners.has(n)) owners.set(n, new Set()); owners.get(n).add(bi); }); });
      const mid = (xFront + xMain) / 2;
      const crossings = doorNodes.filter((n) => owners.get(n) && owners.get(n).size >= 2 && nodes[n][2] > 150);
      crossings.sort((a, b) => Math.abs(nodes[a][0] - mid) - Math.abs(nodes[b][0] - mid));
      const xc = crossings.length ? nodes[crossings[0]][0] : mid;
      const near = (n) => Math.abs(nodes[n][0] - xc) <= 200;
      // (up to the top door bar there)
      const doorNear = doorNodes.filter(near);
      const zDoor = Math.max(...(doorNear.length ? doorNear : doorNodes).map((n) => nodes[n][2]));
      // (A tree: on up to the roof's side rail there, the highest tube on this side.)
      const zTop = tree ? Math.max(...live.filter((n) => onSide(n) && near(n)).map((n) => nodes[n][2])) : zDoor;
      const region = live.filter((n) => onSide(n) && nodes[n][0] > xFront + 50 && nodes[n][0] < xMain - 50 && nodes[n][2] <= zTop + 50);
      const zSill = Math.min(...region.filter(near).map((n) => nodes[n][2]));
      // Nodes where each tube there crosses the bar's plane.
      const inRegion = new Set(region);
      splitAt(frame, (e) => inRegion.has(e.n1) && inRegion.has(e.n2), 0, xc, inRegion);
      live = liveNodes();
      // (within 6 mm: splitAt keeps a node already within 5 mm of the plane rather than adding one)
      const plane = [...inRegion].filter((n) => Math.abs(nodes[n][0] - xc) < 6 && nodes[n][2] >= zSill - 30 && nodes[n][2] <= zTop + 30);
      if (!plane.length) return { error: "No door bars to push on, on the cage as drawn." };
      dir = [0, s, 0];
      // A vertical bar (a tree stands upright: from the sill up to the roof
      // rail) on whatever sticks out furthest -- the door bars, the cage's
      // side leaning in above them -- then on each tube further in as it
      // reaches it (pending: how far in each is, up to 25 cm).
      const out = Math.max(...plane.map(outward));
      contacts = plane.filter((n) => outward(n) >= out - 40);
      pending = plane.filter((n) => outward(n) < out - 40 && out - outward(n) <= 250).map((n) => [n, out - outward(n)]);
      stamp = { center: [xc, yMid - s * (out + R + 20), (zSill + zTop) / 2], a: [0, 0, 1], b: [1, 0, 0], halfA: (zTop - zSill) / 2 + 60, halfB: spec.kind === "wrc_side_cog" ? 127 : tree ? 60 : 50 };
    } else if (spec.kind === "wrc_side_main") {
      // A 10" (254 mm) pole, upright, where the main hoop's upright is on
      // this side, from its foot up to the roof rail: on whatever sticks out
      // furthest there, then on each tube further in as it reaches it.
      const side = hoop.filter(onSide);
      if (!side.length) return { error: "No main hoop on this side of the cage as drawn." };
      const zFoot = Math.min(...side.map((n) => nodes[n][2]));
      const upright = side.filter((n) => nodes[n][2] >= zFoot + 200 && nodes[n][2] <= zFoot + 900);
      const xc = mean((upright.length ? upright : side).map((n) => nodes[n]))[0];
      const near = (n) => Math.abs(nodes[n][0] - xc) <= 300;
      const zTop = Math.max(...live.filter((n) => onSide(n) && near(n)).map((n) => nodes[n][2]));
      const region = live.filter((n) => onSide(n) && near(n) && nodes[n][2] <= zTop + 50);
      const inRegion = new Set(region);
      splitAt(frame, (e) => inRegion.has(e.n1) && inRegion.has(e.n2), 0, xc, inRegion);
      live = liveNodes();
      const plane = [...inRegion].filter((n) => Math.abs(nodes[n][0] - xc) < 6 && nodes[n][2] >= zFoot - 30 && nodes[n][2] <= zTop + 30);
      if (!plane.length) return { error: "No main hoop upright to push on, on the cage as drawn." };
      dir = [0, s, 0];
      const out = Math.max(...plane.map(outward));
      contacts = plane.filter((n) => outward(n) >= out - 40);
      pending = plane.filter((n) => outward(n) < out - 40 && out - outward(n) <= 250).map((n) => [n, out - outward(n)]);
      stamp = { center: [xc, yMid - s * (out + R + 20), (zFoot + zTop) / 2], a: [0, 0, 1], b: [1, 0, 0], halfA: (zTop - zFoot) / 2 + 60, halfB: 127 };
    } else if (spec.kind === "wrc_roof_main" || spec.kind === "wrc_roof_front") {
      // The roof landing on this side's top corner, as the car rolls over:
      // a 450 x 250 mm plate, its long side along the car, pushed down and
      // in at 45 deg -- on the main hoop, or on the front (lateral) hoop in
      // front of the driver, its A-pillar.
      let c;
      if (spec.kind === "wrc_roof_front") {
        if (!hasFrontHoop) return { error: "This cage has no front hoop." };
        c = frontCorner(left);
      } else {
        const side = hoop.filter(onSide);
        side.sort((a, b) => (nodes[b][2] + 0.5 * outward(b)) - (nodes[a][2] + 0.5 * outward(a)));
        c = side[0];
      }
      if (c == null) return { error: "No top corner on this side of the cage as drawn." };
      dir = norm([0, s, -1]);
      plateOn(nodes[c], [1, 0, 0], norm(cross(dir, [1, 0, 0])), 225, 125);
    } else if (spec.kind === "wrc_frontal" || spec.kind === "wrc_rear") {
      // The bodyshell crushed into the cage from the front (the strut towers)
      // or from the rear (both backstay feet), pushed together along the car,
      // the other feet fixed.
      const front = spec.kind === "wrc_frontal";
      const rows = front ? ["front_left", "front_right"] : ["backstay_left", "backstay_right"];
      // (From the front: at the strut towers, where a 253-25 or the transverse
      // bars reach them -- the front feet fixed, like the others; with no bar
      // to the towers, the front feet.)
      let fn = front && (frame.strutNodes || []).length ? frame.strutNodes.slice() : rows.flatMap((r) => frame.footNodes[r] || []);
      fn = [...new Set(fn)];
      if (!fn.length) return { error: front ? "The cage as drawn has no front feet." : "The cage as drawn has no backstay feet." };
      dir = front ? [1, 0, 0] : [-1, 0, 0];
      const gone = new Set(fn);
      fixed = frame.fixed.filter((n) => !gone.has(n));
      rotFixed = fn;
      contacts = fn;
      bonded = true;
      const c = mean(fn.map((n) => nodes[n]));
      const ys = fn.map((n) => nodes[n][1]);
      const zs = fn.map((n) => nodes[n][2]);
      stamp = { center: sub(c, mul(dir, R + 20)), a: [0, 1, 0], b: [0, 0, 1], halfA: (Math.max(...ys) - Math.min(...ys)) / 2 + 100, halfB: Math.max(150, (Math.max(...zs) - Math.min(...zs)) / 2 + 100) };
    } else if (spec.kind === "strut") {
      // The tube ends on this side's strut tower: welded to it, all pushed together.
      const sn = (frame.strutNodes || []).filter(onSide);
      if (!sn.length) return { error: "No bar reaches the strut tower on this side (a 253-25 or transverse dash bars) on the cage as drawn." };
      dir = spec.from === "side" ? [0, s, 0] : spec.from === "top" ? [0, 0, -1] : spec.from === "bottom" ? [0, 0, 1] : [1, 0, 0];
      const gone = new Set(sn);
      fixed = frame.fixed.filter((n) => !gone.has(n));
      rotFixed = sn;
      contacts = sn;
      bonded = true;
      // (The tower's plate pushed along the load only: free to move across
      // it, so every tube welded to it -- the 253-25's 2 bars and a
      // transverse bar -- shares what the push sends sideways, rather than
      // the stamp holding the plate in place and taking it.)
      slides = true;
      const c = mean(sn.map((n) => nodes[n]));
      const a = Math.abs(dir[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1], b = norm(cross(dir, a));
      stamp = { center: sub(c, mul(dir, R + 20)), a, b, halfA: 100, halfB: 100 };
    } else if (spec.kind === "foot") {
      const row = spec.foot;
      const fn = frame.footNodes[row] || [];
      if (!fn.length) return { error: "The cage as drawn has no tube on that foot." };
      const footLeft = /_left$/.test(row), fs = footLeft ? 1 : -1;
      const along = /^front/.test(row) ? [1, 0, 0] : /^backstay/.test(row) ? [-1, 0, 0] : null;
      const inward = [0, fs, 0];
      dir = spec.from === "bottom" ? [0, 0, 1] : !along || spec.from === "side" ? inward : spec.from === "45" ? norm(add(along, inward)) : along;
      const gone = new Set(fn);
      fixed = frame.fixed.filter((n) => !gone.has(n));
      rotFixed = fn;
      contacts = fn;
      // (every tube on the foot -- a backstay and the diagonal landing beside
      // it -- welded to the plate, so pushed with it, pulling or pushing)
      bonded = true;
      const c = mean(fn.map((n) => nodes[n]));
      const a = Math.abs(dir[2]) > 0.5 ? [1, 0, 0] : [0, 0, 1], b = norm(cross(dir, a));
      stamp = { center: sub(c, mul(dir, R + 20)), a, b, halfA: 100, halfB: 100 };
    } else if (custom) {
      // The user's own: a plate (spec.plateW along the tube x spec.plateH, mm)
      // centered on a point picked on a tube (spec.file, spec.point, mm),
      // pushed along spec.dir. It bears first on whatever's foremost under it
      // (the tube picked, or one in front of it), then on each tube further
      // in as it reaches it, like the tree. (spec.center "middle": the plate
      // slid across the car, in its own plane, to the cage's middle -- a plate
      // across the roof, over both sides at once; the tube picked only sets
      // where along the car, and how high, it sits.)
      const label = spec.fileLabel || String(spec.file || "").replace(/\.stl$/i, "");
      if (!spec.file || !spec.point) return { error: "Pick a point on a tube of the cage: click it on the 3D model." };
      const bi = bars.findIndex((b) => b.file === spec.file);
      // The tube's nearest point to the one picked (bar: that one, or any).
      const nearestOn = (bar) => {
        let best = null;
        elems.forEach((e, i) => {
          if (bar != null && e.bar !== bar) return;
          const p1 = nodes[e.n1], ab = sub(nodes[e.n2], p1);
          const t = Math.max(0, Math.min(1, dot(sub(spec.point, p1), ab) / (dot(ab, ab) || 1)));
          const p = add(p1, mul(ab, t)), d = dist(p, spec.point);
          if (!best || d < best.d) best = { i, p, d };
        });
        return best;
      };
      let best = bi >= 0 ? nearestOn(bi) : null;
      // (A test made on another cage: the tube there, whatever this cage's is
      // made of -- a halo's side where a 253-3 has its lateral, a tube drawn in
      // other pieces. The one passing nearest the point picked, within 10 cm.)
      if (!best || best.d > 150) {
        const any = nearestOn(null);
        if (any && any.d <= 100) best = any;
        else return { error: bi < 0 ? "This cage has no " + label + " to push on." : "The point picked isn't on this cage's " + label + " as drawn." };
      }
      // (a node there: the tube split at it, unless one's already within 5 mm)
      const e = elems[best.i];
      let cn = dist(best.p, nodes[e.n1]) < 5 ? e.n1 : dist(best.p, nodes[e.n2]) < 5 ? e.n2 : -1;
      if (cn < 0) {
        nodes.push(best.p);
        cn = nodes.length - 1;
        elems.splice(best.i, 1, Object.assign({}, e, { n2: cn }), Object.assign({}, e, { n1: cn }));
        const bar = bars[e.bar], k1 = bar.nodes.indexOf(e.n1), k2 = bar.nodes.indexOf(e.n2);
        if (k1 >= 0 && k2 >= 0) bar.nodes.splice(Math.max(k1, k2), 0, cn);
      }
      live = liveNodes();
      dir = norm(spec.dir && Math.hypot(...spec.dir) > 0.1 ? spec.dir : [0, 0, -1]);
      // (its long side along the tube, as square to the push as it goes)
      const axis = norm(sub(nodes[e.n2], nodes[e.n1]));
      let a = sub(axis, mul(dir, dot(axis, dir)));
      if (Math.hypot(...a) < 0.2) a = Math.abs(dir[2]) > 0.9 ? [1, 0, 0] : cross(dir, [0, 0, 1]);
      a = norm(a);
      let b = norm(cross(dir, a));
      // (spec.rz: the plate turned that much around the push)
      if (spec.rz) {
        const t = (spec.rz * Math.PI) / 180, ca = Math.cos(t), sa = Math.sin(t);
        const a2 = add(mul(a, ca), mul(b, sa));
        b = add(mul(b, ca), mul(a, -sa));
        a = a2;
      }
      const halfA = Math.max(10, (spec.plateW || 450) / 2), halfB = Math.max(10, (spec.plateH || 250) / 2);
      let c = nodes[cn];
      if (spec.center === "middle") {
        // (between the feet: a single diagonal doesn't move the middle)
        const fx = frame.fixed || [], ym = fx.length ? fx.reduce((t, n) => t + nodes[n][1], 0) / fx.length : yMid;
        const shift = [0, ym - c[1], 0];
        c = add(c, sub(shift, mul(dir, dot(shift, dir))));
      }
      const under = live.filter((n) => { const v = sub(nodes[n], c); return Math.abs(dot(v, a)) <= halfA && Math.abs(dot(v, b)) <= halfB; });
      // (a tube up to 10 cm in front of the one picked is hit first; up to 25 cm
      // behind it, reached as it goes in -- not a tube further ahead, nor the far side of the car)
      const depth = (n) => dot(sub(nodes[n], c), dir);
      const near = under.filter((n) => depth(n) >= -100 && depth(n) <= 250);
      if (!near.length) {
        const error = "No tube under the plate: make it bigger, or pick a point nearer where it should push.";
        // (setting it up: the plate still drawn where it is, to resize it from there)
        if (!opts.preview) return { error };
        return { error, preview: true, kind: spec.kind, limit: test.limit, fia: test.fia, dir,
          stamp: { center: sub(c, mul(dir, R + 20)), a, b, halfA, halfB, dir, move: 0 } };
      }
      const h = Math.min(...near.map(depth));
      contacts = near.filter((n) => depth(n) <= h + 30);
      pending = near.filter((n) => depth(n) > h + 30).map((n) => [n, depth(n) - h]);
      const face = add(c, mul(dir, h));
      stamp = { center: sub(face, mul(dir, R + 20)), a, b, halfA, halfB };
    }
    if (!contacts.length || !stamp) return { error: "No place to apply this load on the cage as drawn." };
    // (opts.preview: where the plate sits and which way it pushes, nothing solved --
    // a test being set up, drawn on the cage as it is)
    if (opts.preview) {
      stamp.dir = dir; stamp.move = 0;
      return { preview: true, kind: spec.kind, limit: test.limit, fia: test.fia, dir, stamp, contacts, fixed: fixed.map((n) => nodes[n]), marks: [],
        u: nodes.map(() => [0, 0, 0]), gussetOffsets: gussetOffsets(frame, opts.gussets || []), gussetTris: gussetTriangles(frame, opts.gussets || []) };
    }
    // A-pillar tubes gusseted to the car's A-pillar: tube + car pillar.
    const boosted = [];
    [["left", true], ["right", false]].forEach(([name, sideLeft]) => {
      if (!opts.pillarGusset || !opts.pillarGusset[name] || !hasFrontHoop) return;
      const pe = aPillarElems(sideLeft);
      pe.forEach((e) => { e.boost = PILLAR_BOOST; });
      if (pe.length) boosted.push(name);
    });
    const gusseted = markGussets(frame, opts.gussets || []);
    const fr = Object.assign({}, frame, { fixed, rotFixed, bonded, slides, sameTube: opts.sameTube || null });
    const lin = solveStamp(fr, contacts, dir, force);
    if (lin.error) return lin;
    const elastic = lin.stampMove;
    const res = solvePlastic(fr, lin.contacts, dir, force, !!spec.toFailure, pending.filter(([n]) => !lin.contacts.includes(n)));
    stamp.dir = dir;
    stamp.move = res.stampMove;
    const maxMove = res.u.reduce((m, u) => Math.max(m, Math.hypot(u[0], u[1], u[2])), 0);
    let maxUtil = 0, worst = null;
    elems.forEach((e) => { if (e.removed) return; [0, 1].forEach((k) => { if (!e.broken[k] && e.util[k] > maxUtil) { maxUtil = e.util[k]; worst = e; } }); });
    const fileOf = (m) => bars[m.bar].file;
    const of = (kind) => [...new Set(res.marks.filter((m) => m.kind === kind).map(fileOf))];
    // Where each event happened, as drawn (its node, and how it moved).
    const at = (m) => {
      const p = m.n2 != null ? mul(add(nodes[m.node], nodes[m.n2]), 0.5) : nodes[m.node];
      const u = m.n2 != null ? mul(add(Array.from(res.u[m.node].slice(0, 3)), Array.from(res.u[m.n2].slice(0, 3))), 0.5) : Array.from(res.u[m.node].slice(0, 3));
      return { base: p, disp: u, kind: m.kind, weld: !!m.weld, file: fileOf(m), node: m.node, n2: m.n2 };
    };
    const first = res.marks.find((m) => m.kind === "rupture" || m.kind === "buckle");
    return {
      kind: spec.kind, force, factor, limit: test.limit, fia: test.fia, deflection: res.deflection, unstable: !!res.unstableAt || res.why === "unstable", drawnMove: res.stampMove, peak: res.peak, path: res.path, elastic, boosted, gussets: gusseted.length,
      gussetOffsets: gussetOffsets(frame, opts.gussets || []), gussetTris: gussetTriangles(frame, opts.gussets || []),
      collapsed: res.collapsed, stopped: res.stopped, reached: res.reached, why: res.why, toFailure: res.toFailure, peakMove: res.sPeak,
      u: res.u, contacts: lin.contacts, dir, maxUtil, maxMove, stamp, fixed: fixed.map((n) => nodes[n]),
      worstFile: worst ? bars[worst.bar].file : null,
      marks: res.marks.map(at), frames: res.frames,
      firstFailure: first ? { kind: first.kind, file: fileOf(first), weld: !!first.weld } : null,
      hinges: of("hinge"), ruptures: of("rupture"), buckled: of("buckle"), stretched: of("yield"),
      ruptureWelds: res.marks.filter((m) => m.kind === "rupture" && m.weld).length,
      yielding: [...new Set(of("hinge").concat(of("yield")))],
    };
  }
  function mean(pts) {
    const s = pts.reduce((a, p) => add(a, p), [0, 0, 0]);
    return mul(s, 1 / (pts.length || 1));
  }
  // Splits the elements that pass `which` where they cross the plane
  // coordinate[axis] = value, so there's a node there (added to `group`).
  function splitAt(frame, which, axis, value, group) {
    const { nodes, elems, bars } = frame;
    for (let i = 0; i < elems.length; i++) {
      const e = elems[i];
      if (!which(e)) continue;
      const a = nodes[e.n1], b = nodes[e.n2];
      if ((a[axis] - value) * (b[axis] - value) >= 0) continue;
      const t = (value - a[axis]) / (b[axis] - a[axis]);
      const p = add(a, mul(sub(b, a), t));
      if (dist(p, a) < 5 || dist(p, b) < 5) continue;
      nodes.push(p);
      const n = nodes.length - 1;
      elems.splice(i, 1, Object.assign({}, e, { n2: n }), Object.assign({}, e, { n1: n }));
      i++; // (the second half doesn't cross again)
      const bar = bars[e.bar];
      const k1 = bar.nodes.indexOf(e.n1), k2 = bar.nodes.indexOf(e.n2);
      if (k1 >= 0 && k2 >= 0) bar.nodes.splice(Math.max(k1, k2), 0, n);
      if (group) group.add(n);
    }
  }

  // ---- 7. For drawing: each tube as points along its deflected shape ----
  // [{ base: [[x,y,z]...], disp: [[dx,dy,dz]...], util: [..], r, bar, file }], one
  // per tube (its elements end to end, so a bent tube draws as one through
  // its bends), split where it ends up broken; a broken end moves with its
  // own tube, not with the node it's no longer welded to. With the result's
  // recorded steps, .frames: the same for each step ({ s, R, marks, u, disp,
  // util } -- disp and util per tube), for the animation.
  function elementCurves(frame, result, steps) {
    steps = steps || 4;
    const elems = frame.elems;
    const chains = [];
    let cur = null, prev = null;
    elems.forEach((e, i) => {
      const joins = cur && prev && prev.bar === e.bar && prev.n2 === e.n1 && !(prev.broken && prev.broken[1]) && !(e.broken && e.broken[0]);
      if (joins) cur.push(i); else { cur = [i]; chains.push(cur); }
      prev = e;
    });
    const build = (uAt, utilAt, brokenAt) => chains.map((ch) => {
      const base = [], disp = [], util = [];
      ch.forEach((ei, j) => {
        const e = elems[ei], a = frame.nodes[e.n1], b = frame.nodes[e.n2];
        let u1 = uAt(e.n1), u2 = uAt(e.n2);
        if (brokenAt(ei, 0) && !brokenAt(ei, 1)) u1 = u2;
        else if (brokenAt(ei, 1) && !brokenAt(ei, 0)) u2 = u1;
        for (let i = j ? 1 : 0; i <= steps; i++) {
          const xi = i / steps;
          base.push(add(a, mul(sub(b, a), xi)));
          disp.push([u1[0] + (u2[0] - u1[0]) * xi, u1[1] + (u2[1] - u1[1]) * xi, u1[2] + (u2[2] - u1[2]) * xi]);
          util.push(utilAt(ei, 0) * (1 - xi) + utilAt(ei, 1) * xi);
        }
      });
      const bar = frame.bars && frame.bars[elems[ch[0]].bar];
      return { base, disp, util, r: elems[ch[0]].D / 2, bar: elems[ch[0]].bar, file: bar ? bar.file : null };
    });
    const out = build((n) => result.u[n], (ei, k) => (elems[ei].util ? elems[ei].util[k] : 0), (ei, k) => !!(elems[ei].broken && elems[ei].broken[k]));
    if (result.frames) {
      out.frames = result.frames.map((f) => {
        const c = build((n) => [f.u[3 * n], f.u[3 * n + 1], f.u[3 * n + 2]], (ei, k) => f.util[2 * ei + k], (ei, k) => !!f.broken[2 * ei + k]);
        return { s: f.s, R: f.R, marks: f.marks, u: f.u, disp: c.map((x) => x.disp), util: c.map((x) => x.util) };
      });
    }
    return out;
  }
  // Which files are which, by default (app.js can pass its own).
  const DEFAULT_FILES = {
    mainHoop: (file) => /^Main rollbar/.test(file),
    frontHoop: (file) => /^Front (left|right) lateral|^Halo (pillar )?(left|right)/.test(file),
    doorBar: (file) => /door bar|^Nascar/i.test(file),
    dashBar: (file) => /dash bar|^Transverse bar/i.test(file),
    // (the dash bar itself, without the transverse bars)
    dashOwn: (file) => /dash bar/i.test(file),
    // (2 pieces of one tube: a halo's 2 halves, the U over the roof, meeting
    // in line at the windshield's middle -- the pillars welded onto its sides)
    sameTube: (a, b) => {
      const halo = (f) => /^Halo (left|right)\.stl$/.test(f);
      return a !== b && halo(a) && halo(b);
    },
  };
  // A whole load test, from the model's geometry: { result, curves, frames }.
  function compute(job) {
    const frame = buildFrame(job.tubes, job.feet, (file) => job.sections[file], !(job.opts && job.opts.symmetric === false));
    if (!frame.elems.length) return { result: { error: "no cage" }, curves: [], frames: null };
    const result = runTest(frame, job.spec, Object.assign({}, DEFAULT_FILES, job.opts || {}));
    // (a preview with no plate yet -- no point picked: the cage alone, as it is)
    if (result.error && job.opts && job.opts.preview) {
      const opts2 = Object.assign({}, DEFAULT_FILES, job.opts);
      return { result: { error: result.error, preview: true, stamp: result.stamp || null, limit: result.limit, fia: result.fia, dir: result.dir,
        marks: [], gussetOffsets: gussetOffsets(frame, opts2.gussets || []), gussetTris: gussetTriangles(frame, opts2.gussets || []) },
        curves: elementCurves(frame, { u: frame.nodes.map(() => [0, 0, 0]) }, 4), frames: null };
    }
    if (result.error) return { result, curves: [], frames: null };
    const curves = elementCurves(frame, result, 4);
    // (What the page uses; the raw nodal arrays stay here.)
    const slim = Object.assign({}, result);
    delete slim.u; delete slim.frames;
    return { result: slim, curves, frames: curves.frames || null };
  }
  const api = { MATERIALS, TESTS, FEET, DEFAULT_FILES, extractTubes, buildFrame, runTest, elementCurves, solveStamp, compute };
  if (typeof window !== "undefined") window.CageStress = api;
  else if (typeof self !== "undefined") {
    // As a Web Worker (app.js runs the tests in one, so the page doesn't
    // freeze while a cage folds): a job in, its result out.
    self.CageStress = api;
    self.onmessage = (ev) => {
      const { id } = ev.data;
      try { self.postMessage(Object.assign({ id }, compute(ev.data))); }
      catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
    };
  }
})();
