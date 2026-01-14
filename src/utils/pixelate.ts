export type PaletteColor = { name: string; rgb: [number, number, number] };

// 3 interpretation modes for photos (pixel art ignores these)
export type PixelateMode = "classic" | "punchy" | "soft";

// Pixel Art preservation toggle
export type PixelArtMode = "auto" | "on" | "off";

/**
 * Marker pack palette (10 colors):
 * Black, Blue, Brown, Grey, Lime, Pink, Red, Teal, White, Yellow
 */
export const MARKER_PALETTE: PaletteColor[] = [
  { name: "Black", rgb: [0, 0, 0] },
  { name: "Blue", rgb: [0, 102, 204] },
  { name: "Brown", rgb: [120, 72, 32] },
  { name: "Grey", rgb: [128, 128, 128] },
  { name: "Lime", rgb: [124, 199, 40] },
  { name: "Pink", rgb: [255, 105, 180] },
  { name: "Red", rgb: [220, 20, 60] },
  { name: "Teal", rgb: [0, 128, 128] },
  { name: "White", rgb: [255, 255, 255] },
  { name: "Yellow", rgb: [255, 215, 0] },
];

function dist2(a: [number, number, number], b: [number, number, number]) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

export function nearestPaletteIndex(rgb: [number, number, number], palette: PaletteColor[]) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const d = dist2(rgb, palette[i].rgb);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function colLabel(index: number) {
  let n = index;
  let s = "";
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

export async function loadImageFromFile(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("Image load failed"));
      img.src = url;
    });
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

export type PixelGridMeta = {
  pixelArtDetected: boolean;
  detectedW?: number;
  detectedH?: number;
  pixelArtMode: PixelArtMode;
};

export type PixelGrid = {
  w: number;
  h: number;
  indices: Uint16Array;
  counts: number[];
  meta?: PixelGridMeta;
};

export function recount(indices: Uint16Array, paletteLen: number) {
  const counts = new Array(paletteLen).fill(0);
  for (let i = 0; i < indices.length; i++) counts[indices[i]]++;
  return counts;
}

/* -----------------------------
   Pixel-art detection helpers
--------------------------------*/

function rgbClose(a: [number, number, number], b: [number, number, number], tol = 30) {
  return Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
}

function isGreyLike(r: number, g: number, b: number) {
  const rg = Math.abs(r - g);
  const gb = Math.abs(g - b);
  const rb = Math.abs(r - b);
  const avg = (r + g + b) / 3;
  return rg < 12 && gb < 12 && rb < 12 && avg >= 120 && avg <= 245;
}

function gcd(a: number, b: number) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

type BBox = { x0: number; y0: number; x1: number; y1: number; w: number; h: number };

function estimateBackgroundColors(data: Uint8ClampedArray, w: number, h: number) {
  const samples: [number, number, number][] = [];
  const coords = [
    [2, 2],
    [12, 2],
    [2, 12],
    [w - 3, 2],
    [w - 13, 2],
    [2, h - 3],
    [w - 3, h - 3],
    [w - 13, h - 13],
  ];

  for (const [x, y] of coords) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = (y * w + x) * 4;
    samples.push([data[i + 0], data[i + 1], data[i + 2]]);
  }

  const key = (c: [number, number, number]) => ((c[0] >> 4) << 8) | ((c[1] >> 4) << 4) | (c[2] >> 4);

  const counts = new Map<number, { n: number; sum: [number, number, number] }>();
  for (const s of samples) {
    const k = key(s);
    const v = counts.get(k) ?? { n: 0, sum: [0, 0, 0] };
    v.n += 1;
    v.sum = [v.sum[0] + s[0], v.sum[1] + s[1], v.sum[2] + s[2]];
    counts.set(k, v);
  }

  const sorted = [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 2);

  const bg: [number, number, number][] = sorted.map(([, v]) => [
    Math.round(v.sum[0] / v.n),
    Math.round(v.sum[1] / v.n),
    Math.round(v.sum[2] / v.n),
  ]);

  if (bg.length === 1) bg.push(bg[0]);
  if (bg.length === 0) bg.push([255, 255, 255], [240, 240, 240]);

  return bg as [[number, number, number], [number, number, number]];
}

