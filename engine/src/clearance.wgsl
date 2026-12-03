// Mohanagar — clear-width kernel.
// One thread per ray: walk a uniform grid of building-wall segments (2D DDA) and return the distance to the nearest
// wall the ray meets, capped at max_dist. Exact segment intersection, no rasterising.

struct Params {
  origin: vec2<f32>,   // grid origin, metres
  cell: f32,           // grid cell size, metres
  max_dist: f32,       // longest ray, metres
  nx: u32, ny: u32,    // grid size in cells
  n_rays: u32,
  row: u32,            // threads per dispatch row (for 2D dispatch)
};

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> edges: array<vec4<f32>>;     // x0, y0, x1, y1
@group(0) @binding(2) var<storage, read> cell_start: array<u32>;      // CSR offsets, nx*ny + 1
@group(0) @binding(3) var<storage, read> cell_items: array<u32>;      // edge indices
@group(0) @binding(4) var<storage, read> rays: array<vec4<f32>>;      // x, y, dx, dy (unit direction)
@group(0) @binding(5) var<storage, read_write> hits: array<f32>;

fn cross2(a: vec2<f32>, b: vec2<f32>) -> f32 { return a.x * b.y - a.y * b.x; }

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * P.row + gid.x;
  if (i >= P.n_rays) { return; }
  let r = rays[i];
  let p = r.xy; let d = r.zw;
  var best = P.max_dist;

  let rel = (p - P.origin) / P.cell;
  var cx = i32(floor(rel.x)); var cy = i32(floor(rel.y));
  let sx = select(-1, 1, d.x >= 0.0); let sy = select(-1, 1, d.y >= 0.0);
  let big = 1e30;
  var tmx = big; var tmy = big; var tdx = big; var tdy = big;
  if (abs(d.x) > 1e-9) {
    let bx = P.origin.x + f32(cx + select(0, 1, d.x > 0.0)) * P.cell;
    tmx = (bx - p.x) / d.x; tdx = P.cell / abs(d.x);
  }
  if (abs(d.y) > 1e-9) {
    let by = P.origin.y + f32(cy + select(0, 1, d.y > 0.0)) * P.cell;
    tmy = (by - p.y) / d.y; tdy = P.cell / abs(d.y);
  }
  let steps = u32(ceil(P.max_dist / P.cell)) * 2u + 3u;
  for (var s = 0u; s < steps; s = s + 1u) {
    if (cx >= 0 && cy >= 0 && u32(cx) < P.nx && u32(cy) < P.ny) {
      let c = u32(cy) * P.nx + u32(cx);
      for (var k = cell_start[c]; k < cell_start[c + 1u]; k = k + 1u) {
        let e = edges[cell_items[k]];
        let q = e.xy; let ev = e.zw - e.xy;
        let den = cross2(d, ev);
        if (abs(den) < 1e-12) { continue; }
        let w = q - p;
        let t = cross2(w, ev) / den;
        let u = cross2(w, d) / den;
        // 2 mm of tolerance at each end of a wall, so a ray through a corner cannot slip between the two walls there
        let eps = 0.002 / max(length(ev), 1e-6);
        if (t >= 0.0 && u >= -eps && u <= 1.0 + eps && t < best) { best = t; }
      }
    }
    let t_exit = min(tmx, tmy);
    if (best <= t_exit || t_exit > P.max_dist) { break; }
    if (tmx < tmy) { cx = cx + sx; tmx = tmx + tdx; } else { cy = cy + sy; tmy = tmy + tdy; }
  }
  hits[i] = best;
}
