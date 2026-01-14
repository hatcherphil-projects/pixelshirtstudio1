import React, { useMemo, useRef, useState } from "react";
import {
  MARKER_PALETTE,
  colLabel,
  loadImageFromFile,
  pixelateToGrid,
  recount,
} from "../utils/pixelate";

import type {
  PixelGrid,
  PaletteColor,
  PixelateMode,
  PixelArtMode,
} from "../utils/pixelate";

/**
 * Kids 40-wide column labels (A–Z + 14 symbols)
 * Must be exactly 40 items.
 * Change these symbols if your printed shirt uses different ones.
 */
const KIDS_40_COL_LABELS: string[] = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "☺",
  "$",
  "#",
  "@",
  "♥",
  "♣",
  "♦",
  "♠",
  "■",
  "●",
  "★",
  "☯",
  "◎",
  "❖",
];

type Preset = {
  id: string;
  label: string;
  w: number;
  h: number;
  enabled: boolean;
  colLabels?: string[];
};

const PRESETS: Preset[] = [
  {
    id: "kids-40",
    label: "Kids Grid (40×40)",
    w: 40,
    h: 40,
    enabled: true,
    colLabels: KIDS_40_COL_LABELS,
  },
  {
    id: "adult-60x70",
    label: "Adult Grid (60×70) — coming soon",
    w: 60,
    h: 70,
    enabled: false,
  },
];

const VARIANT_LABELS = ["Classic", "Vibrant", "Soft"] as const;
const VARIANT_MODES: PixelateMode[] = ["classic", "punchy", "soft"];