function findContentBBox(data: Uint8ClampedArray, w: number, h: number): BBox | null {
  const [bg1, bg2] = estimateBackgroundColors(data, w, h);

  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;

  const tol = 34;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      if (a < 15) continue;

      const r = data[i + 0];
      const g = data[i + 1];
      const b = data[i + 2];

      const rgb: [number, number, number] = [r, g, b];
      const bg =
        rgbClose(rgb, bg1, tol) || rgbClose(rgb, bg2, tol) || isGreyLike(r, g, b);

      if (bg) continue;

      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }

  if (x1 < x0 || y1 < y0) return null;

  x0 = Math.max(0, x0 - 1);
  y0 = Math.max(0, y0 - 1);
  x1 = Math.min(w - 1, x1 + 1);
  y1 = Math.min(h - 1, y1 + 1);

  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function detectCellSizeFromRuns(data: Uint8ClampedArray, w: number, h: number) {
  const sampleRows = Math.min(20, h);
  const stepY = Math.max(1, Math.floor(h / sampleRows));

  const lengths: number[] = [];

  const isIgnore = (r: number, g: number, b: number, a: number) => {
    if (a < 15) return true;
    if (isGreyLike(r, g, b)) return true;
    return false;
  };

  // Row runs
  for (let y = 0; y < h; y += stepY) {
    let lastKey = -1;
    let run = 0;

    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = data[i + 0];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      if (isIgnore(r, g, b, a)) {
        if (run >= 3 && run <= 200) lengths.push(run);
        lastKey = -1;
        run = 0;
        continue;
      }

      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);

      if (key === lastKey) run++;
      else {
        if (run >= 3 && run <= 200) lengths.push(run);
        lastKey = key;
        run = 1;
      }
    }

    if (run >= 3 && run <= 200) lengths.push(run);
  }

  // Column runs
  const sampleCols = Math.min(20, w);
  const stepX = Math.max(1, Math.floor(w / sampleCols));

  for (let x = 0; x < w; x += stepX) {
    let lastKey = -1;
    let run = 0;

    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      const r = data[i + 0];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];

      if (isIgnore(r, g, b, a)) {
        if (run >= 3 && run <= 200) lengths.push(run);
        lastKey = -1;
        run = 0;
        continue;
      }

      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);

      if (key === lastKey) run++;
      else {
        if (run >= 3 && run <= 200) lengths.push(run);
        lastKey = key;
        run = 1;
      }
    }

    if (run >= 3 && run <= 200) lengths.push(run);
  }

  if (lengths.length < 10) return null;

  let g = 0;
  for (const L of lengths) {
    g = g === 0 ? L : gcd(g, L);
    if (g === 1) break;
  }

  if (!g || g < 2 || g > 60) return null;

  const gridW = Math.round(w / g);
  const gridH = Math.round(h / g);

  const errW = Math.abs(w / g - gridW);
  const errH = Math.abs(h / g - gridH);

  const ok =
    errW < 0.25 &&
    errH < 0.25 &&
    gridW >= 8 &&
    gridW <= 80 &&
    gridH >= 8 &&
    gridH <= 80;

  if (!ok) return null;

  return { cell: g, gridW, gridH };
}

/* -----------------------------
   Main
--------------------------------*/

