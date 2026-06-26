import React, { useState, useRef, useEffect, useCallback } from "react";
import * as ReactDOMClient from "react-dom/client";

const DEFAULT_CATEGORIES = [
  "Minister News / Activities",
  "Department News (Prohibition & Excise)",
  "District Issues",
  "District Activities",
  "Events",
];

const STORAGE_KEY = "clipping_scanner_session_v5";
const NEWSPAPERS_KEY = "clipping_scanner_newspapers_v5";
const CATEGORIES_KEY = "clipping_scanner_categories_v5";
const DISTRICTS_KEY = "clipping_scanner_districts_v5";
const ACTIVE_DISTRICT_KEY = "clipping_scanner_active_district_v5";
const HISTORY_KEY = "clipping_scanner_history_v5";
const MAX_HISTORY = 10;
const MAX_PAGE_PICKS = 50;

const JSPDF_CDN = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
const HTML2CANVAS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const TAMIL_FONT_URL = "https://cdn.jsdelivr.net/gh/openmaptiles/fonts@master/noto-sans/NotoSansTamil-Regular.ttf";
const TAMIL_FONT_NAME = "NotoSansTamil";

function todayStr() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Produces: "Dated: Jun 25, 2026, Thu, Morning"
function formatReportDate(dateStr, edition) {
  if (!dateStr) return `Dated: --, ${edition || "Morning"}`;
  const d = new Date(dateStr + "T00:00:00");
  const mon = MONTHS_SHORT[d.getMonth()];
  const day = String(d.getDate()).padStart(2, "0");
  const year = d.getFullYear();
  const dow = DAYS_SHORT[d.getDay()];
  return `Dated: ${mon} ${day}, ${year}, ${dow}, ${edition || "Morning"}`;
}

