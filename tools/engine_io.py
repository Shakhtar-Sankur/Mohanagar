"""Pack walls and rays for the GPU engine, run it, read the answers back."""
import os, struct, subprocess, tempfile
import numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BIN = os.path.join(ROOT, "engine", "target", "release", "mohanagar-engine")


def grid(edges, cell):
    """Uniform grid (CSR) of wall segments: every cell lists the segments whose bounding box touches it."""
    lo = np.minimum(edges[:, :2], edges[:, 2:]).min(0) - cell
    hi = np.maximum(edges[:, :2], edges[:, 2:]).max(0) + cell
    nx, ny = (np.ceil((hi - lo) / cell)).astype(int)
    x0 = np.floor((np.minimum(edges[:, 0], edges[:, 2]) - lo[0]) / cell).astype(int)
    x1 = np.floor((np.maximum(edges[:, 0], edges[:, 2]) - lo[0]) / cell).astype(int)
    y0 = np.floor((np.minimum(edges[:, 1], edges[:, 3]) - lo[1]) / cell).astype(int)
    y1 = np.floor((np.maximum(edges[:, 1], edges[:, 3]) - lo[1]) / cell).astype(int)
    w = x1 - x0 + 1; h = y1 - y0 + 1; n = w * h
    ids = np.repeat(np.arange(len(edges), dtype=np.uint32), n)
    k = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)
    ww = np.repeat(w, n)
    cells = (np.repeat(y0, n) + k // ww) * nx + np.repeat(x0, n) + k % ww
    order = np.argsort(cells, kind="stable")
    counts = np.bincount(cells, minlength=nx * ny)
    start = np.zeros(nx * ny + 1, np.uint32); start[1:] = np.cumsum(counts)
    return lo, int(nx), int(ny), start, ids[order]


def run(edges, rays, cell=8.0, max_dist=30.0, keep=None):
    edges = np.asarray(edges, np.float64); rays = np.asarray(rays, np.float64)
    lo, nx, ny, start, items = grid(edges, cell)
    d = keep or tempfile.mkdtemp(prefix="bt_")
    # coordinates relative to the grid origin keep float32 precise to millimetres
    e = (edges - np.r_[lo, lo]).astype(np.float32); r = rays.copy(); r[:, :2] -= lo
    open(os.path.join(d, "params.bin"), "wb").write(struct.pack("<4f2I", 0.0, 0.0, cell, max_dist, nx, ny))
    e.tofile(os.path.join(d, "edges.f32")); start.tofile(os.path.join(d, "cell_start.u32"))
    items.astype(np.uint32).tofile(os.path.join(d, "cell_items.u32")); r.astype(np.float32).tofile(os.path.join(d, "rays.f32"))
    p = subprocess.run([BIN, d], capture_output=True, text=True)
    if p.returncode: raise RuntimeError(p.stderr)
    return np.fromfile(os.path.join(d, "hits.f32"), np.float32), p.stderr.strip()