export function pixelateToGrid(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  palette: PaletteColor[],
  mode: PixelateMode = "classic",
  pixelArtMode: PixelArtMode = "auto"
): PixelGrid {
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;

  // Draw at natural size
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;

  const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
  if (!sctx) throw new Error("Canvas context not available");
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(img, 0, 0);

  // Crop content (removes checkerboard/grid/background)
  const srcData = sctx.getImageData(0, 0, srcW, srcH);
  const bbox = findContentBBox(srcData.data, srcW, srcH);

  let workCanvas = srcCanvas;
  let workW = srcW;
  let workH = srcH;

  if (bbox && bbox.w > 10 && bbox.h > 10) {
    const crop = document.createElement("canvas");
    crop.width = bbox.w;
    crop.height = bbox.h;
    const cctx = crop.getContext("2d", { willReadFrequently: true });
    if (cctx) {
      cctx.imageSmoothingEnabled = false;
      cctx.drawImage(srcCanvas, bbox.x0, bbox.y0, bbox.w, bbox.h, 0, 0, bbox.w, bbox.h);
      workCanvas = crop;
      workW = bbox.w;
      workH = bbox.h;
    }
  }

  const wctx = workCanvas.getContext("2d", { willReadFrequently: true });
  if (!wctx) throw new Error("Canvas context not available");
  const workData = wctx.getImageData(0, 0, workW, workH);

  const detected = detectCellSizeFromRuns(workData.data, workW, workH);

  const out = document.createElement("canvas");
  out.width = targetW;
  out.height = targetH;
  const octx = out.getContext("2d", { willReadFrequently: true });
  if (!octx) throw new Error("Canvas context not available");

  octx.fillStyle = "rgb(255,255,255)";
  octx.fillRect(0, 0, targetW, targetH);

  const canUseDetectedPixelArt =
    pixelArtMode !== "off" &&
    detected &&
    detected.gridW <= targetW &&
    detected.gridH <= targetH;

  const forcePixelArt = pixelArtMode === "on";

  // ✅ Pixel Art path
  if (canUseDetectedPixelArt) {
    const { gridW, gridH } = detected;

    const tiny = document.createElement("canvas");
    tiny.width = gridW;
    tiny.height = gridH;
    const tctx = tiny.getContext("2d", { willReadFrequently: true });
    if (!tctx) throw new Error("Canvas context not available");

    // downscale to logical pixels (nearest neighbor)
    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(workCanvas, 0, 0, workW, workH, 0, 0, gridW, gridH);

    // center into target without stretching
    const scaleInt = Math.max(1, Math.floor(Math.min(targetW / gridW, targetH / gridH)));
    const drawW = gridW * scaleInt;
    const drawH = gridH * scaleInt;
    const dx = Math.floor((targetW - drawW) / 2);
    const dy = Math.floor((targetH - drawH) / 2);

    octx.imageSmoothingEnabled = false;
    octx.drawImage(tiny, 0, 0, gridW, gridH, dx, dy, drawW, drawH);

  } else {
    // Photo path (or forced pixel mode without detection)
    const scale = Math.min(targetW / workW, targetH / workH);
    const drawW = Math.round(workW * scale);
    const drawH = Math.round(workH * scale);
    const dx = Math.round((targetW - drawW) / 2);
    const dy = Math.round((targetH - drawH) / 2);

    if (forcePixelArt) {
      // force crisp nearest scaling
      octx.imageSmoothingEnabled = false;
      octx.filter = "none";
    } else {
      octx.imageSmoothingEnabled = true;
      octx.filter =
        mode === "punchy"
          ? "contrast(1.08) saturate(1.06) brightness(1.03)"
          : mode === "soft"
          ? "blur(0.7px) saturate(1.03)"
          : "none";
    }

    octx.drawImage(workCanvas, 0, 0, workW, workH, dx, dy, drawW, drawH);
    octx.filter = "none";
  }

  // Convert to marker palette indices
  const outData = octx.getImageData(0, 0, targetW, targetH).data;
  const indices = new Uint16Array(targetW * targetH);

  for (let i = 0; i < targetW * targetH; i++) {
    const r = outData[i * 4 + 0];
    const g = outData[i * 4 + 1];
    const b = outData[i * 4 + 2];
    const a = outData[i * 4 + 3];

    const rgb: [number, number, number] = a < 40 ? [255, 255, 255] : [r, g, b];
    indices[i] = nearestPaletteIndex(rgb, palette);
  }

  const counts = recount(indices, palette.length);

  return {
    w: targetW,
    h: targetH,
    indices,
    counts,
    meta: {
      pixelArtDetected: Boolean(canUseDetectedPixelArt),
      detectedW: detected?.gridW,
      detectedH: detected?.gridH,
      pixelArtMode,
    },
  };
}