export default function PixelStudio() {
  const [presetId, setPresetId] = useState("kids-40");
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  const palette: PaletteColor[] = useMemo(() => MARKER_PALETTE, []);

  const [fileName, setFileName] = useState("");
  const [lastFile, setLastFile] = useState<File | null>(null);

  const [grid, setGrid] = useState<PixelGrid | null>(null);
  const [busy, setBusy] = useState(false);

  // Pixel Art Mode
  const [pixelArtMode, setPixelArtMode] = useState<PixelArtMode>("auto");

  // Variants (3 interpretations)
  const [variants, setVariants] = useState<PixelGrid[]>([]);
  const [variantIndex, setVariantIndex] = useState(0);

  // Painting
  const [activeColorIdx, setActiveColorIdx] = useState<number>(0);
  const [isPainting, setIsPainting] = useState(false);

  // Undo (snapshots of indices)
  const [history, setHistory] = useState<Uint16Array[]>([]);

  // Replace colors everywhere tool
  const [swapFrom, setSwapFrom] = useState<number>(9); // Yellow
  const [swapTo, setSwapTo] = useState<number>(6); // Red

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Drawing settings (works well for 40×40)
  const cellSize = 14;
  const padLeft = 34;
  const padTop = 26;

  function getColLabel(i: number) {
    const labels = preset.colLabels;
    if (labels && labels[i]) return labels[i];
    return colLabel(i);
  }

  function pushUndoSnapshot(current: PixelGrid) {
    setHistory((prev) => {
      const next = [new Uint16Array(current.indices), ...prev];
      return next.slice(0, 25);
    });
  }

  function undo() {
    if (!grid) return;
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const [last, ...rest] = prev;

      const counts = recount(last, palette.length);
      const updated: PixelGrid = { ...grid, indices: last, counts };

      setGrid(updated);
      drawPatternToCanvas(updated);

      return rest;
    });
  }

  function drawPatternToCanvas(pattern: PixelGrid) {
    const { w, h, indices } = pattern;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const width = padLeft + w * cellSize + 2;
    const height = padTop + h * cellSize + 2;

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);

    // Background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    // Fill pixels
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = indices[y * w + x];
        const [r, g, b] = palette[idx].rgb;
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(
          padLeft + x * cellSize,
          padTop + y * cellSize,
          cellSize,
          cellSize
        );
      }
    }

    // Light grid lines
    ctx.strokeStyle = "#e1e1e1";
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x++) {
      ctx.beginPath();
      ctx.moveTo(padLeft + x * cellSize, padTop);
      ctx.lineTo(padLeft + x * cellSize, padTop + h * cellSize);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y++) {
      ctx.beginPath();
      ctx.moveTo(padLeft, padTop + y * cellSize);
      ctx.lineTo(padLeft + w * cellSize, padTop + y * cellSize);
      ctx.stroke();
    }

    // Bold every 5
    ctx.strokeStyle = "#bdbdbd";
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 5) {
      ctx.beginPath();
      ctx.moveTo(padLeft + x * cellSize, padTop);
      ctx.lineTo(padLeft + x * cellSize, padTop + h * cellSize);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 5) {
      ctx.beginPath();
      ctx.moveTo(padLeft, padTop + y * cellSize);
      ctx.lineTo(padLeft + w * cellSize, padTop + y * cellSize);
      ctx.stroke();
    }

    // Labels
    ctx.fillStyle = "#111";
    ctx.font = "12px system-ui, -apple-system, Segoe UI, Roboto, Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Column labels
    for (let x = 0; x < w; x++) {
      ctx.fillText(
        getColLabel(x),
        padLeft + x * cellSize + cellSize / 2,
        padTop / 2 + 2
      );
    }

    // Row labels
    ctx.textAlign = "right";
    for (let y = 0; y < h; y++) {
      ctx.fillText(
        String(y + 1),
        padLeft - 6,
        padTop + y * cellSize + cellSize / 2
      );
    }

    // Outer border
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 2;
    ctx.strokeRect(padLeft, padTop, w * cellSize, h * cellSize);
  }

  function resetAll() {
    setGrid(null);
    setVariants([]);
    setVariantIndex(0);
    setHistory([]);
    setFileName("");
    setLastFile(null);
    setActiveColorIdx(0);

    const c = canvasRef.current;
    if (c) c.getContext("2d")?.clearRect(0, 0, c.width, c.height);
  }

  function paintCellAt(clientX: number, clientY: number) {
    if (!grid) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const xPix = (clientX - rect.left) * scaleX;
    const yPix = (clientY - rect.top) * scaleY;

    const x = Math.floor((xPix - padLeft) / cellSize);
    const y = Math.floor((yPix - padTop) / cellSize);

    if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return;

    const pos = y * grid.w + x;
    const currentIdx = grid.indices[pos];
    if (currentIdx === activeColorIdx) return;

    const newIndices = new Uint16Array(grid.indices);
    newIndices[pos] = activeColorIdx;

    const counts = recount(newIndices, palette.length);
    const updated: PixelGrid = { ...grid, indices: newIndices, counts };

    setGrid(updated);
    drawPatternToCanvas(updated);
  }

  function replaceColorEverywhere(fromIdx: number, toIdx: number) {
    if (!grid) return;
    if (fromIdx === toIdx) return;

    pushUndoSnapshot(grid);

    const newIndices = new Uint16Array(grid.indices);
    for (let i = 0; i < newIndices.length; i++) {
      if (newIndices[i] === fromIdx) newIndices[i] = toIdx;
    }

    const counts = recount(newIndices, palette.length);
    const updated: PixelGrid = { ...grid, indices: newIndices, counts };

    setGrid(updated);
    drawPatternToCanvas(updated);
  }

  async function buildFromFile(file: File) {
    setBusy(true);
    try {
      const img = await loadImageFromFile(file);

      const generated = VARIANT_MODES.map((m) =>
        pixelateToGrid(img, preset.w, preset.h, palette, m, pixelArtMode)
      );

      setVariants(generated);
      setVariantIndex(0);

      setHistory([]);
      setGrid(generated[0]);
      drawPatternToCanvas(generated[0]);
    } catch (err) {
      console.error(err);
      alert("Could not load that image. Try a different file.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setLastFile(file);
    setFileName(file.name);
    await buildFromFile(file);
  }

  function downloadPNG() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `pixelshirt-pattern-${preset.w}x${preset.h}.png`;
    a.click();
  }

  function openGenericShirtPreview() {
    if (!grid) return;
  
    // Build tiny pixel image
    const pix = document.createElement("canvas");
    pix.width = grid.w;
    pix.height = grid.h;
    const pctx = pix.getContext("2d");
    if (!pctx) return;
  
    const imgData = pctx.createImageData(grid.w, grid.h);
    for (let y = 0; y < grid.h; y++) {
      for (let x = 0; x < grid.w; x++) {
        const idx = grid.indices[y * grid.w + x];
        const [r, g, b] = palette[idx].rgb;
        const i = (y * grid.w + x) * 4;
        imgData.data[i + 0] = r;
        imgData.data[i + 1] = g;
        imgData.data[i + 2] = b;
        imgData.data[i + 3] = 255;
      }
    }
    pctx.putImageData(imgData, 0, 0);
  
    const pixelDataUrl = pix.toDataURL("image/png");
  
    const w = window.open("", "_blank");
    if (!w) {
      alert("Popup blocked. Allow popups then try again.");
      return;
    }
  
    const html =
      "<!doctype html>" +
      "<html>" +
      "<head>" +
      '<meta charset="utf-8" />' +
      "<title>PixelShirt Preview</title>" +
      "<style>" +
      "body{margin:0;background:#111;display:flex;justify-content:center;align-items:center;min-height:100vh;font-family:system-ui;}" +
      ".wrap{width:min(900px,95vw);padding:18px;}" +
      ".stage{position:relative;width:100%;aspect-ratio:4/5;background:#222;border-radius:18px;display:flex;justify-content:center;align-items:center;}" +
      "svg{width:86%;height:auto;}" +
      ".overlay{position:absolute;width:32%;left:50%;top:44%;transform:translate(-50%,-50%);" +
      "image-rendering:pixelated;image-rendering:crisp-edges;border-radius:6px;box-shadow:0 8px 20px rgba(0,0,0,0.25);}" +
      ".hint{color:#bbb;font-size:13px;margin-top:10px;text-align:center;}" +
      "</style>" +
      "</head>" +
      "<body>" +
      '<div class="wrap">' +
      '<div class="stage">' +
      '<svg viewBox="0 0 400 500" xmlns="http://www.w3.org/2000/svg" aria-label="shirt">' +
      '<path d="M120 60 L170 30 H230 L280 60 L340 105 L305 160 L280 145 V450 H120 V145 L95 160 L60 105 Z" fill="#f7f7f7" stroke="#ddd" stroke-width="6" />' +
      '<path d="M170 30 Q200 75 230 30" fill="none" stroke="#e0e0e0" stroke-width="10" />' +
      "</svg>" +
      '<img class="overlay" src="' +
      pixelDataUrl +
      '" alt="pixel art overlay" />' +
      "</div>" +
      '<div class="hint">Generic mockup preview (we can replace with your real shirt mockup later).</div>' +
      "</div>" +
      "</body>" +
      "</html>";
  
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
  

  // Canvas paint handlers
  function onMouseDown(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!grid) return;
    pushUndoSnapshot(grid);
    setIsPainting(true);
    paintCellAt(e.clientX, e.clientY);
  }

  function onMouseMove(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!isPainting) return;
    paintCellAt(e.clientX, e.clientY);
  }

  function stopPainting() {
    setIsPainting(false);
  }

  function onTouchStart(e: React.TouchEvent<HTMLCanvasElement>) {
    if (!grid) return;
    pushUndoSnapshot(grid);
    setIsPainting(true);
    const t = e.touches[0];
    if (t) paintCellAt(t.clientX, t.clientY);
  }

  function onTouchMove(e: React.TouchEvent<HTMLCanvasElement>) {
    if (!isPainting) return;
    const t = e.touches[0];
    if (t) paintCellAt(t.clientX, t.clientY);
  }

  function onTouchEnd() {
    setIsPainting(false);
  }

  // Legend by usage
  const legend = useMemo(() => {
    if (!grid) return [];
    return palette
      .map((p, i) => ({ ...p, count: grid.counts[i], i }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [grid, palette]);

  return (
    <div style={{ padding: 16, fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(320px, 420px) 1fr",
          gap: 18,
          alignItems: "start",
        }}
      >
        {/* LEFT PANEL */}
        <div
          style={{
            background: "#fff",
            border: "1px solid #eee",
            borderRadius: 16,
            padding: 14,
            boxShadow: "0 6px 18px rgba(0,0,0,0.05)",
          }}
        >
          <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 4 }}>
            PixelShirt Studio
          </div>
          <div style={{ fontSize: 13, color: "#555", marginBottom: 12 }}>
            Upload → choose a version → edit → download your pattern.
          </div>

          {/* Preset */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Grid preset</div>
            <select
              value={presetId}
              onChange={(e) => {
                setPresetId(e.target.value);
                resetAll();
              }}
              disabled={busy}
              style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
            >
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id} disabled={!p.enabled}>
                  {p.label}
                </option>
              ))}
            </select>
            <div style={{ marginTop: 6, fontSize: 12, color: "#666" }}>
              Palette locked to your Crayola marker pack (10 colors).
            </div>
          </div>

          {/* Pixel Art Mode */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Pixel Art Mode</div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setPixelArtMode("auto")}
                disabled={busy}
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  background: pixelArtMode !== "off" ? "#111" : "#f4f4f4",
                  color: pixelArtMode !== "off" ? "#fff" : "#111",
                  cursor: "pointer",
                }}
              >
                ON
              </button>

              <button
                type="button"
                onClick={() => setPixelArtMode("off")}
                disabled={busy}
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  background: pixelArtMode === "off" ? "#111" : "#f4f4f4",
                  color: pixelArtMode === "off" ? "#fff" : "#111",
                  cursor: "pointer",
                }}
              >
                OFF
              </button>

              <button
                type="button"
                onClick={() => setPixelArtMode("on")}
                disabled={busy}
                title="Forces crisp scaling even if detection fails"
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  background: pixelArtMode === "on" ? "#111" : "#f4f4f4",
                  color: pixelArtMode === "on" ? "#fff" : "#111",
                  cursor: "pointer",
                }}
              >
                Force ON
              </button>
            </div>

            <div style={{ marginTop: 6, fontSize: 12, color: "#666" }}>
              After changing Pixel Art Mode, click <b>Rebuild Pattern</b> to re-process your image.
            </div>
          </div>

          {/* Upload */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Upload an image</div>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              disabled={busy}
              style={{ width: "100%" }}
            />
            {fileName ? (
              <div style={{ marginTop: 6, fontSize: 12, color: "#555" }}>
                Loaded: <b>{fileName}</b>
              </div>
            ) : (
              <div style={{ marginTop: 6, fontSize: 12, color: "#777" }}>
                Tip: logos + pixel art work best.
              </div>
            )}
          </div>

          {/* Variants */}
          {variants.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Choose an interpretation</div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {VARIANT_LABELS.map((name, i) => (
                  <button
                    key={name}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const v = variants[i];
                      if (!v) return;
                      setVariantIndex(i);
                      setHistory([]);
                      setGrid(v);
                      drawPatternToCanvas(v);
                    }}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: "1px solid #ddd",
                      background: i === variantIndex ? "#111" : "#f4f4f4",
                      color: i === variantIndex ? "#fff" : "#111",
                      cursor: "pointer",
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 6, fontSize: 12, color: "#666" }}>
                You can edit any version after choosing it.
              </div>
            </div>
          )}

          {/* Pixel art detected */}
          {grid?.meta && (
            <div style={{ marginBottom: 12, fontSize: 12, color: "#333" }}>
              {grid.meta.pixelArtDetected ? (
                <span>
                  ✅ Pixel art detected: <b>{grid.meta.detectedW}×{grid.meta.detectedH}</b>
                </span>
              ) : (
                <span>🖼️ Treated like a photo (pixel art not detected)</span>
              )}
            </div>
          )}

          {/* Palette */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>
              Edit colors (click + drag)
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {palette.map((p, i) => {
                const [r, g, b] = p.rgb;
                const active = i === activeColorIdx;

                return (
                  <button
                    key={p.name}
                    type="button"
                    disabled={busy}
                    onClick={() => setActiveColorIdx(i)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 10,
                      border: "1px solid #ddd",
                      background: active ? "#111" : "#f4f4f4",
                      color: active ? "#fff" : "#111",
                      cursor: "pointer",
                    }}
                    title={p.name}
                  >
                    <span
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: 4,
                        border: "1px solid #ddd",
                        background: `rgb(${r},${g},${b})`,
                        display: "inline-block",
                      }}
                    />
                    <span style={{ fontSize: 12 }}>{p.name}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                disabled={!grid || history.length === 0 || busy}
                onClick={undo}
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  background: "#f4f4f4",
                  cursor: "pointer",
                }}
              >
                Undo
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const whiteIdx = palette.findIndex((p) => p.name === "White");
                  if (whiteIdx >= 0) setActiveColorIdx(whiteIdx);
                }}
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid #ddd",
                  background: "#f4f4f4",
                  cursor: "pointer",
                }}
              >
                Eraser (White)
              </button>
            </div>
          </div>

          {/* Replace color everywhere */}
          {grid && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>
                Replace color everywhere
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <select
                  value={swapFrom}
                  onChange={(e) => setSwapFrom(Number(e.target.value))}
                  style={{ padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
                >
                  {palette.map((p, i) => (
                    <option key={p.name} value={i}>
                      Replace: {p.name}
                    </option>
                  ))}
                </select>

                <select
                  value={swapTo}
                  onChange={(e) => setSwapTo(Number(e.target.value))}
                  style={{ padding: 10, borderRadius: 10, border: "1px solid #ddd" }}
                >
                  {palette.map((p, i) => (
                    <option key={p.name} value={i}>
                      With: {p.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => replaceColorEverywhere(swapFrom, swapTo)}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: "1px solid #ddd",
                    background: "#111",
                    color: "#fff",
                    cursor: "pointer",
                  }}
                >
                  Apply
                </button>
              </div>

              <div style={{ marginTop: 6, fontSize: 12, color: "#666" }}>
                Examples: Yellow → Red, Grey → Black, White → Blue.
              </div>
            </div>
          )}

          {/* Actions */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              disabled={!grid || busy}
              onClick={downloadPNG}
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #ddd",
                background: "#111",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              Download Pattern PNG
            </button>

            <button
              type="button"
              disabled={!grid || busy}
              onClick={openGenericShirtPreview}
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #ddd",
                background: "#f4f4f4",
                cursor: "pointer",
              }}
            >
              Shirt Preview
            </button>

            <button
              type="button"
              disabled={!lastFile || busy}
              onClick={async () => {
                if (!lastFile) return;
                await buildFromFile(lastFile);
              }}
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #ddd",
                background: "#f4f4f4",
                cursor: "pointer",
              }}
              title="Re-process image with current Pixel Art Mode"
            >
              Rebuild Pattern
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={resetAll}
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                border: "1px solid #ddd",
                background: "#f4f4f4",
                cursor: "pointer",
              }}
            >
              Reset
            </button>
          </div>

          {busy && (
            <div style={{ marginTop: 10, fontSize: 12, color: "#444" }}>
              Processing… please wait.
            </div>
          )}
        </div>

        {/* RIGHT PANEL */}
        <div
          style={{
            background: "#fff",
            border: "1px solid #eee",
            borderRadius: 16,
            padding: 14,
            boxShadow: "0 6px 18px rgba(0,0,0,0.05)",
            overflow: "auto",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>Pattern Canvas</div>
            <div style={{ fontSize: 12, color: "#666" }}>
              Click + drag to paint squares
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <canvas
              ref={canvasRef}
              style={{
                width: "100%",
                maxWidth: 980,
                borderRadius: 12,
                border: "1px solid #eee",
                background: "#fff",
                touchAction: "none",
              }}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={stopPainting}
              onMouseLeave={stopPainting}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
            />
          </div>

          {/* Legend */}
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>
              Color Legend
            </div>

            {!grid ? (
              <div style={{ fontSize: 12, color: "#666" }}>
                Upload an image to generate a pattern.
              </div>
            ) : (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {legend.map((item) => {
                  const [r, g, b] = item.rgb;
                  return (
                    <div
                      key={item.name}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "8px 10px",
                        border: "1px solid #eee",
                        borderRadius: 12,
                        background: "#fafafa",
                      }}
                    >
                      <span
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: 4,
                          border: "1px solid #ddd",
                          background: `rgb(${r},${g},${b})`,
                          display: "inline-block",
                        }}
                      />
                      <div style={{ fontSize: 12 }}>
                        <div style={{ fontWeight: 700 }}>{item.name}</div>
                        <div style={{ color: "#666" }}>{item.count} squares</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