function formatTimestamp(iso) {
  const d = new Date(iso);
  const hh = d.getHours();
  const hh12 = hh % 12 === 0 ? 12 : hh % 12;
  const ampm = hh >= 12 ? "PM" : "AM";
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS_SHORT[d.getMonth()]}, ${hh12}:${mm} ${ampm}`;
}

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Strips a redundant "Page"/"Pg"/"P" or "#" prefix the user may have typed,
// so the stored value is always just the bare number/code (e.g. "1", "CC2").
function normalizePageValue(raw) {
  return raw
    .trim()
    .replace(/^(page|pg|p)\.?\s*/i, "")
    .replace(/^#\s*/, "")
    .trim();
}

function newEdition() {
  return {
    id: makeId("ed"),
    newspaper: "",
    date: todayStr(),
    timeOfDay: "Morning",
    images: [],
  };
}

// ---------- localStorage helpers ----------
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch (e) {
    return fallback;
  }
}

function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

function loadSession() {
  const parsed = loadJSON(STORAGE_KEY, null);
  if (!parsed || !Array.isArray(parsed.editions)) return null;
  return parsed;
}

function saveSession(session) {
  saveJSON(STORAGE_KEY, session);
}

function loadNewspapers() {
  return loadJSON(NEWSPAPERS_KEY, []);
}
function saveNewspapers(list) {
  saveJSON(NEWSPAPERS_KEY, list);
}

function loadCategories() {
  return loadJSON(CATEGORIES_KEY, DEFAULT_CATEGORIES.map((name) => ({ name, custom: false })));
}
function saveCategories(list) {
  saveJSON(CATEGORIES_KEY, list);
}

function loadDistricts() {
  return loadJSON(DISTRICTS_KEY, []);
}
function saveDistricts(list) {
  saveJSON(DISTRICTS_KEY, list);
}

function loadActiveDistrict() {
  return loadJSON(ACTIVE_DISTRICT_KEY, "");
}
function saveActiveDistrict(name) {
  saveJSON(ACTIVE_DISTRICT_KEY, name);
}

function loadHistory() {
  return loadJSON(HISTORY_KEY, []);
}
function saveHistory(list) {
  if (!saveJSON(HISTORY_KEY, list)) {
    const trimmed = list.slice(0, Math.max(0, list.length - 1));
    saveJSON(HISTORY_KEY, trimmed);
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load " + src));
    document.head.appendChild(script);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ---------- Icon helpers (inline SVG, no deps) ----------
const Icon = ({ name, size = 20, style }) => {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    style,
  };
  switch (name) {
    case "camera":
      return (
        <svg {...common}>
          <path d="M4 8.5h2.2l1.2-2h9.2l1.2 2H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z" />
          <circle cx="12" cy="13.5" r="3.5" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "trash":
      return (
        <svg {...common}>
          <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m1 0-.6 12.2A2 2 0 0 1 16.4 21H7.6a2 2 0 0 1-2-1.8L5 7" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M12 3v12m0 0-4-4m4 4 4-4M5 19h14" />
        </svg>
      );
    case "share":
      return (
        <svg {...common}>
          <circle cx="18" cy="5" r="2.5" />
          <circle cx="6" cy="12" r="2.5" />
          <circle cx="18" cy="19" r="2.5" />
          <path d="M8.2 10.7l7.6-4.4M8.2 13.3l7.6 4.4" />
        </svg>
      );
    case "x":
      return (
        <svg {...common}>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="M5 13l4 4L19 7" />
        </svg>
      );
    case "rotate":
      return (
        <svg {...common}>
          <path d="M3 12a9 9 0 1 0 3-6.7M3 3v5h5" />
        </svg>
      );
    case "image":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="M21 16.5l-5.5-5.5L3 20" />
        </svg>
      );
    case "newspaper":
      return (
        <svg {...common}>
          <path d="M5 4h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4Z" />
          <path d="M5 8H3v10a2 2 0 0 0 2 2h12" />
          <path d="M8 8h6M8 11.5h6M8 15h3" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </svg>
      );
    case "refresh":
      return (
        <svg {...common}>
          <path d="M4 4v6h6M20 20v-6h-6" />
          <path d="M5.1 15A8 8 0 0 0 19 9M18.9 9A8 8 0 0 0 5 15" />
        </svg>
      );
    case "stack":
      return (
        <svg {...common}>
          <path d="M12 3 3 8l9 5 9-5-9-5Z" />
          <path d="M3 13l9 5 9-5M3 18l9 5 9-5" />
        </svg>
      );
    case "edit":
      return (
        <svg {...common}>
          <path d="M4 20h4l10.5-10.5a2 2 0 0 0-2.83-2.83L5.2 17.2 4 20Z" />
        </svg>
      );
    case "back":
      return (
        <svg {...common}>
          <path d="M19 12H5m0 0 6-6m-6 6 6 6" />
        </svg>
      );
    case "spinner":
      return (
        <svg {...common} style={{ ...style, animation: "spin 0.9s linear infinite" }}>
          <path d="M12 3a9 9 0 1 0 9 9" />
        </svg>
      );
    case "history":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3.5 2" />
        </svg>
      );
    case "eye":
      return (
        <svg {...common}>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      );
    case "chevdown":
      return (
        <svg {...common}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      );
    default:
      return null;
  }
};

// ---------- Image processing: "scanned document" effect ----------
function applyScanEffect(sourceCanvas, mode) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  ctx.drawImage(sourceCanvas, 0, 0);

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const n = data.length;

  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < n; i += 4, p++) {
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  let lo = 255;
  let hi = 0;
  for (let p = 0; p < gray.length; p++) {
    if (gray[p] < lo) lo = gray[p];
    if (gray[p] > hi) hi = gray[p];
  }
  const sorted = Float64Array.from(gray).sort();
  const clipLo = sorted[Math.floor(sorted.length * 0.02)];
  const clipHi = sorted[Math.floor(sorted.length * 0.98)];
  lo = Math.max(lo, clipLo);
  hi = Math.min(hi, clipHi);
  if (hi - lo < 10) {
    lo = Math.max(0, lo - 20);
    hi = Math.min(255, hi + 20);
  }
  const range = Math.max(1, hi - lo);

  if (mode === "bw") {
    const threshold = lo + range * 0.56;
    for (let i = 0, p = 0; i < n; i += 4, p++) {
      const g = gray[p];
      const v = g > threshold ? 255 : 0;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
  } else {
    const gamma = 0.92;
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      let stretched = ((v - lo) / range) * 255;
      stretched = Math.max(0, Math.min(255, stretched));
      lut[v] = Math.pow(stretched / 255, gamma) * 255;
    }
    for (let i = 0; i < n; i += 4) {
      data[i] = lut[data[i]];
      data[i + 1] = lut[data[i + 1]];
      data[i + 2] = lut[data[i + 2]];
    }
  }

  ctx.putImageData(imageData, 0, 0);

  const sharpened = document.createElement("canvas");
  sharpened.width = w;
  sharpened.height = h;
  const sctx = sharpened.getContext("2d");
  sctx.filter = "contrast(1.06) saturate(" + (mode === "bw" ? "0" : "1.05") + ")";
  sctx.drawImage(out, 0, 0);

  return sharpened;
}

// ---------- Crop Screen (with scan-effect preview step) ----------
function CropScreen({ imageSrc, onCancel, onSave }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const imgRef = useRef(null);
  const [rotation, setRotation] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [crop, setCrop] = useState({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
  const [dragInfo, setDragInfo] = useState(null);
  const [displayDims, setDisplayDims] = useState({ w: 0, h: 0 });
  const [stage, setStage] = useState("crop");
  const [croppedCanvas, setCroppedCanvas] = useState(null);
  const [scanMode, setScanMode] = useState("color");
  const [finishPreviewUrl, setFinishPreviewUrl] = useState(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.src = imageSrc;
  }, [imageSrc]);

  useEffect(() => {
    if (!imgLoaded || !containerRef.current) return;
    const containerW = containerRef.current.clientWidth;
    const maxH = Math.min(window.innerHeight * 0.5, 480);
    const img = imgRef.current;
    const isSideways = rotation % 180 !== 0;
    const naturalW = isSideways ? img.naturalHeight : img.naturalWidth;
    const naturalH = isSideways ? img.naturalWidth : img.naturalHeight;
    let w = containerW;
    let h = (naturalH / naturalW) * w;
    if (h > maxH) {
      h = maxH;
      w = (naturalW / naturalH) * h;
    }
    setDisplayDims({ w, h });
  }, [imgLoaded, rotation]);

  const drawPreview = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgLoaded || displayDims.w === 0 || stage !== "crop") return;
    const img = imgRef.current;
    canvas.width = displayDims.w;
    canvas.height = displayDims.h;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    const isSideways = rotation % 180 !== 0;
    const drawW = isSideways ? displayDims.h : displayDims.w;
    const drawH = isSideways ? displayDims.w : displayDims.h;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    ctx.fillStyle = "rgba(0,0,0,0.5)";
    const cx = crop.x * canvas.width;
    const cy = crop.y * canvas.height;
    const cw = crop.w * canvas.width;
    const ch = crop.h * canvas.height;
    ctx.fillRect(0, 0, canvas.width, cy);
    ctx.fillRect(0, cy + ch, canvas.width, canvas.height - cy - ch);
    ctx.fillRect(0, cy, cx, ch);
    ctx.fillRect(cx + cw, cy, canvas.width - cx - cw, ch);

    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 2;
    ctx.strokeRect(cx, cy, cw, ch);

    const handleSize = 18;
    ctx.fillStyle = "#2563eb";
    const corners = [
      [cx, cy],
      [cx + cw, cy],
      [cx, cy + ch],
      [cx + cw, cy + ch],
    ];
    corners.forEach(([hx, hy]) => {
      ctx.fillRect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
    });
  }, [imgLoaded, displayDims, rotation, crop, stage]);

  useEffect(() => {
    drawPreview();
  }, [drawPreview]);

  const getPointerPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    };
  };

  const hitTestHandle = (pos) => {
    const tol = 0.045;
    const handles = {
      tl: { x: crop.x, y: crop.y },
      tr: { x: crop.x + crop.w, y: crop.y },
      bl: { x: crop.x, y: crop.y + crop.h },
      br: { x: crop.x + crop.w, y: crop.y + crop.h },
    };
    for (const [key, h] of Object.entries(handles)) {
      if (Math.abs(pos.x - h.x) < tol && Math.abs(pos.y - h.y) < tol) return key;
    }
    if (pos.x > crop.x && pos.x < crop.x + crop.w && pos.y > crop.y && pos.y < crop.y + crop.h) {
      return "move";
    }
    return null;
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    const pos = getPointerPos(e);
    const handle = hitTestHandle(pos);
    if (handle) setDragInfo({ handle, startPos: pos, startCrop: { ...crop } });
  };

  const handlePointerMove = (e) => {
    if (!dragInfo) return;
    e.preventDefault();
    const pos = getPointerPos(e);
    const dx = pos.x - dragInfo.startPos.x;
    const dy = pos.y - dragInfo.startPos.y;
    let { x, y, w, h } = dragInfo.startCrop;
    const minSize = 0.08;

    if (dragInfo.handle === "move") {
      x = Math.min(Math.max(0, x + dx), 1 - w);
      y = Math.min(Math.max(0, y + dy), 1 - h);
    } else {
      if (dragInfo.handle === "tl") {
        const newX = Math.min(Math.max(0, x + dx), x + w - minSize);
        const newY = Math.min(Math.max(0, y + dy), y + h - minSize);
        w = w + (x - newX);
        h = h + (y - newY);
        x = newX;
        y = newY;
      } else if (dragInfo.handle === "tr") {
        const newY = Math.min(Math.max(0, y + dy), y + h - minSize);
        w = Math.min(Math.max(minSize, w + dx), 1 - x);
        h = h + (y - newY);
        y = newY;
      } else if (dragInfo.handle === "bl") {
        const newX = Math.min(Math.max(0, x + dx), x + w - minSize);
        w = w + (x - newX);
        x = newX;
        h = Math.min(Math.max(minSize, h + dy), 1 - y);
      } else if (dragInfo.handle === "br") {
        w = Math.min(Math.max(minSize, w + dx), 1 - x);
        h = Math.min(Math.max(minSize, h + dy), 1 - y);
      }
    }
    setCrop({ x, y, w, h });
  };

  const handlePointerUp = () => setDragInfo(null);
  const resetCrop = () => setCrop({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });

  const performCrop = () => {
    const img = imgRef.current;
    const isSideways = rotation % 180 !== 0;
    const fullW = isSideways ? img.naturalHeight : img.naturalWidth;
    const fullH = isSideways ? img.naturalWidth : img.naturalHeight;

    const rotCanvas = document.createElement("canvas");
    rotCanvas.width = fullW;
    rotCanvas.height = fullH;
    const rctx = rotCanvas.getContext("2d");
    rctx.save();
    rctx.translate(fullW / 2, fullH / 2);
    rctx.rotate((rotation * Math.PI) / 180);
    rctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    rctx.restore();

    const sx = crop.x * fullW;
    const sy = crop.y * fullH;
    const sw = crop.w * fullW;
    const sh = crop.h * fullH;

    const outCanvas = document.createElement("canvas");
    const maxDim = 1800;
    let outW = sw;
    let outH = sh;
    if (outW > maxDim || outH > maxDim) {
      const scale = maxDim / Math.max(outW, outH);
      outW *= scale;
      outH *= scale;
    }
    outCanvas.width = outW;
    outCanvas.height = outH;
    const octx = outCanvas.getContext("2d");
    octx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

    setCroppedCanvas(outCanvas);
    setStage("finish");
  };

  useEffect(() => {
    if (stage !== "finish" || !croppedCanvas) return;
    const targetCanvas = scanMode === "none" ? croppedCanvas : applyScanEffect(croppedCanvas, scanMode);
    setFinishPreviewUrl(targetCanvas.toDataURL("image/jpeg", 0.9));
  }, [stage, croppedCanvas, scanMode]);

  const handleFinalSave = () => {
    const finalCanvas = scanMode === "none" ? croppedCanvas : applyScanEffect(croppedCanvas, scanMode);
    const dataUrl = finalCanvas.toDataURL("image/jpeg", 0.9);
    onSave(dataUrl);
  };

  if (stage === "finish") {
    return (
      <div style={styles.fullScreenOverlay}>
        <div style={styles.cropHeader}>
          <button style={styles.iconButton} onClick={() => setStage("crop")} aria-label="Back to crop">
            <Icon name="back" />
          </button>
          <span style={styles.cropTitle}>Scan style</span>
          <div style={{ width: 36 }} />
        </div>

        <div style={styles.cropCanvasWrap}>
          {finishPreviewUrl ? (
            <img
              src={finishPreviewUrl}
              alt="Preview"
              style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 6, boxShadow: "0 2px 12px rgba(0,0,0,0.4)" }}
            />
          ) : (
            <div style={{ color: "#999" }}>Rendering...</div>
          )}
        </div>

        <div style={styles.scanModeRow}>
          {[
            { key: "color", label: "Clean scan", desc: "Color, brightened" },
            { key: "bw", label: "B&W scan", desc: "High-contrast text" },
            { key: "none", label: "Original", desc: "No enhancement" },
          ].map((opt) => (
            <button
              key={opt.key}
              style={{ ...styles.scanModeBtn, ...(scanMode === opt.key ? styles.scanModeBtnActive : {}) }}
              onClick={() => setScanMode(opt.key)}
            >
              <div style={styles.scanModeLabel}>{opt.label}</div>
              <div style={styles.scanModeDesc}>{opt.desc}</div>
            </button>
          ))}
        </div>

        <div style={styles.cropFooter}>
          <button style={styles.secondaryButton} onClick={() => setStage("crop")}>
            Re-crop
          </button>
          <button style={styles.primaryButton} onClick={handleFinalSave}>
            <Icon name="check" size={18} /> Save image
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.fullScreenOverlay}>
      <div style={styles.cropHeader}>
        <button style={styles.iconButton} onClick={onCancel} aria-label="Cancel">
          <Icon name="x" />
        </button>
        <span style={styles.cropTitle}>Adjust crop</span>
        <button style={styles.iconButton} onClick={() => setRotation((r) => (r + 90) % 360)} aria-label="Rotate">
          <Icon name="rotate" />
        </button>
      </div>

      <div ref={containerRef} style={styles.cropCanvasWrap}>
        {!imgLoaded ? (
          <div style={{ padding: 40, textAlign: "center", color: "#888" }}>Loading image...</div>
        ) : (
          <canvas
            ref={canvasRef}
            style={{ touchAction: "none", maxWidth: "100%", borderRadius: 8 }}
            onMouseDown={handlePointerDown}
            onMouseMove={handlePointerMove}
            onMouseUp={handlePointerUp}
            onMouseLeave={handlePointerUp}
            onTouchStart={handlePointerDown}
            onTouchMove={handlePointerMove}
            onTouchEnd={handlePointerUp}
          />
        )}
      </div>

      <div style={styles.cropFooterHint}>Drag corners to crop &bull; Drag inside to move</div>

      <div style={styles.cropFooter}>
        <button style={styles.secondaryButton} onClick={resetCrop}>
          Reset
        </button>
        <button style={styles.primaryButton} onClick={performCrop}>
          Next <Icon name="check" size={18} />
        </button>
      </div>
    </div>
  );
}

// ---------- helpers for grouping ----------
function groupByCategory(images, categories) {
  const order = categories.map((c) => c.name);
  const present = Array.from(new Set(images.map((img) => img.category)));
  const ordered = [...order.filter((c) => present.includes(c)), ...present.filter((c) => !order.includes(c))];
  return ordered
    .map((cat) => ({ category: cat, items: images.filter((img) => img.category === cat) }))
    .filter((g) => g.items.length > 0);
}

function groupByPage(items) {
  const map = new Map();
  items.forEach((it) => {
    if (!map.has(it.page)) map.set(it.page, []);
    map.get(it.page).push(it);
  });
  return Array.from(map.entries());
}

// Loads the Tamil font as a real CSS @font-face in the document, so the
// off-screen report render (captured for the PDF) displays Tamil script
// correctly via the browser's own font engine — the same one already used
// successfully by the in-app preview.
let tamilFontFaceReadyPromise = null;
function ensureTamilFontFace() {
  if (!tamilFontFaceReadyPromise) {
    const fontFace = new FontFace(TAMIL_FONT_NAME, `url(${TAMIL_FONT_URL})`);
    tamilFontFaceReadyPromise = fontFace
      .load()
      .then((loaded) => {
        document.fonts.add(loaded);
        return document.fonts.ready;
      })
      .catch((err) => {
        console.error("[ensureTamilFontFace] failed to load Tamil font:", err);
        tamilFontFaceReadyPromise = null; // allow a retry on the next PDF generation
        throw err;
      });
  }
  return tamilFontFaceReadyPromise;
}

// ---------- PDF generation ----------
// Renders the exact same <ReportContent> component used for the in-app
// preview into a hidden, fixed-width (A4) off-screen container, captures it
// with html2canvas, then slices the resulting tall image into A4-page-sized
// chunks for the PDF. This guarantees the downloaded PDF always looks
// identical to the in-app preview — there is only one layout implementation
// now, not two that can drift apart — and it sidesteps every jsPDF
// font/text-rendering limitation entirely, since Tamil script is rendered
// by the real browser engine, not by jsPDF's font subsetter.
const A4_WIDTH_PX = 794; // ~210mm at 96dpi
const A4_HEIGHT_PX = 1123; // ~297mm at 96dpi
const PDF_CAPTURE_SCALE = 2; // render at 2x for crisp text/images in the output

async function buildPdfBlob(editions, categories) {
  await Promise.all([loadScript(JSPDF_CDN), loadScript(HTML2CANVAS_CDN), ensureTamilFontFace()]);
  const { jsPDF } = window.jspdf;
  const html2canvas = window.html2canvas;

  const nonEmpty = editions.filter((ed) => ed.images.length > 0);

  // Build the off-screen container and mount the real report component
  // into it via a temporary React root.
  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.top = "0";
  container.style.left = "-99999px";
  container.style.width = `${A4_WIDTH_PX}px`;
  container.style.background = "#ffffff";
  container.style.padding = "28px";
  container.style.boxSizing = "border-box";
  document.body.appendChild(container);

  const root = ReactDOMClient.createRoot(container);
  await new Promise((resolve) => {
    root.render(<ReportContent editions={editions} categories={categories} readOnly forPdfCapture />);
    // Let React commit and the browser paint/layout before measuring.
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });

  // Wait for every image in the report to finish loading before measuring
  // or capturing anything — an image that hasn't loaded yet has zero
  // height, which would throw off every position calculated below.
  const imgEls = Array.from(container.querySelectorAll("img"));
  await Promise.all(
    imgEls.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise((resolve) => {
            img.onload = resolve;
            img.onerror = resolve;
          })
    )
  );

  let blob;
  try {
    // ---- Measure every atomic unit's real position before rasterizing ----
    // Each [data-pdf-unit] element (a newspaper header bar, or a category
    // heading + its first image, or any later page-group + image under the
    // same category) must never be split across a page boundary. Reading
    // their actual top/bottom here — while still real DOM, not yet a flat
    // image — is what makes the page breaks content-aware instead of
    // landing at an arbitrary fixed pixel line.
    const containerTop = container.getBoundingClientRect().top;
    const unitEls = Array.from(container.querySelectorAll("[data-pdf-unit]"));
    const units = unitEls.map((el) => {
      const rect = el.getBoundingClientRect();
      return { top: rect.top - containerTop, bottom: rect.bottom - containerTop };
    });

    const canvas = await html2canvas(container, {
      scale: PDF_CAPTURE_SCALE,
      useCORS: true,
      backgroundColor: "#ffffff",
      windowWidth: A4_WIDTH_PX,
    });

    const doc = new jsPDF({ unit: "px", format: [A4_WIDTH_PX, A4_HEIGHT_PX] });
    const pageHeightCss = A4_HEIGHT_PX; // page height in the same CSS-pixel space as the measured units
    const totalHeightCss = canvas.height / PDF_CAPTURE_SCALE;

    // Walk through the document top to bottom, choosing each page's cut
    // point as the lowest unit boundary that still fits within one page's
    // height from the current page's start — never partway through a unit.
    const pageBreaksCss = []; // css-pixel y positions where a new page starts
    let pageStart = 0;
    while (pageStart < totalHeightCss - 1) {
      const pageLimit = pageStart + pageHeightCss;
      if (pageLimit >= totalHeightCss) break; // remaining content fits on this page

      // Find the unit boundary to break at: the bottom edge of the last
      // unit that fully fits before pageLimit. If a single unit is taller
      // than a full page (an unusually large image), fall back to a hard
      // cut at the page limit for that one unit only, rather than looping
      // forever.
      let bestBreak = null;
      for (const u of units) {
        if (u.top >= pageStart && u.bottom <= pageLimit && u.bottom > pageStart) {
          bestBreak = u.bottom;
        }
      }
      if (bestBreak === null || bestBreak <= pageStart) {
        bestBreak = pageLimit; // oversized single unit — hard cut as a last resort
      }
      pageBreaksCss.push(bestBreak);
      pageStart = bestBreak;
    }

    const pageStartsCss = [0, ...pageBreaksCss];

    for (let i = 0; i < pageStartsCss.length; i++) {
      if (i > 0) doc.addPage([A4_WIDTH_PX, A4_HEIGHT_PX]);

      const sliceTopCss = pageStartsCss[i];
      const sliceBottomCss = i + 1 < pageStartsCss.length ? pageStartsCss[i + 1] : totalHeightCss;
      const sliceHeightCss = sliceBottomCss - sliceTopCss;

      const sliceTopPx = Math.round(sliceTopCss * PDF_CAPTURE_SCALE);
      const sliceHeightPx = Math.round(sliceHeightCss * PDF_CAPTURE_SCALE);

      const sliceCanvas = document.createElement("canvas");
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = sliceHeightPx;
      const sctx = sliceCanvas.getContext("2d");
      sctx.fillStyle = "#ffffff";
      sctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      sctx.drawImage(canvas, 0, -sliceTopPx);

      const sliceDataUrl = sliceCanvas.toDataURL("image/jpeg", 0.92);
      doc.addImage(sliceDataUrl, "JPEG", 0, 0, A4_WIDTH_PX, sliceHeightCss);
    }

    if (nonEmpty.length === 0) {
      doc.setTextColor(120, 120, 120);
      doc.setFontSize(14);
      doc.text("No clippings added.", 20, 30);
    }

    blob = doc.output("blob");
  } finally {
    root.unmount();
    document.body.removeChild(container);
  }

  return blob;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function sanitizeFileNamePart(str) {
  return (str || "").replace(/[\\/:*?"<>|]/g, "").trim();
}

function pdfFileName(editions, district) {
  const datePart = todayStr();
  const districtPart = sanitizeFileNamePart(district);
  if (districtPart) {
    return `${districtPart} Media Reports-${datePart}.pdf`;
  }
  return `newspaper-clippings-${datePart}.pdf`;
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(",");
  const mime = header.match(/data:(.*);base64/)[1];
  const bytes = atob(base64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

// ---------- Report block (rendered inline / in preview / in history / for PDF capture) ----------
function ReportContent({ editions, categories, onEditImage, onDeleteImage, readOnly, forPdfCapture }) {
  const nonEmpty = editions.filter((ed) => ed.images.length > 0);

  if (nonEmpty.length === 0) {
    return (
      <div style={styles.emptyState}>
        <Icon name="image" size={32} style={{ opacity: 0.35, marginBottom: 8 }} />
        <div style={{ color: "#888", fontSize: 14 }}>
          No clippings yet. Fill in the form above and tap <strong>Scan article</strong>.
        </div>
      </div>
    );
  }

  return (
    <div>
      {nonEmpty.map((ed, edIdx) => {
        const grouped = groupByCategory(ed.images, categories);
        return (
          <div key={ed.id} style={{ marginBottom: edIdx < nonEmpty.length - 1 ? 28 : 0 }}>
            {grouped.map((g, gi) => {
              const pageGroups = groupByPage(g.items);
              return (
                <div key={gi} style={styles.reportCategoryBlock}>
                  {pageGroups.map(([page, items], pi) => {
                    // The newspaper header rides along with the very first
                    // category's very first page-group, so it can never be
                    // orphaned alone at the bottom of a page with its
                    // content pushed to the next one. The category heading
                    // likewise rides with only its own first page-group.
                    const isVeryFirstUnit = gi === 0 && pi === 0;
                    return (
                      <div key={pi} style={styles.reportPageBlock} data-pdf-unit={forPdfCapture ? "true" : undefined}>
                        {isVeryFirstUnit && (
                          <div style={styles.reportHeaderBar}>
                            <span style={styles.reportHeaderText}>{ed.newspaper || "Newspaper"}</span>
                            <span style={styles.reportHeaderSubText}>, &nbsp;{formatReportDate(ed.date, ed.timeOfDay)}</span>
                          </div>
                        )}
                        {pi === 0 && (
                          <div style={styles.reportCategoryTitle}>
                            <span style={styles.reportCategoryAccent} />
                            {g.category}
                          </div>
                        )}
                        <span style={styles.reportPagePill}>PAGE {page}</span>
                        <div style={styles.reportImagesRow}>
                          {items.map((it) => (
                            <div key={it.id} style={styles.reportImageWrap}>
                              <div style={styles.reportImageCard}>
                                <img src={it.dataUrl} alt={`${g.category} page ${page}`} style={styles.reportImage} />
                              </div>
                              {!readOnly && (
                                <div style={styles.reportImageActions}>
                                  <button style={styles.reportImageActionBtn} onClick={() => onEditImage(ed.id, it.id)}>
                                    <Icon name="edit" size={13} /> Edit
                                  </button>
                                  <button style={styles.reportImageActionBtnDanger} onClick={() => onDeleteImage(ed.id, it.id)}>
                                    <Icon name="trash" size={13} /> Remove
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function ConfirmModal({ title, body, confirmLabel, onCancel, onConfirm }) {
  return (
    <div style={styles.modalOverlay}>
      <div style={styles.modalCard}>
        <div style={styles.modalTitle}>{title}</div>
        <div style={styles.modalBody}>{body}</div>
        <div style={styles.modalActions}>
          <button style={styles.secondaryButton} onClick={onCancel}>
            Cancel
          </button>
          <button style={styles.dangerButton} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// Generic "manage a customizable list" sheet (used for both newspapers and categories)
function ManageListSheet({ title, placeholder, items, onAdd, onDelete, onClose }) {
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  const handleAdd = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (items.some((n) => n.name.toLowerCase() === trimmed.toLowerCase())) {
      setError("Already in the list");
      return;
    }
    onAdd(trimmed);
    setNewName("");
    setError("");
  };

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.sheetCard} onClick={(e) => e.stopPropagation()}>
        <div style={styles.sheetHandle} />
        <div style={styles.modalTitle}>{title}</div>

        <div style={styles.addNewspaperRow}>
          <input
            type="text"
            style={{ ...styles.input, flex: 1 }}
            placeholder={placeholder}
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              if (error) setError("");
            }}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <button style={styles.addNewspaperBtn} onClick={handleAdd} aria-label="Add">
            <Icon name="plus" size={18} />
          </button>
        </div>
        {error && <div style={styles.errorText}>{error}</div>}

        <div style={styles.newspaperListWrap}>
          {items.length === 0 ? (
            <div style={{ color: "#999", fontSize: 13, padding: "16px 4px", textAlign: "center" }}>
              Nothing added yet — type a name above and tap +
            </div>
          ) : (
            items.map((n) => (
              <div key={n.name} style={styles.newspaperListRow}>
                <span style={styles.newspaperListName}>{n.name}</span>
                <button
                  style={styles.thumbDeleteBtnStatic}
                  onClick={() => onDelete(n.name)}
                  aria-label={`Delete ${n.name}`}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))
          )}
        </div>

        <button style={styles.sheetCancelBtn} onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

// Bottom action sheet for editing an existing saved clipping
function EditImageSheet({ image, categories, onClose, onRecrop, onReplace, onUpdateMeta }) {
  const [cat, setCat] = useState(image.category);
  const [pg, setPg] = useState(image.page);

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.sheetCard} onClick={(e) => e.stopPropagation()}>
        <div style={styles.sheetHandle} />
        <div style={styles.modalTitle}>Edit clipping</div>

        <img src={image.dataUrl} alt="" style={styles.sheetThumb} />

        <div style={{ ...styles.fieldLabel, marginTop: 10 }}>Category</div>
        <select style={styles.select} value={cat} onChange={(e) => setCat(e.target.value)}>
          {categories.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>

        <div style={{ ...styles.fieldLabel, marginTop: 12 }}>Page number</div>
        <input type="text" style={styles.input} value={pg} onChange={(e) => setPg(e.target.value)} />

        <button style={styles.sheetPrimaryBtn} onClick={() => onUpdateMeta(cat, normalizePageValue(pg))}>
          <Icon name="check" size={17} /> Save changes
        </button>
        <button style={styles.sheetSecondaryBtn} onClick={onRecrop}>
          <Icon name="rotate" size={17} /> Re-crop / rotate this image
        </button>
        <button style={styles.sheetSecondaryBtn} onClick={onReplace}>
          <Icon name="camera" size={17} /> Replace with new photo
        </button>
        <button style={styles.sheetCancelBtn} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ---------- History screen ----------
function HistoryScreen({ history, categories, onBack, onLoadEditable, onDeleteEntry, onSharePdf, onDownloadPdf }) {
  const [viewing, setViewing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  if (viewing) {
    return (
      <div style={styles.appShell}>
        <div style={styles.topBar}>
          <button style={styles.iconButton} onClick={() => setViewing(null)} aria-label="Back">
            <Icon name="back" />
          </button>
          <span style={styles.topBarTitle}>
            {formatTimestamp(viewing.createdAt)}
            {viewing.district ? ` · ${viewing.district}` : ""}
          </span>
          <div style={{ width: 36 }} />
        </div>
        <div style={styles.previewScroll}>
          <div style={styles.reportRoot}>
            <ReportContent editions={viewing.editions} categories={categories} readOnly />
          </div>
        </div>
        <div style={styles.previewBottomBar}>
          <div style={{ display: "flex", gap: 10 }}>
            <button style={{ ...styles.secondaryButton, flex: 1 }} onClick={() => onDownloadPdf(viewing)}>
              <Icon name="download" size={16} /> Download
            </button>
            <button style={{ ...styles.primaryButton, flex: 1.4 }} onClick={() => onSharePdf(viewing)}>
              <Icon name="share" size={16} /> Share
            </button>
          </div>
          <button style={{ ...styles.sheetSecondaryBtn, marginTop: 10 }} onClick={() => onLoadEditable(viewing)}>
            <Icon name="edit" size={16} /> Load as editable session
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.appShell}>
      <div style={styles.topBar}>
        <button style={styles.iconButton} onClick={onBack} aria-label="Back">
          <Icon name="back" />
        </button>
        <span style={styles.topBarTitle}>Report history</span>
        <div style={{ width: 36 }} />
      </div>
      <div style={styles.scrollArea}>
        {history.length === 0 ? (
          <div style={styles.emptyState}>
            <Icon name="history" size={32} style={{ opacity: 0.35, marginBottom: 8 }} />
            <div style={{ color: "#888", fontSize: 14 }}>
              No reports generated yet. Once you generate a PDF, it'll appear here (last {MAX_HISTORY} kept).
            </div>
          </div>
        ) : (
          history.map((entry, idx) => {
            const editionsWithContent = entry.editions.filter((ed) => ed.images.length > 0);
            const totalImgs = editionsWithContent.reduce((s, ed) => s + ed.images.length, 0);
            const names = editionsWithContent.map((ed) => ed.newspaper || "Untitled").join(", ");
            const isLatest = idx === 0;
            return (
              <div key={entry.id} style={{ ...styles.historyCard, ...(isLatest ? styles.historyCardLatest : {}) }}>
                <div style={{ flex: 1 }} onClick={() => setViewing(entry)}>
                  <div style={styles.historyCardTitleRow}>
                    <span style={styles.historyCardTitle}>{names || "Untitled report"}</span>
                    {isLatest && <span style={styles.latestBadge}>LATEST</span>}
                  </div>
                  {entry.district && <div style={styles.historyCardDistrict}>{entry.district} district</div>}
                  <div style={styles.historyCardSub}>
                    {formatTimestamp(entry.createdAt)} &middot; {editionsWithContent.length} newspaper
                    {editionsWithContent.length === 1 ? "" : "s"} &middot; {totalImgs} clipping
                    {totalImgs === 1 ? "" : "s"}
                  </div>
                </div>
                <button style={styles.thumbDeleteBtnStatic} onClick={() => setConfirmDelete(entry.id)} aria-label="Delete report">
                  <Icon name="trash" size={16} />
                </button>
              </div>
            );
          })
        )}
        <div style={{ height: 30 }} />
      </div>

      {confirmDelete && (
        <ConfirmModal
          title="Delete this report?"
          body="This removes it from history. Images still in your active session are not affected."
          confirmLabel="Delete"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            onDeleteEntry(confirmDelete);
            setConfirmDelete(null);
          }}
        />
      )}
    </div>
  );
}

// ---------- Preview screen ----------
function PreviewScreen({ editions, categories, onBack, onGenerate, onDownload, pdfBusy }) {
  return (
    <div style={styles.appShell}>
      <div style={styles.topBar}>
        <button style={styles.iconButton} onClick={onBack} aria-label="Back">
          <Icon name="back" />
        </button>
        <span style={styles.topBarTitle}>Preview report</span>
        <div style={{ width: 36 }} />
      </div>
      <div style={styles.previewScroll}>
        <div style={styles.reportRoot}>
          <ReportContent editions={editions} categories={categories} readOnly />
        </div>
      </div>
      <div style={styles.previewBottomBar}>
        <div style={{ display: "flex", gap: 10 }}>
          <button
            style={{ ...styles.secondaryButton, flex: 1, ...(pdfBusy ? styles.bottomIconBtnDisabled : {}) }}
            onClick={() => !pdfBusy && onDownload()}
            disabled={pdfBusy}
          >
            <Icon name="download" size={16} /> Download PDF
          </button>
          <button
            style={{ ...styles.primaryButton, flex: 1.4, ...(pdfBusy ? styles.bottomIconBtnDisabled : {}) }}
            onClick={() => !pdfBusy && onGenerate()}
            disabled={pdfBusy}
          >
            <Icon name={pdfBusy ? "spinner" : "share"} size={16} /> {pdfBusy ? "Working..." : "Generate & Share"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Main App ----------
export default function App() {
  const [editions, setEditions] = useState([newEdition()]);
  const [activeEditionId, setActiveEditionId] = useState(null);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES.map((n) => ({ name: n, custom: false })));
  const [category, setCategory] = useState("");
  const [page, setPage] = useState("");
  const [cropTarget, setCropTarget] = useState(null);
  const [toast, setToast] = useState(null);
  const [confirmClear, setConfirmClear] = useState(null);
  const [pageError, setPageError] = useState("");
  const [editingImage, setEditingImage] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [newspapers, setNewspapers] = useState([]);
  const [manageNewspapersOpen, setManageNewspapersOpen] = useState(false);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [districts, setDistricts] = useState([]);
  const [district, setDistrict] = useState("");
  const [manageDistrictsOpen, setManageDistrictsOpen] = useState(false);
  const [history, setHistory] = useState([]);
  const [view, setView] = useState("main"); // main | history | preview

  const fileInputRef = useRef(null);
  const replaceFileInputRef = useRef(null);

  useEffect(() => {
    const saved = loadSession();
    if (saved && saved.editions.length > 0) {
      setEditions(saved.editions);
      setActiveEditionId(saved.activeEditionId || saved.editions[0].id);
    } else {
      const ed = newEdition();
      setEditions([ed]);
      setActiveEditionId(ed.id);
    }
    const loadedCats = loadCategories();
    setCategories(loadedCats);
    if (loadedCats.length > 0) setCategory(loadedCats[0].name);
    setNewspapers(loadNewspapers());
    setDistricts(loadDistricts());
    setDistrict(loadActiveDistrict());
    setHistory(loadHistory());
  }, []);

  useEffect(() => {
    if (activeEditionId === null) return;
    saveSession({ editions, activeEditionId });
  }, [editions, activeEditionId]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const activeEdition = editions.find((ed) => ed.id === activeEditionId) || editions[0];

  const updateActiveEdition = (patch) => {
    setEditions((prev) => prev.map((ed) => (ed.id === activeEditionId ? { ...ed, ...patch } : ed)));
  };

  const handleNewFileSelected = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setCropTarget({ mode: "new", imageSrc: ev.target.result });
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleReplaceFileSelected = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCropTarget({
        mode: "replace",
        imageSrc: ev.target.result,
        editionId: editingImage.editionId,
        imageId: editingImage.image.id,
      });
      setEditingImage(null);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const openCamera = () => {
    if (!activeEdition.newspaper) {
      showToast("Select or add a newspaper name first");
      return;
    }
    if (!category) {
      showToast("Select or add a category first");
      return;
    }
    if (!page.trim()) {
      setPageError("Enter a page number before scanning");
      return;
    }
    setPageError("");
    fileInputRef.current && fileInputRef.current.click();
  };

  const handleCropSave = (dataUrl) => {
    if (cropTarget.mode === "new") {
      const newImage = {
        id: makeId("img"),
        category,
        page: normalizePageValue(page),
        dataUrl,
        createdAt: new Date().toISOString(),
      };
      setEditions((prev) =>
        prev.map((ed) => (ed.id === activeEditionId ? { ...ed, images: [...ed.images, newImage] } : ed))
      );
      showToast(`Saved — page ${normalizePageValue(page)}`);
    } else if (cropTarget.mode === "recrop" || cropTarget.mode === "replace") {
      setEditions((prev) =>
        prev.map((ed) =>
          ed.id === cropTarget.editionId
            ? { ...ed, images: ed.images.map((img) => (img.id === cropTarget.imageId ? { ...img, dataUrl } : img)) }
            : ed
        )
      );
      showToast("Clipping updated");
    }
    setCropTarget(null);
  };

  const handleCropCancel = () => setCropTarget(null);

  const deleteImage = (editionId, imageId) => {
    setEditions((prev) =>
      prev.map((ed) => (ed.id === editionId ? { ...ed, images: ed.images.filter((img) => img.id !== imageId) } : ed))
    );
  };

  const openEditSheet = (editionId, imageId) => {
    const ed = editions.find((e) => e.id === editionId);
    const img = ed.images.find((i) => i.id === imageId);
    setEditingImage({ editionId, image: img });
  };

  const handleRecrop = () => {
    setCropTarget({
      mode: "recrop",
      imageSrc: editingImage.image.dataUrl,
      editionId: editingImage.editionId,
      imageId: editingImage.image.id,
    });
    setEditingImage(null);
  };

  const handleReplaceClick = () => {
    replaceFileInputRef.current && replaceFileInputRef.current.click();
  };

  const handleUpdateMeta = (newCat, newPage) => {
    setEditions((prev) =>
      prev.map((ed) =>
        ed.id === editingImage.editionId
          ? {
              ...ed,
              images: ed.images.map((img) =>
                img.id === editingImage.image.id ? { ...img, category: newCat, page: newPage } : img
              ),
            }
          : ed
      )
    );
    setEditingImage(null);
    showToast("Clipping updated");
  };

  const addNewEdition = () => {
    const ed = newEdition();
    setEditions((prev) => [...prev, ed]);
    setActiveEditionId(ed.id);
    showToast("New newspaper added — scroll up to fill its details");
  };

  const switchEdition = (id) => setActiveEditionId(id);

  const deleteEdition = (id) => {
    setEditions((prev) => {
      const remaining = prev.filter((ed) => ed.id !== id);
      if (remaining.length === 0) {
        const ed = newEdition();
        setActiveEditionId(ed.id);
        return [ed];
      }
      if (id === activeEditionId) setActiveEditionId(remaining[0].id);
      return remaining;
    });
    setConfirmClear(null);
    showToast("Newspaper removed");
  };

  const clearAllSessions = () => {
    const ed = newEdition();
    setEditions([ed]);
    setActiveEditionId(ed.id);
    setDistrict("");
    saveActiveDistrict("");
    setConfirmClear(null);
    showToast("Session cleared");
  };

  // Resets the entire working session to a blank state — used after a PDF
  // is generated/shared, since the record now lives in History instead.
  const resetToBlankSession = () => {
    const ed = newEdition();
    setEditions([ed]);
    setActiveEditionId(ed.id);
    setCategory(categories.length > 0 ? categories[0].name : "");
    setPage("");
  };

  // ---- Custom newspaper management ----
  const handleAddNewspaper = (name) => {
    const updated = [...newspapers, { name, custom: true }];
    setNewspapers(updated);
    saveNewspapers(updated);
    updateActiveEdition({ newspaper: name });
    showToast(`Added "${name}"`);
  };

  const handleDeleteNewspaper = (name) => {
    const updated = newspapers.filter((n) => n.name !== name);
    setNewspapers(updated);
    saveNewspapers(updated);
    if (activeEdition.newspaper === name) updateActiveEdition({ newspaper: "" });
    showToast(`Removed "${name}"`);
  };

  // ---- Custom category management ----
  const handleAddCategory = (name) => {
    const updated = [...categories, { name, custom: true }];
    setCategories(updated);
    saveCategories(updated);
    setCategory(name);
    showToast(`Added "${name}"`);
  };

  const handleDeleteCategory = (name) => {
    const updated = categories.filter((c) => c.name !== name);
    setCategories(updated);
    saveCategories(updated);
    if (category === name) setCategory(updated.length > 0 ? updated[0].name : "");
    showToast(`Removed "${name}"`);
  };

  // ---- Custom district management (session-wide, persisted permanently) ----
  const handleAddDistrict = (name) => {
    const updated = [...districts, { name, custom: true }];
    setDistricts(updated);
    saveDistricts(updated);
    setDistrict(name);
    saveActiveDistrict(name);
    showToast(`Added "${name}"`);
  };

  const handleDeleteDistrict = (name) => {
    const updated = districts.filter((d) => d.name !== name);
    setDistricts(updated);
    saveDistricts(updated);
    if (district === name) {
      setDistrict("");
      saveActiveDistrict("");
    }
    showToast(`Removed "${name}"`);
  };

  const handleSelectDistrict = (name) => {
    setDistrict(name);
    saveActiveDistrict(name);
  };

  // ---- History management ----
  const addToHistory = async (blob) => {
    try {
      const pdfDataUrl = await blobToDataUrl(blob);
      const entry = {
        id: makeId("hist"),
        createdAt: new Date().toISOString(),
        editions: JSON.parse(JSON.stringify(editions)),
        district,
        pdfDataUrl,
      };
      const updated = [entry, ...history].slice(0, MAX_HISTORY);
      setHistory(updated);
      saveHistory(updated);
    } catch (err) {
      console.error("Could not add to history", err);
    }
  };

  const handleLoadHistoryEditable = (entry) => {
    const restoredEditions = JSON.parse(JSON.stringify(entry.editions)).map((ed) => ({ ...ed, id: makeId("ed") }));
    setEditions(restoredEditions);
    setActiveEditionId(restoredEditions[0].id);
    if (entry.district) {
      setDistrict(entry.district);
      saveActiveDistrict(entry.district);
    }
    setView("main");
    showToast("Report loaded — now editable");
  };

  const handleDeleteHistoryEntry = (id) => {
    const updated = history.filter((h) => h.id !== id);
    setHistory(updated);
    saveHistory(updated);
  };

  const handleShareHistoryPdf = async (entry) => {
    try {
      const blob = dataUrlToBlob(entry.pdfDataUrl);
      const fileName = pdfFileName(entry.editions, entry.district);
      const file = new File([blob], fileName, { type: "application/pdf" });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Newspaper clipping report" });
      } else {
        downloadBlob(blob, fileName);
      }
    } catch (err) {
      if (err && err.name !== "AbortError") showToast("Could not share this report");
    }
  };

  const handleDownloadHistoryPdf = (entry) => {
    const blob = dataUrlToBlob(entry.pdfDataUrl);
    downloadBlob(blob, pdfFileName(entry.editions, entry.district));
  };

  // ---- PDF generation (active session) ----
  const handleGeneratePdf = async () => {
    setPdfBusy(true);
    try {
      const blob = await buildPdfBlob(editions, categories);
      const fileName = pdfFileName(editions, district);
      const file = new File([blob], fileName, { type: "application/pdf" });

      await addToHistory(blob);

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Newspaper clipping report" });
          showToast("Shared — session cleared");
        } catch (shareErr) {
          if (shareErr && shareErr.name !== "AbortError") {
            downloadBlob(blob, fileName);
            showToast("Downloaded — session cleared");
          } else {
            setPdfBusy(false);
            return;
          }
        }
      } else {
        downloadBlob(blob, fileName);
        showToast("Downloaded — session cleared");
      }
      resetToBlankSession();
      setView("main");
    } catch (err) {
      console.error(err);
      showToast("Could not generate PDF. Please try again.");
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      const blob = await buildPdfBlob(editions, categories);
      await addToHistory(blob);
      downloadBlob(blob, pdfFileName(editions, district));
      showToast("Downloaded — session cleared");
      resetToBlankSession();
      setView("main");
    } catch (err) {
      console.error(err);
      showToast("Could not generate PDF. Please try again.");
    } finally {
      setPdfBusy(false);
    }
  };

  if (cropTarget) {
    return <CropScreen imageSrc={cropTarget.imageSrc} onCancel={handleCropCancel} onSave={handleCropSave} />;
  }

  const totalImagesAll = editions.reduce((sum, ed) => sum + ed.images.length, 0);
  const editionsWithContent = editions.filter((ed) => ed.images.length > 0).length;

  if (view === "history") {
    return (
      <HistoryScreen
        history={history}
        categories={categories}
        onBack={() => setView("main")}
        onLoadEditable={handleLoadHistoryEditable}
        onDeleteEntry={handleDeleteHistoryEntry}
        onSharePdf={handleShareHistoryPdf}
        onDownloadPdf={handleDownloadHistoryPdf}
      />
    );
  }

  if (view === "preview") {
    return (
      <PreviewScreen
        editions={editions}
        categories={categories}
        onBack={() => setView("main")}
        onGenerate={handleGeneratePdf}
        onDownload={handleDownloadPdf}
        pdfBusy={pdfBusy}
      />
    );
  }

  const pageNumberOptions = Array.from({ length: MAX_PAGE_PICKS }, (_, i) => String(i + 1));

  return (
    <div style={styles.appShell}>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>

      <input ref={fileInputRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={handleNewFileSelected} />
      <input ref={replaceFileInputRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={handleReplaceFileSelected} />

      <div style={styles.topBar}>
        <div style={styles.topBarTitleRow}>
          <Icon name="newspaper" size={22} />
          <span style={styles.topBarTitle}>Clipping scanner</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {totalImagesAll > 0 && <span style={styles.countBadge}>{totalImagesAll} saved</span>}
          <button style={styles.iconButton} onClick={() => setView("history")} aria-label="History">
            <Icon name="history" size={18} />
          </button>
        </div>
      </div>

      <div style={styles.scrollArea}>
        <div style={styles.card}>
          <div style={styles.cardHeaderRow}>
            <div style={styles.fieldLabel}>
              <Icon name="newspaper" size={15} style={{ marginRight: 6, verticalAlign: "-2px" }} />
              District
            </div>
            <button style={styles.manageLink} onClick={() => setManageDistrictsOpen(true)}>
              <Icon name="settings" size={13} style={{ marginRight: 4, verticalAlign: "-2px" }} />
              Manage list
            </button>
          </div>
          {districts.length === 0 ? (
            <button style={styles.emptyDropdownPrompt} onClick={() => setManageDistrictsOpen(true)}>
              <Icon name="plus" size={15} /> Add your first district
            </button>
          ) : (
            <select style={styles.select} value={district} onChange={(e) => handleSelectDistrict(e.target.value)}>
              <option value="">Select district</option>
              {districts.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <div style={styles.dateLinePreview}>Applies to this whole session — used in the final report filename.</div>
        </div>

        {editions.length > 1 && (
          <div style={styles.editionStrip}>
            {editions.map((ed) => (
              <button
                key={ed.id}
                style={{ ...styles.editionChip, ...(ed.id === activeEditionId ? styles.editionChipActive : {}) }}
                onClick={() => switchEdition(ed.id)}
              >
                {ed.newspaper || "Untitled"}
                {ed.images.length > 0 && (
                  <span style={{ ...styles.editionChipCount, ...(ed.id === activeEditionId ? styles.editionChipCountActive : {}) }}>
                    {ed.images.length}
                  </span>
                )}
                <span
                  role="button"
                  aria-label="Remove newspaper"
                  style={styles.editionChipRemove}
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmClear(ed.id);
                  }}
                >
                  <Icon name="x" size={11} />
                </span>
              </button>
            ))}
            <button style={styles.editionChipAdd} onClick={addNewEdition} aria-label="Add newspaper">
              <Icon name="plus" size={16} />
            </button>
          </div>
        )}

        <div style={styles.card}>
          <div style={styles.cardHeaderRow}>
            <div style={styles.fieldLabel}>
              <Icon name="newspaper" size={15} style={{ marginRight: 6, verticalAlign: "-2px" }} />
              Newspaper name
            </div>
            <button style={styles.manageLink} onClick={() => setManageNewspapersOpen(true)}>
              <Icon name="settings" size={13} style={{ marginRight: 4, verticalAlign: "-2px" }} />
              Manage list
            </button>
          </div>
          {newspapers.length === 0 ? (
            <button style={styles.emptyDropdownPrompt} onClick={() => setManageNewspapersOpen(true)}>
              <Icon name="plus" size={15} /> Add your first newspaper name
            </button>
          ) : (
            <select style={styles.select} value={activeEdition.newspaper} onChange={(e) => updateActiveEdition({ newspaper: e.target.value })}>
              <option value="">Select newspaper</option>
              {newspapers.map((n) => (
                <option key={n.name} value={n.name}>
                  {n.name}
                </option>
              ))}
            </select>
          )}

          <div style={{ ...styles.fieldLabel, marginTop: 14 }}>
            <Icon name="calendar" size={15} style={{ marginRight: 6, verticalAlign: "-2px" }} />
            Date
          </div>
          <input type="date" style={styles.input} value={activeEdition.date} onChange={(e) => updateActiveEdition({ date: e.target.value })} />

          <div style={{ ...styles.fieldLabel, marginTop: 14 }}>Edition</div>
          <div style={styles.timeOfDayRow}>
            {["Morning", "Evening"].map((t) => (
              <button
                key={t}
                style={{ ...styles.timeOfDayBtn, ...(activeEdition.timeOfDay === t ? styles.timeOfDayBtnActive : {}) }}
                onClick={() => updateActiveEdition({ timeOfDay: t })}
              >
                {t}
              </button>
            ))}
          </div>

          <div style={styles.dateLinePreview}>{formatReportDate(activeEdition.date, activeEdition.timeOfDay)}</div>

          <button style={styles.addEditionLinkButton} onClick={addNewEdition}>
            <Icon name="plus" size={15} /> Add another newspaper to this session
          </button>
        </div>

        <div style={styles.card}>
          <div style={styles.cardHeaderRow}>
            <div style={styles.sectionTitle}>Add news</div>
            <button style={styles.manageLink} onClick={() => setManageCategoriesOpen(true)}>
              <Icon name="settings" size={13} style={{ marginRight: 4, verticalAlign: "-2px" }} />
              Manage list
            </button>
          </div>

          <div style={styles.fieldLabel}>Category</div>
          {categories.length === 0 ? (
            <button style={styles.emptyDropdownPrompt} onClick={() => setManageCategoriesOpen(true)}>
              <Icon name="plus" size={15} /> Add your first category
            </button>
          ) : (
            <select style={styles.select} value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <div style={{ ...styles.fieldLabel, marginTop: 14 }}>Page number</div>
          <div style={styles.pageRow}>
            <input
              type="text"
              style={{ ...styles.input, flex: 1 }}
              placeholder="e.g. 2, 4, 12, CC2"
              value={page}
              onChange={(e) => {
                setPage(e.target.value);
                if (pageError) setPageError("");
              }}
            />
            <select
              style={styles.pageQuickPick}
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  setPage(e.target.value);
                  if (pageError) setPageError("");
                }
              }}
            >
              <option value="">Pg #</option>
              {pageNumberOptions.map((n) => (
                <option key={n} value={n}>
                  Page {n}
                </option>
              ))}
            </select>
          </div>
          {pageError && <div style={styles.errorText}>{pageError}</div>}

          <button style={styles.scanButton} onClick={openCamera}>
            <Icon name="camera" size={22} /> Scan article
          </button>
        </div>

        <div style={styles.card}>
          <div style={styles.cardHeaderRow}>
            <div style={styles.sectionTitle}>
              Report ({totalImagesAll} clipping{totalImagesAll === 1 ? "" : "s"})
            </div>
            {totalImagesAll > 0 && (
              <button style={styles.manageLink} onClick={() => setView("preview")}>
                <Icon name="eye" size={13} style={{ marginRight: 4, verticalAlign: "-2px" }} />
                Preview
              </button>
            )}
          </div>
          <ReportContent editions={editions} categories={categories} onEditImage={openEditSheet} onDeleteImage={deleteImage} />
        </div>

        {editionsWithContent > 1 && (
          <div style={styles.summaryBanner}>
            <Icon name="stack" size={16} style={{ marginRight: 8, flexShrink: 0 }} />
            Final PDF will include {editionsWithContent} newspapers with {totalImagesAll} total clippings.
          </div>
        )}

        <div style={{ height: 100 }} />
      </div>

      <div style={styles.bottomBar}>
        <button style={styles.bottomIconBtn} onClick={() => setConfirmClear("all")}>
          <Icon name="refresh" size={18} />
          <span style={styles.bottomIconLabel}>Clear all</span>
        </button>
        <button
          style={{ ...styles.bottomIconBtn, ...(totalImagesAll === 0 ? styles.bottomIconBtnDisabled : {}) }}
          onClick={() => totalImagesAll > 0 && setView("preview")}
          disabled={totalImagesAll === 0}
        >
          <Icon name="eye" size={18} />
          <span style={styles.bottomIconLabel}>Preview</span>
        </button>
        <button
          style={{ ...styles.bottomPrimaryBtn, ...(totalImagesAll === 0 || pdfBusy ? styles.bottomIconBtnDisabled : {}) }}
          onClick={() => totalImagesAll > 0 && !pdfBusy && handleGeneratePdf()}
          disabled={totalImagesAll === 0 || pdfBusy}
        >
          <Icon name={pdfBusy ? "spinner" : "share"} size={18} />
          <span style={styles.bottomIconLabel}>{pdfBusy ? "Working..." : "Generate & Share"}</span>
        </button>
      </div>

      {toast && <div style={styles.toast}>{toast}</div>}

      {editingImage && (
        <EditImageSheet
          image={editingImage.image}
          categories={categories}
          onClose={() => setEditingImage(null)}
          onRecrop={handleRecrop}
          onReplace={handleReplaceClick}
          onUpdateMeta={handleUpdateMeta}
        />
      )}

      {manageNewspapersOpen && (
        <ManageListSheet
          title="Manage newspapers"
          placeholder="New newspaper name"
          items={newspapers}
          onAdd={handleAddNewspaper}
          onDelete={handleDeleteNewspaper}
          onClose={() => setManageNewspapersOpen(false)}
        />
      )}

      {manageCategoriesOpen && (
        <ManageListSheet
          title="Manage categories"
          placeholder="New category name"
          items={categories}
          onAdd={handleAddCategory}
          onDelete={handleDeleteCategory}
          onClose={() => setManageCategoriesOpen(false)}
        />
      )}

      {manageDistrictsOpen && (
        <ManageListSheet
          title="Manage districts"
          placeholder="New district name"
          items={districts}
          onAdd={handleAddDistrict}
          onDelete={handleDeleteDistrict}
          onClose={() => setManageDistrictsOpen(false)}
        />
      )}

      {confirmClear === "all" && (
        <ConfirmModal
          title="Clear entire session?"
          body={`This removes all ${editions.length} newspaper${editions.length === 1 ? "" : "s"} and ${totalImagesAll} saved clipping${
            totalImagesAll === 1 ? "" : "s"
          } from this device. This cannot be undone.`}
          confirmLabel="Clear everything"
          onCancel={() => setConfirmClear(null)}
          onConfirm={clearAllSessions}
        />
      )}

      {confirmClear && confirmClear !== "all" && (
        <ConfirmModal
          title="Remove this newspaper?"
          body="This removes the newspaper and all its clippings from this session. This cannot be undone."
          confirmLabel="Remove"
          onCancel={() => setConfirmClear(null)}
          onConfirm={() => deleteEdition(confirmClear)}
        />
      )}
    </div>
  );
}

// ---------- Styles ----------
const BLUE = "#1d4ed8";

const styles = {
  appShell: {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    maxWidth: 480,
    margin: "0 auto",
    background: "#f4f5f7",
    fontFamily: "-apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
    position: "relative",
    overflow: "hidden",
  },
  topBar: { background: BLUE, color: "#fff", padding: "14px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 },
  topBarTitleRow: { display: "flex", alignItems: "center", gap: 8 },
  topBarTitle: { fontSize: 17, fontWeight: 600, letterSpacing: 0.2 },
  countBadge: { background: "rgba(255,255,255,0.2)", borderRadius: 999, padding: "4px 10px", fontSize: 12, fontWeight: 600 },
  scrollArea: { flex: 1, overflowY: "auto", padding: "12px 12px 0", WebkitOverflowScrolling: "touch" },
  editionStrip: { display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, marginBottom: 12 },
  editionChip: {
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "8px 10px 8px 14px",
    borderRadius: 999,
    border: "1px solid #d8dadf",
    background: "#fff",
    color: "#444",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
  },
  editionChipActive: { background: BLUE, borderColor: BLUE, color: "#fff" },
  editionChipCount: { background: "#eef0f3", color: "#555", borderRadius: 999, padding: "1px 7px", fontSize: 11, fontWeight: 700 },
  editionChipCountActive: { background: "rgba(255,255,255,0.25)", color: "#fff" },
  editionChipRemove: { width: 18, height: 18, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.08)", marginLeft: 2 },
  editionChipAdd: { flexShrink: 0, width: 34, height: 34, borderRadius: "50%", border: "1px dashed #c3c6cc", background: "#fff", color: "#555", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" },
  card: { background: "#fff", borderRadius: 14, padding: 16, marginBottom: 12, boxShadow: "0 1px 3px rgba(0,0,0,0.06)", border: "1px solid #eceef1" },
  cardHeaderRow: { display: "flex", alignItems: "center", justifyContent: "space-between" },
  manageLink: { border: "none", background: "none", color: BLUE, fontSize: 12, fontWeight: 700, padding: 0, cursor: "pointer", display: "flex", alignItems: "center" },
  sectionTitle: { fontSize: 15, fontWeight: 700, color: "#1a1a1a", marginBottom: 12 },
  fieldLabel: { fontSize: 13, fontWeight: 600, color: "#555", marginBottom: 6 },
  select: { width: "100%", padding: "12px 12px", fontSize: 15, borderRadius: 10, border: "1px solid #d8dadf", background: "#fafbfc", color: "#1a1a1a", appearance: "none" },
  input: { width: "100%", padding: "12px 12px", fontSize: 15, borderRadius: 10, border: "1px solid #d8dadf", background: "#fafbfc", color: "#1a1a1a", boxSizing: "border-box" },
  errorText: { color: "#c0362c", fontSize: 12, marginTop: 6, fontWeight: 600 },
  emptyDropdownPrompt: {
    width: "100%",
    padding: "12px 0",
    fontSize: 14,
    fontWeight: 700,
    color: BLUE,
    background: "#eef2ff",
    border: "1px dashed #c7d2fe",
    borderRadius: 10,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    cursor: "pointer",
  },
  timeOfDayRow: { display: "flex", gap: 8 },
  timeOfDayBtn: { flex: 1, padding: "10px 0", borderRadius: 10, border: "1px solid #d8dadf", background: "#fafbfc", color: "#444", fontSize: 13, fontWeight: 700, cursor: "pointer" },
  timeOfDayBtnActive: { background: BLUE, borderColor: BLUE, color: "#fff" },
  dateLinePreview: { marginTop: 10, fontSize: 12, color: "#888", fontStyle: "italic" },
  pageRow: { display: "flex", gap: 8 },
  pageQuickPick: { width: 92, padding: "12px 6px", fontSize: 13, borderRadius: 10, border: "1px solid #d8dadf", background: "#fafbfc", color: "#444" },
  scanButton: {
    width: "100%",
    marginTop: 18,
    padding: "15px 0",
    fontSize: 16,
    fontWeight: 700,
    color: "#fff",
    background: BLUE,
    border: "none",
    borderRadius: 12,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    cursor: "pointer",
  },
  addEditionLinkButton: {
    width: "100%",
    marginTop: 14,
    padding: "10px 0",
    fontSize: 13,
    fontWeight: 700,
    color: BLUE,
    background: "#eef2ff",
    border: "1px dashed #c7d2fe",
    borderRadius: 10,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    cursor: "pointer",
  },
  emptyState: { textAlign: "center", padding: "24px 8px" },
  summaryBanner: { display: "flex", alignItems: "center", background: "#eef2ff", color: "#3344aa", border: "1px solid #c7d2fe", borderRadius: 12, padding: "12px 14px", fontSize: 13, fontWeight: 600, marginBottom: 12 },
  bottomBar: { display: "flex", gap: 8, padding: "10px 12px", background: "#fff", borderTop: "1px solid #e6e7ea", flexShrink: 0 },
  bottomIconBtn: { flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 3, padding: "8px 0", background: "#f4f5f7", border: "none", borderRadius: 10, color: "#333", fontSize: 11, fontWeight: 600, cursor: "pointer" },
  bottomPrimaryBtn: { flex: 1.4, display: "flex", flexDirection: "column", alignItems: "center", gap: 3, padding: "8px 0", background: BLUE, border: "none", borderRadius: 10, color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" },
  bottomIconBtnDisabled: { opacity: 0.4, cursor: "not-allowed" },
  bottomIconLabel: { fontSize: 11 },
  toast: {
    position: "absolute",
    bottom: 76,
    left: "50%",
    transform: "translateX(-50%)",
    background: "#1a1a1a",
    color: "#fff",
    padding: "10px 18px",
    borderRadius: 999,
    fontSize: 13,
    fontWeight: 600,
    boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
    zIndex: 50,
    whiteSpace: "nowrap",
    maxWidth: "85%",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  modalOverlay: { position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 100, padding: 0 },
  modalCard: { background: "#fff", borderRadius: 16, padding: 20, width: "100%", maxWidth: 340, margin: 24 },
  modalTitle: { fontSize: 17, fontWeight: 700, marginBottom: 8 },
  modalBody: { fontSize: 14, color: "#555", lineHeight: 1.5, marginBottom: 18 },
  modalActions: { display: "flex", gap: 10, justifyContent: "flex-end" },
  secondaryButton: {
    padding: "10px 16px",
    fontSize: 14,
    fontWeight: 600,
    borderRadius: 10,
    border: "1px solid #d8dadf",
    background: "#fff",
    color: "#333",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  primaryButton: {
    padding: "13px 18px",
    fontSize: 15,
    fontWeight: 700,
    borderRadius: 12,
    border: "none",
    background: BLUE,
    color: "#fff",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: "100%",
  },
  dangerButton: { padding: "10px 16px", fontSize: 14, fontWeight: 700, borderRadius: 10, border: "none", background: "#c0362c", color: "#fff", cursor: "pointer" },
  iconButton: { width: 36, height: 36, borderRadius: "50%", border: "none", background: "rgba(255,255,255,0.15)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" },
  fullScreenOverlay: { position: "fixed", inset: 0, background: "#0c0c0e", display: "flex", flexDirection: "column", zIndex: 1000, maxWidth: 480, margin: "0 auto" },
  cropHeader: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 14px", flexShrink: 0 },
  cropTitle: { color: "#fff", fontSize: 15, fontWeight: 600 },
  cropCanvasWrap: { flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 12px", overflow: "hidden" },
  cropFooterHint: { color: "#999", fontSize: 12, textAlign: "center", padding: "10px 0" },
  cropFooter: { display: "flex", gap: 10, padding: "12px 16px 20px", flexShrink: 0 },
  scanModeRow: { display: "flex", gap: 8, padding: "0 16px 4px" },
  scanModeBtn: { flex: 1, padding: "10px 6px", borderRadius: 10, border: "1px solid #333", background: "#1a1a1c", color: "#ccc", cursor: "pointer", textAlign: "center" },
  scanModeBtnActive: { background: BLUE, borderColor: BLUE, color: "#fff" },
  scanModeLabel: { fontSize: 12.5, fontWeight: 700 },
  scanModeDesc: { fontSize: 10, marginTop: 2, opacity: 0.85 },
  reportHeaderBar: {
    background: `linear-gradient(135deg, ${BLUE}, #1e40c9)`,
    color: "#fff",
    borderRadius: 10,
    padding: "13px 16px",
    marginBottom: 16,
    display: "flex",
    alignItems: "baseline",
    flexWrap: "wrap",
    boxShadow: "0 2px 8px rgba(29,78,216,0.25)",
  },
  reportHeaderText: { fontSize: 15.5, fontWeight: 700, letterSpacing: 0.1 },
  reportHeaderSubText: { fontSize: 12.5, fontWeight: 500, opacity: 0.92, whiteSpace: "nowrap" },
  reportCategoryBlock: { marginBottom: 20 },
  reportCategoryTitle: {
    fontSize: 13.5,
    fontWeight: 700,
    color: "#1a2540",
    marginBottom: 12,
    textAlign: "left",
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  reportCategoryAccent: { display: "inline-block", width: 4, height: 15, borderRadius: 2, background: BLUE, flexShrink: 0 },
  reportPageBlock: { marginBottom: 16 },
  reportPagePill: {
    display: "inline-block",
    fontSize: 10.5,
    fontWeight: 700,
    letterSpacing: 0.3,
    color: "#3344aa",
    background: "#eef2ff",
    borderRadius: 999,
    padding: "3px 10px",
    marginBottom: 8,
  },
  reportImagesRow: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 14 },
  reportImageWrap: { textAlign: "center", width: "100%", maxWidth: 320 },
  reportImageCard: {
    background: "#fafafb",
    border: "1px solid #e7e8ec",
    borderRadius: 10,
    padding: 6,
    boxShadow: "0 1px 4px rgba(0,0,0,0.05)",
  },
  reportImage: { maxWidth: "100%", width: "100%", borderRadius: 5, display: "block" },
  reportImageActions: { display: "flex", gap: 8, marginTop: 8, justifyContent: "center" },
  reportImageActionBtn: { display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: BLUE, background: "#eef2ff", border: "none", borderRadius: 8, padding: "6px 12px", cursor: "pointer" },
  reportImageActionBtnDanger: { display: "flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: "#c0362c", background: "#fdecec", border: "none", borderRadius: 8, padding: "6px 12px", cursor: "pointer" },
  sheetCard: { background: "#fff", borderRadius: "18px 18px 0 0", padding: "10px 20px 24px", width: "100%", maxWidth: 480, maxHeight: "85vh", overflowY: "auto" },
  sheetHandle: { width: 36, height: 4, borderRadius: 999, background: "#ddd", margin: "4px auto 14px" },
  sheetThumb: { width: "100%", maxHeight: 180, objectFit: "contain", borderRadius: 8, border: "1px solid #eceef1", background: "#f4f5f7", marginBottom: 4 },
  sheetPrimaryBtn: { width: "100%", marginTop: 16, padding: "13px 0", fontSize: 15, fontWeight: 700, color: "#fff", background: BLUE, border: "none", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer" },
  sheetSecondaryBtn: { width: "100%", marginTop: 10, padding: "13px 0", fontSize: 14, fontWeight: 600, color: "#333", background: "#f4f5f7", border: "1px solid #e2e4e8", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer" },
  sheetCancelBtn: { width: "100%", marginTop: 14, padding: "10px 0", fontSize: 14, fontWeight: 600, color: "#888", background: "none", border: "none", cursor: "pointer" },
  addNewspaperRow: { display: "flex", gap: 8, marginTop: 4 },
  addNewspaperBtn: { width: 46, borderRadius: 10, border: "none", background: BLUE, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 },
  newspaperListWrap: { marginTop: 14, maxHeight: 280, overflowY: "auto" },
  newspaperListRow: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 4px", borderBottom: "1px solid #f0f1f3" },
  newspaperListName: { fontSize: 14, fontWeight: 600, color: "#1a1a1a" },
  thumbDeleteBtnStatic: { width: 34, height: 34, borderRadius: "50%", background: "#fdecec", color: "#c0362c", border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 },
  historyCard: { display: "flex", alignItems: "center", gap: 10, background: "#fff", borderRadius: 14, padding: "14px 16px", marginBottom: 10, border: "1px solid #eceef1", boxShadow: "0 1px 3px rgba(0,0,0,0.05)", cursor: "pointer" },
  historyCardLatest: { border: `1.5px solid ${BLUE}`, boxShadow: "0 2px 8px rgba(29,78,216,0.12)" },
  historyCardTitleRow: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  historyCardTitle: { fontSize: 15, fontWeight: 700, color: "#1a1a1a" },
  latestBadge: { fontSize: 10, fontWeight: 800, letterSpacing: 0.4, color: "#fff", background: BLUE, borderRadius: 999, padding: "2px 8px" },
  historyCardDistrict: { fontSize: 12.5, fontWeight: 600, color: "#3344aa", marginTop: 4 },
  historyCardSub: { fontSize: 12, color: "#888", marginTop: 3 },
  previewScroll: { flex: 1, overflowY: "auto", background: "#e9eaed", padding: 12 },
  previewBottomBar: { padding: "12px 16px 18px", background: "#fff", borderTop: "1px solid #e6e7ea", flexShrink: 0 },
  reportRoot: { background: "#fff", borderRadius: 10, padding: 14, minHeight: 200 },
};
