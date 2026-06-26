import React, { useState, useRef, useEffect, useCallback } from "react";
import * as ReactDOMClient from "react-dom/client";

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS & DEFAULTS
// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_CATEGORIES = [
  "Minister News / Activities",
  "Department News (Prohibition & Excise)",
  "District Issues",
  "District Activities",
  "Events",
];

const STORAGE_KEY        = "clipping_scanner_session_v5";
const NEWSPAPERS_KEY     = "clipping_scanner_newspapers_v5";
const CATEGORIES_KEY     = "clipping_scanner_categories_v5";
const DISTRICTS_KEY      = "clipping_scanner_districts_v5";
const ACTIVE_DISTRICT_KEY= "clipping_scanner_active_district_v5";
const HISTORY_KEY        = "clipping_scanner_history_v5";
const MAX_HISTORY = 10;
const MAX_PAGE_PICKS = 50;

const JSPDF_CDN      = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
const HTML2CANVAS_CDN= "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const TAMIL_FONT_URL = "https://cdn.jsdelivr.net/gh/openmaptiles/fonts@master/noto-sans/NotoSansTamil-Regular.ttf";
const TAMIL_FONT_NAME= "NotoSansTamil";

const BLUE = "#1d4ed8";

// ─────────────────────────────────────────────────────────────────────────────
// DATE / STRING HELPERS
// ─────────────────────────────────────────────────────────────────────────────
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
const MONTHS_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const DAYS_SHORT   = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function formatReportDate(dateStr, edition) {
  if (!dateStr) return `Dated: --, ${edition||"Morning"}`;
  const d = new Date(dateStr+"T00:00:00");
  return `Dated: ${MONTHS_SHORT[d.getMonth()]} ${String(d.getDate()).padStart(2,"0")}, ${d.getFullYear()}, ${DAYS_SHORT[d.getDay()]}, ${edition||"Morning"}`;
}
function formatTimestamp(iso) {
  const d = new Date(iso);
  const hh = d.getHours(); const hh12 = hh%12===0?12:hh%12; const ampm = hh>=12?"PM":"AM";
  return `${String(d.getDate()).padStart(2,"0")} ${MONTHS_SHORT[d.getMonth()]}, ${hh12}:${String(d.getMinutes()).padStart(2,"0")} ${ampm}`;
}
function makeId(p) { return `${p}-${Date.now()}-${Math.random().toString(36).slice(2,8)}`; }
function normalizePageValue(raw) { return raw.trim().replace(/^(page|pg|p)\.?\s*/i,"").replace(/^#\s*/,"").trim(); }
function newEdition() { return { id:makeId("ed"), newspaper:"", date:todayStr(), timeOfDay:"Morning", images:[] }; }

// ─────────────────────────────────────────────────────────────────────────────
// LOCALSTORAGE
// ─────────────────────────────────────────────────────────────────────────────
function loadJSON(key, fb) { try { const r=localStorage.getItem(key); return r?JSON.parse(r):fb; } catch{ return fb; } }
function saveJSON(key,val) { try { localStorage.setItem(key,JSON.stringify(val)); return true; } catch{ return false; } }
function loadSession()    { const p=loadJSON(STORAGE_KEY,null); return (p&&Array.isArray(p.editions))?p:null; }
function saveSession(s)   { saveJSON(STORAGE_KEY,s); }
function loadNewspapers() { return loadJSON(NEWSPAPERS_KEY,[]); }
function saveNewspapers(l){ saveJSON(NEWSPAPERS_KEY,l); }
function loadCategories() { return loadJSON(CATEGORIES_KEY,DEFAULT_CATEGORIES.map(n=>({name:n,custom:false}))); }
function saveCategories(l){ saveJSON(CATEGORIES_KEY,l); }
function loadDistricts()  { return loadJSON(DISTRICTS_KEY,[]); }
function saveDistricts(l) { saveJSON(DISTRICTS_KEY,l); }
function loadActiveDistrict()  { return loadJSON(ACTIVE_DISTRICT_KEY,""); }
function saveActiveDistrict(n) { saveJSON(ACTIVE_DISTRICT_KEY,n); }
function loadHistory()    { return loadJSON(HISTORY_KEY,[]); }
function saveHistory(l)   { if(!saveJSON(HISTORY_KEY,l)) saveJSON(HISTORY_KEY,l.slice(0,Math.max(0,l.length-1))); }

function loadScript(src) {
  return new Promise((resolve,reject)=>{
    if(document.querySelector(`script[src="${src}"]`)){ resolve(); return; }
    const s=document.createElement("script"); s.src=src; s.onload=resolve; s.onerror=()=>reject(new Error("Failed: "+src));
    document.head.appendChild(s);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// INLINE SVG ICONS
// ─────────────────────────────────────────────────────────────────────────────
const Icon = ({ name, size=20, style }) => {
  const p = { width:size, height:size, viewBox:"0 0 24 24", fill:"none", stroke:"currentColor",
               strokeWidth:1.8, strokeLinecap:"round", strokeLinejoin:"round", style };
  switch(name){
    case "camera":   return <svg {...p}><path d="M4 8.5h2.2l1.2-2h9.2l1.2 2H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/></svg>;
    case "plus":     return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;
    case "trash":    return <svg {...p}><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m1 0-.6 12.2A2 2 0 0 1 16.4 21H7.6a2 2 0 0 1-2-1.8L5 7"/></svg>;
    case "download": return <svg {...p}><path d="M12 3v12m0 0-4-4m4 4 4-4M5 19h14"/></svg>;
    case "share":    return <svg {...p}><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.7l7.6-4.4M8.2 13.3l7.6 4.4"/></svg>;
    case "x":        return <svg {...p}><path d="M18 6 6 18M6 6l12 12"/></svg>;
    case "check":    return <svg {...p}><path d="M5 13l4 4L19 7"/></svg>;
    case "rotate":   return <svg {...p}><path d="M3 12a9 9 0 1 0 3-6.7M3 3v5h5"/></svg>;
    case "image":    return <svg {...p}><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16.5l-5.5-5.5L3 20"/></svg>;
    case "newspaper":return <svg {...p}><path d="M5 4h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4Z"/><path d="M5 8H3v10a2 2 0 0 0 2 2h12"/><path d="M8 8h6M8 11.5h6M8 15h3"/></svg>;
    case "calendar": return <svg {...p}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>;
    case "refresh":  return <svg {...p}><path d="M4 4v6h6M20 20v-6h-6"/><path d="M5.1 15A8 8 0 0 0 19 9M18.9 9A8 8 0 0 0 5 15"/></svg>;
    case "stack":    return <svg {...p}><path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="M3 13l9 5 9-5M3 18l9 5 9-5"/></svg>;
    case "edit":     return <svg {...p}><path d="M4 20h4l10.5-10.5a2 2 0 0 0-2.83-2.83L5.2 17.2 4 20Z"/></svg>;
    case "back":     return <svg {...p}><path d="M19 12H5m0 0 6-6m-6 6 6 6"/></svg>;
    case "spinner":  return <svg {...p} style={{...style,animation:"spin 0.9s linear infinite"}}><path d="M12 3a9 9 0 1 0 9 9"/></svg>;
    case "history":  return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>;
    case "eye":      return <svg {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>;
    case "settings": return <svg {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>;
    case "chevdown": return <svg {...p}><path d="M6 9l6 6 6-6"/></svg>;
    case "crop":     return <svg {...p}><path d="M6 2v14h14M2 6h14v14"/></svg>;
    case "zoomin":   return <svg {...p}><circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35M11 8v6M8 11h6"/></svg>;
    case "zoomout":  return <svg {...p}><circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35M8 11h6"/></svg>;
    case "magic":    return <svg {...p}><path d="m15 4-1 2-2 1 2 1 1 2 1-2 2-1-2-1-1-2ZM4 14l1.5-3L4 8l2.5 1.5L9 8l-1.5 3L9 14 6.5 12.5 4 14ZM2 22l8-8"/><path d="m14 10 8 8"/></svg>;
    case "sliders":  return <svg {...p}><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="1" x2="7" y1="14" y2="14"/><line x1="9" x2="15" y1="8" y2="8"/><line x1="17" x2="23" y1="16" y2="16"/></svg>;
    case "filter":   return <svg {...p}><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>;
    case "corners":  return <svg {...p}><path d="M3 9V5a2 2 0 0 1 2-2h4M3 15v4a2 2 0 0 0 2 2h4M15 3h4a2 2 0 0 1 2 2v4M15 21h4a2 2 0 0 0 2-2v-4"/></svg>;
    default: return null;
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// PERSPECTIVE CORRECTION  (4-point bilinear warp → canvas)
// Given four source points (tl, tr, br, bl) in image coords, produces a
// rectangular output canvas at the given width/height.
// ─────────────────────────────────────────────────────────────────────────────
function perspectiveCorrect(srcCanvas, pts, outW, outH) {
  const { tl, tr, br, bl } = pts;
  const out = document.createElement("canvas");
  out.width  = Math.round(outW);
  out.height = Math.round(outH);
  const ctx  = out.getContext("2d");
  const imageData = ctx.createImageData(out.width, out.height);
  const d  = imageData.data;

  const srcCtx = srcCanvas.getContext("2d");
  const srcW   = srcCanvas.width;
  const srcH   = srcCanvas.height;
  const srcData= srcCtx.getImageData(0,0,srcW,srcH).data;

  for (let row=0; row<out.height; row++){
    const v = row/(out.height-1);
    for (let col=0; col<out.width; col++){
      const u = col/(out.width-1);
      // bilinear interpolation in source space
      const sx = (1-v)*((1-u)*tl.x + u*tr.x) + v*((1-u)*bl.x + u*br.x);
      const sy = (1-v)*((1-u)*tl.y + u*tr.y) + v*((1-u)*bl.y + u*br.y);
      const px = Math.round(sx); const py = Math.round(sy);
      if(px<0||px>=srcW||py<0||py>=srcH) continue;
      const si = (py*srcW+px)*4;
      const di = (row*out.width+col)*4;
      d[di]=srcData[si]; d[di+1]=srcData[si+1]; d[di+2]=srcData[si+2]; d[di+3]=srcData[si+3];
    }
  }
  ctx.putImageData(imageData,0,0);
  return out;
}

function distancePts(a,b){ return Math.hypot(a.x-b.x,a.y-b.y); }

// ─────────────────────────────────────────────────────────────────────────────
// AUTO EDGE DETECTION  (simple Sobel gradient on down-sampled grayscale)
// Returns { tl, tr, br, bl } in normalised 0-1 coords.
// ─────────────────────────────────────────────────────────────────────────────
function autoDetectEdges(srcCanvas) {
  const THUMB_W = 320;
  const scale   = THUMB_W / srcCanvas.width;
  const tw      = THUMB_W;
  const th      = Math.round(srcCanvas.height * scale);

  const thumb = document.createElement("canvas"); thumb.width=tw; thumb.height=th;
  const tctx  = thumb.getContext("2d");
  tctx.drawImage(srcCanvas,0,0,tw,th);
  const { data } = tctx.getImageData(0,0,tw,th);

  // build gray array
  const gray = new Float32Array(tw*th);
  for(let i=0,p=0;i<data.length;i+=4,p++) gray[p]=0.299*data[i]+0.587*data[i+1]+0.114*data[i+2];

  // sobel magnitude
  const mag = new Float32Array(tw*th);
  for(let y=1;y<th-1;y++) for(let x=1;x<tw-1;x++){
    const gx=(-gray[(y-1)*tw+(x-1)]+gray[(y-1)*tw+(x+1)]
              -2*gray[y*tw+(x-1)]+2*gray[y*tw+(x+1)]
              -gray[(y+1)*tw+(x-1)]+gray[(y+1)*tw+(x+1)]);
    const gy=( gray[(y-1)*tw+(x-1)]+2*gray[(y-1)*tw+x]+gray[(y-1)*tw+(x+1)]
              -gray[(y+1)*tw+(x-1)]-2*gray[(y+1)*tw+x]-gray[(y+1)*tw+(x+1)]);
    mag[y*tw+x]=Math.sqrt(gx*gx+gy*gy);
  }

  // threshold: find highest-edge row/col extents
  let maxMag=0; for(let i=0;i<mag.length;i++) if(mag[i]>maxMag) maxMag=mag[i];
  const thresh = maxMag*0.15;

  let minX=tw, maxX=0, minY=th, maxY=0;
  for(let y=0;y<th;y++) for(let x=0;x<tw;x++){
    if(mag[y*tw+x]>thresh){ if(x<minX)minX=x; if(x>maxX)maxX=x; if(y<minY)minY=y; if(y>maxY)maxY=y; }
  }

  // add small padding and clamp
  const pad = 8;
  minX=Math.max(0,minX-pad); minY=Math.max(0,minY-pad);
  maxX=Math.min(tw,maxX+pad); maxY=Math.min(th,maxY+pad);

  // heuristic: if result is >90% of image, use 5% inset fallback
  if((maxX-minX)>tw*0.9 && (maxY-minY)>th*0.9){
    return { tl:{x:0.05,y:0.05}, tr:{x:0.95,y:0.05}, br:{x:0.95,y:0.95}, bl:{x:0.05,y:0.95} };
  }

  return {
    tl:{ x:minX/tw, y:minY/th },
    tr:{ x:maxX/tw, y:minY/th },
    br:{ x:maxX/tw, y:maxY/th },
    bl:{ x:minX/tw, y:maxY/th },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// IMAGE FILTER ENGINE
// ─────────────────────────────────────────────────────────────────────────────
const FILTERS = [
  { key:"original",   label:"Original",      desc:"No change" },
  { key:"newspaper",  label:"Newspaper",     desc:"Optimised text" },
  { key:"document",   label:"Document",      desc:"Clean white bg" },
  { key:"color",      label:"Color+",        desc:"Vivid colours" },
  { key:"bw",         label:"B & W",         desc:"Black & white" },
  { key:"grayscale",  label:"Grayscale",     desc:"Neutral gray" },
  { key:"hcontrast",  label:"Hi-Contrast",   desc:"Bold edges" },
  { key:"lowlight",   label:"Low Light",     desc:"Brighten dark" },
];

const DEFAULT_ADJUSTMENTS = { brightness:0, contrast:0, sharpness:0, saturation:0, exposure:0, shadows:0, highlights:0 };

// Apply CSS-filter string to canvas
function cssFilterStr(adj, filter){
  let brightness = 1 + adj.brightness/100 + adj.exposure/200;
  let contrast   = 1 + adj.contrast/100;
  let saturation = 1 + adj.saturation/100;

  if(filter==="newspaper"){ brightness*=1.08; contrast*=1.25; saturation*=0.55; }
  if(filter==="document") { brightness*=1.12; contrast*=1.4;  saturation*=0.3;  }
  if(filter==="color")    { brightness*=1.05; contrast*=1.1;  saturation*=1.5;  }
  if(filter==="bw")       { saturation=0; contrast*=1.3; }
  if(filter==="grayscale"){ saturation=0; }
  if(filter==="hcontrast"){ contrast*=1.8; saturation*=0.5; brightness*=0.95; }
  if(filter==="lowlight") { brightness*=1.5; contrast*=1.2; }

  return `brightness(${brightness}) contrast(${contrast}) saturate(${saturation})`;
}

// Full pixel-level processing pipeline
function applyProcessing(srcCanvas, filter, adj){
  const w=srcCanvas.width, h=srcCanvas.height;
  const tmp=document.createElement("canvas"); tmp.width=w; tmp.height=h;
  const ctx=tmp.getContext("2d");

  // 1. CSS-filter pass (brightness/contrast/saturation/filter)
  ctx.filter=cssFilterStr(adj, filter);
  ctx.drawImage(srcCanvas,0,0);
  ctx.filter="none";

  const id = ctx.getImageData(0,0,w,h);
  const d  = id.data;

  // 2. Shadows / Highlights lift
  if(adj.shadows!==0 || adj.highlights!==0){
    const sh = adj.shadows/100;
    const hi = adj.highlights/100;
    for(let i=0;i<d.length;i+=4){
      for(let c=0;c<3;c++){
        let v = d[i+c]/255;
        // shadows affect values < 0.5
        if(sh>0) v += sh*Math.max(0,0.5-v)*0.8;
        else     v += sh*Math.max(0,0.5-v)*0.6;
        // highlights affect values > 0.5
        if(hi>0) v += hi*Math.max(0,v-0.5)*0.8;
        else     v += hi*Math.max(0,v-0.5)*0.6;
        d[i+c]=Math.max(0,Math.min(255,v*255));
      }
    }
    ctx.putImageData(id,0,0);
  }

  // 3. Sharpness via unsharp-mask approximation using two canvas draws
  if(adj.sharpness!==0){
    const amt = adj.sharpness/100;
    const sharp=document.createElement("canvas"); sharp.width=w; sharp.height=h;
    const sc=sharp.getContext("2d");
    // blur pass
    sc.filter=`blur(${amt>0?1:0.5}px)`;
    sc.drawImage(tmp,0,0);
    sc.filter="none";
    const blurId=sc.getImageData(0,0,w,h).data;
    const origId=ctx.getImageData(0,0,w,h).data;
    for(let i=0;i<origId.length;i+=4){
      for(let c=0;c<3;c++){
        const diff=origId[i+c]-blurId[i+c];
        origId[i+c]=Math.max(0,Math.min(255,origId[i+c]+amt*diff*1.5));
      }
    }
    ctx.putImageData(new ImageData(origId,w,h),0,0);
  }

  return tmp;
}

// Compress to JPEG keeping text readable
function compressCanvas(canvas, quality=0.82){
  const MAX = 1600;
  let w=canvas.width, h=canvas.height;
  if(w>MAX||h>MAX){
    const s=MAX/Math.max(w,h); w=Math.round(w*s); h=Math.round(h*s);
  }
  const out=document.createElement("canvas"); out.width=w; out.height=h;
  out.getContext("2d").drawImage(canvas,0,0,w,h);
  return out.toDataURL("image/jpeg",quality);
}

// ─────────────────────────────────────────────────────────────────────────────
// ENHANCED CROP SCREEN
// ─────────────────────────────────────────────────────────────────────────────
function CropScreen({ imageSrc, onCancel, onSave }){
  const canvasRef    = useRef(null);
  const containerRef = useRef(null);
  const imgRef       = useRef(null);
  const rafRef       = useRef(null);

  const [imgLoaded, setImgLoaded]   = useState(false);
  const [stage, setStage]           = useState("crop"); // "crop" | "finish"
  const [rotation, setRotation]     = useState(0);
  const [displayDims, setDisplayDims]= useState({w:0,h:0});

  // Quad corners in normalised 0-1 coords
  const [corners, setCorners]= useState({
    tl:{x:0.06,y:0.06}, tr:{x:0.94,y:0.06}, br:{x:0.94,y:0.94}, bl:{x:0.06,y:0.94}
  });
  const [dragging, setDragging]= useState(null); // {corner, startCanvas, startCorner}

  // Pinch-zoom & pan state
  const [zoom, setZoom]= useState(1);
  const [pan, setPan]  = useState({x:0,y:0});
  const pinchRef       = useRef(null);

  // Finish stage
  const [croppedCanvas, setCroppedCanvas]= useState(null);
  const [filterKey, setFilterKey]        = useState("newspaper");
  const [adj, setAdj]                    = useState({...DEFAULT_ADJUSTMENTS});
  const [previewUrl, setPreviewUrl]      = useState(null);
  const [adjTab, setAdjTab]              = useState("filter"); // "filter"|"adjust"
  const [detecting, setDetecting]        = useState(false);

  // Load image
  useEffect(()=>{
    const img=new Image(); img.onload=()=>{ imgRef.current=img; setImgLoaded(true); };
    img.src=imageSrc;
  },[imageSrc]);

  // Recalculate display dims on rotation change
  useEffect(()=>{
    if(!imgLoaded||!containerRef.current) return;
    const cW=containerRef.current.clientWidth||320;
    const maxH=Math.min(window.innerHeight*0.58,520);
    const img=imgRef.current;
    const isSide=rotation%180!==0;
    const natW=isSide?img.naturalHeight:img.naturalWidth;
    const natH=isSide?img.naturalWidth:img.naturalHeight;
    let w=cW, h=(natH/natW)*w;
    if(h>maxH){ h=maxH; w=(natW/natH)*h; }
    setDisplayDims({w,h});
  },[imgLoaded,rotation]);

  // Auto-detect edges when image loads
  useEffect(()=>{
    if(!imgLoaded) return;
    setDetecting(true);
    setTimeout(()=>{
      const img=imgRef.current;
      const tmp=document.createElement("canvas"); tmp.width=img.naturalWidth; tmp.height=img.naturalHeight;
      tmp.getContext("2d").drawImage(img,0,0);
      const pts=autoDetectEdges(tmp);
      setCorners(pts);
      setDetecting(false);
    },80);
  },[imgLoaded]);

  // Draw the crop canvas
  const draw = useCallback(()=>{
    const canvas=canvasRef.current;
    if(!canvas||!imgLoaded||displayDims.w===0||stage!=="crop") return;
    const img=imgRef.current;
    canvas.width=displayDims.w; canvas.height=displayDims.h;
    const ctx=canvas.getContext("2d");

    // Transform: pan + zoom
    ctx.save();
    ctx.translate(canvas.width/2+pan.x, canvas.height/2+pan.y);
    ctx.scale(zoom,zoom);
    ctx.rotate((rotation*Math.PI)/180);
    const isSide=rotation%180!==0;
    const dw=isSide?displayDims.h:displayDims.w;
    const dh=isSide?displayDims.w:displayDims.h;
    ctx.drawImage(img,-dw/2,-dh/2,dw,dh);
    ctx.restore();

    const W=canvas.width, H=canvas.height;
    const { tl,tr,br,bl }=corners;

    // Dark overlay outside quad
    ctx.fillStyle="rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.rect(0,0,W,H);
    ctx.moveTo(tl.x*W,tl.y*H); ctx.lineTo(tr.x*W,tr.y*H); ctx.lineTo(br.x*W,br.y*H); ctx.lineTo(bl.x*W,bl.y*H); ctx.closePath();
    ctx.fill("evenodd");

    // Quad border
    ctx.strokeStyle="#00d4ff"; ctx.lineWidth=2; ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(tl.x*W,tl.y*H); ctx.lineTo(tr.x*W,tr.y*H); ctx.lineTo(br.x*W,br.y*H); ctx.lineTo(bl.x*W,bl.y*H); ctx.closePath();
    ctx.stroke();

    // Corner handles
    const HANDLE=14;
    const pts={ tl,tr,br,bl };
    Object.entries(pts).forEach(([k,pt])=>{
      const hx=pt.x*W, hy=pt.y*H;
      ctx.fillStyle=k===dragging?"#ff6b35":"#00d4ff";
      ctx.beginPath(); ctx.arc(hx,hy,HANDLE/2,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle="#fff"; ctx.lineWidth=2; ctx.stroke();
    });

    // Grid lines inside quad (rule of thirds feel)
    ctx.strokeStyle="rgba(0,212,255,0.25)"; ctx.lineWidth=1; ctx.setLineDash([4,4]);
    [1/3,2/3].forEach(t=>{
      const top   ={x:(tl.x+t*(tr.x-tl.x))*W, y:(tl.y+t*(tr.y-tl.y))*H};
      const bottom={x:(bl.x+t*(br.x-bl.x))*W, y:(bl.y+t*(br.y-bl.y))*H};
      const left  ={x:(tl.x+t*(bl.x-tl.x))*W, y:(tl.y+t*(bl.y-tl.y))*H};
      const right ={x:(tr.x+t*(br.x-tr.x))*W, y:(tr.y+t*(br.y-tr.y))*H};
      ctx.beginPath(); ctx.moveTo(top.x,top.y); ctx.lineTo(bottom.x,bottom.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(left.x,left.y); ctx.lineTo(right.x,right.y); ctx.stroke();
    });
    ctx.setLineDash([]);
  },[imgLoaded,displayDims,rotation,corners,dragging,zoom,pan,stage]);

  useEffect(()=>{ draw(); },[draw]);

  // Pointer helpers
  const getPt=(e)=>{
    const rect=canvasRef.current.getBoundingClientRect();
    const cx=e.touches?e.touches[0].clientX:e.clientX;
    const cy=e.touches?e.touches[0].clientY:e.clientY;
    return { x:(cx-rect.left)/rect.width, y:(cy-rect.top)/rect.height };
  };

  const hitCorner=(pos)=>{
    const TOL=0.055;
    for(const [k,pt] of Object.entries(corners)){
      if(Math.abs(pos.x-pt.x)<TOL && Math.abs(pos.y-pt.y)<TOL) return k;
    }
    return null;
  };

  const onDown=(e)=>{
    e.preventDefault();
    // Pinch detection
    if(e.touches&&e.touches.length===2){
      pinchRef.current={ dist:Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY), zoom };
      return;
    }
    const pos=getPt(e);
    const corner=hitCorner(pos);
    if(corner) setDragging(corner);
  };

  const onMove=(e)=>{
    e.preventDefault();
    // Pinch-zoom
    if(e.touches&&e.touches.length===2&&pinchRef.current){
      const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX, e.touches[0].clientY-e.touches[1].clientY);
      const newZoom=Math.max(0.5,Math.min(4, pinchRef.current.zoom*(d/pinchRef.current.dist)));
      setZoom(newZoom);
      return;
    }
    if(!dragging) return;
    const pos=getPt(e);
    setCorners(prev=>({ ...prev, [dragging]:{ x:Math.max(0.01,Math.min(0.99,pos.x)), y:Math.max(0.01,Math.min(0.99,pos.y)) } }));
  };

  const onUp=()=>{ setDragging(null); pinchRef.current=null; };

  const resetCrop=()=>{
    setCorners({tl:{x:0.06,y:0.06},tr:{x:0.94,y:0.06},br:{x:0.94,y:0.94},bl:{x:0.06,y:0.94}});
    setZoom(1); setPan({x:0,y:0});
  };

  const autoCrop=()=>{
    setDetecting(true);
    setTimeout(()=>{
      const img=imgRef.current;
      const tmp=document.createElement("canvas"); tmp.width=img.naturalWidth; tmp.height=img.naturalHeight;
      tmp.getContext("2d").drawImage(img,0,0);
      setCorners(autoDetectEdges(tmp));
      setDetecting(false);
    },80);
  };

  const performCrop=()=>{
    const img=imgRef.current;
    const isSide=rotation%180!==0;
    const fullW=isSide?img.naturalHeight:img.naturalWidth;
    const fullH=isSide?img.naturalWidth:img.naturalHeight;

    // Rotate source
    const rotCanvas=document.createElement("canvas"); rotCanvas.width=fullW; rotCanvas.height=fullH;
    const rctx=rotCanvas.getContext("2d");
    rctx.save(); rctx.translate(fullW/2,fullH/2); rctx.rotate((rotation*Math.PI)/180);
    rctx.drawImage(img,-img.naturalWidth/2,-img.naturalHeight/2); rctx.restore();

    // Map normalised corners to pixel coords
    const pts={
      tl:{x:corners.tl.x*fullW, y:corners.tl.y*fullH},
      tr:{x:corners.tr.x*fullW, y:corners.tr.y*fullH},
      br:{x:corners.br.x*fullW, y:corners.br.y*fullH},
      bl:{x:corners.bl.x*fullW, y:corners.bl.y*fullH},
    };

    // Output dimensions: longest edges
    const outW=Math.round((distancePts(pts.tl,pts.tr)+distancePts(pts.bl,pts.br))/2);
    const outH=Math.round((distancePts(pts.tl,pts.bl)+distancePts(pts.tr,pts.br))/2);

    const maxDim=1800;
    const scale=Math.min(1, maxDim/Math.max(outW,outH));
    const warp=perspectiveCorrect(rotCanvas, pts, outW*scale, outH*scale);
    setCroppedCanvas(warp);
    setStage("finish");
  };

  // ── Finish stage: preview refresh
  useEffect(()=>{
    if(stage!=="finish"||!croppedCanvas) return;
    const out=applyProcessing(croppedCanvas, filterKey, adj);
    setPreviewUrl(out.toDataURL("image/jpeg",0.88));
  },[stage,croppedCanvas,filterKey,adj]);

  const handleSave=()=>{
    const out=applyProcessing(croppedCanvas, filterKey, adj);
    onSave(compressCanvas(out,0.82));
  };

  // ────────────────────── FINISH STAGE UI ──────────────────────
  if(stage==="finish"){
    const SLIDERS=[
      {key:"brightness",  label:"Brightness",  min:-100, max:100},
      {key:"contrast",    label:"Contrast",    min:-100, max:100},
      {key:"sharpness",   label:"Sharpness",   min:-100, max:100},
      {key:"saturation",  label:"Saturation",  min:-100, max:100},
      {key:"exposure",    label:"Exposure",    min:-100, max:100},
      {key:"shadows",     label:"Shadows",     min:-100, max:100},
      {key:"highlights",  label:"Highlights",  min:-100, max:100},
    ];

    return (
      <div style={S.overlay}>
        <style>{`
          @keyframes spin{ from{transform:rotate(0)} to{transform:rotate(360deg)} }
          .filter-pill::-webkit-scrollbar{display:none}
          input[type=range]{-webkit-appearance:none;appearance:none;height:3px;border-radius:2px;outline:none;cursor:pointer}
          input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:50%;background:#00d4ff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4)}
          input[type=range]::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:#00d4ff;border:2px solid #fff}
        `}</style>

        {/* Header */}
        <div style={S.cropHeader}>
          <button style={S.iconBtn} onClick={()=>setStage("crop")}><Icon name="back"/></button>
          <span style={S.cropTitle}>Enhance</span>
          <button style={{...S.iconBtn, background:"#00d4ff22", color:"#00d4ff"}} onClick={handleSave}><Icon name="check"/></button>
        </div>

        {/* Live preview */}
        <div style={{flex:1,display:"flex",alignItems:"center",justifyContent:"center",padding:"8px 12px",overflow:"hidden",background:"#000"}}>
          {previewUrl
            ? <img src={previewUrl} alt="Preview" style={{maxWidth:"100%",maxHeight:"100%",borderRadius:6,boxShadow:"0 4px 24px rgba(0,0,0,0.6)"}}/>
            : <div style={{color:"#555",fontSize:13}}>Rendering…</div>}
        </div>

        {/* Tab switcher */}
        <div style={{display:"flex",background:"#111",borderTop:"1px solid #222"}}>
          {[{k:"filter",icon:"filter",label:"Filters"},{k:"adjust",icon:"sliders",label:"Adjust"}].map(t=>(
            <button key={t.k} onClick={()=>setAdjTab(t.k)}
              style={{flex:1,padding:"10px 0",background:"none",border:"none",color:adjTab===t.k?"#00d4ff":"#666",
                      fontWeight:700,fontSize:12,display:"flex",flexDirection:"column",alignItems:"center",gap:3,cursor:"pointer",
                      borderBottom:adjTab===t.k?"2px solid #00d4ff":"2px solid transparent"}}>
              <Icon name={t.icon} size={16}/> {t.label}
            </button>
          ))}
        </div>

        {/* Filters tab */}
        {adjTab==="filter" && (
          <div style={{overflowX:"auto",display:"flex",gap:8,padding:"12px 12px",background:"#0a0a0a",flexShrink:0}}>
            {FILTERS.map(f=>(
              <button key={f.key} onClick={()=>setFilterKey(f.key)}
                style={{flexShrink:0,display:"flex",flexDirection:"column",alignItems:"center",gap:4,
                        padding:"8px 10px",borderRadius:10,border:"none",cursor:"pointer",
                        background:filterKey===f.key?"#00d4ff22":"#1a1a1a",
                        color:filterKey===f.key?"#00d4ff":"#aaa",
                        outline:filterKey===f.key?"1.5px solid #00d4ff":"1px solid #333"}}>
                <span style={{fontSize:11,fontWeight:700,whiteSpace:"nowrap"}}>{f.label}</span>
                <span style={{fontSize:9,opacity:.7}}>{f.desc}</span>
              </button>
            ))}
          </div>
        )}

        {/* Adjustments tab */}
        {adjTab==="adjust" && (
          <div style={{overflowY:"auto",maxHeight:220,padding:"12px 16px",background:"#0a0a0a",flexShrink:0}}>
            <div style={{display:"flex",justifyContent:"flex-end",marginBottom:6}}>
              <button onClick={()=>setAdj({...DEFAULT_ADJUSTMENTS})} style={{background:"none",border:"none",color:"#666",fontSize:11,cursor:"pointer"}}>Reset all</button>
            </div>
            {SLIDERS.map(sl=>(
              <div key={sl.key} style={{marginBottom:10}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                  <span style={{color:"#aaa",fontSize:12,fontWeight:600}}>{sl.label}</span>
                  <span style={{color:"#00d4ff",fontSize:11,fontWeight:700}}>{adj[sl.key]>0?"+":""}{adj[sl.key]}</span>
                </div>
                <input type="range" min={sl.min} max={sl.max} value={adj[sl.key]}
                  style={{width:"100%",accentColor:"#00d4ff",background:`linear-gradient(to right,#00d4ff ${(adj[sl.key]-sl.min)/(sl.max-sl.min)*100}%,#333 0)`}}
                  onChange={e=>setAdj(prev=>({...prev,[sl.key]:Number(e.target.value)}))}/>
              </div>
            ))}
          </div>
        )}

        {/* Bottom bar */}
        <div style={{display:"flex",gap:8,padding:"10px 14px 20px",background:"#0a0a0a",flexShrink:0}}>
          <button style={S.secBtn} onClick={()=>setStage("crop")}>Re-crop</button>
          <button style={S.primBtn} onClick={handleSave}><Icon name="check" size={17}/> Save image</button>
        </div>
      </div>
    );
  }

  // ────────────────────── CROP STAGE UI ──────────────────────
  return (
    <div style={S.overlay}>
      <style>{`@keyframes spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}`}</style>

      {/* Header */}
      <div style={S.cropHeader}>
        <button style={S.iconBtn} onClick={onCancel}><Icon name="x"/></button>
        <span style={S.cropTitle}>
          {detecting ? <><Icon name="spinner" size={14}/> Detecting edges…</> : "Adjust corners"}
        </span>
        <button style={S.iconBtn} onClick={()=>setRotation(r=>(r+90)%360)}><Icon name="rotate"/></button>
      </div>

      {/* Hints */}
      <div style={{display:"flex",gap:6,padding:"6px 14px",flexShrink:0}}>
        {[
          {icon:"corners",  label:"Drag corners"},
          {icon:"zoomin",   label:"Pinch-zoom"},
          {icon:"magic",    label:"Auto-detect"},
        ].map(h=>(
          <div key={h.label} style={{display:"flex",alignItems:"center",gap:4,color:"#666",fontSize:10,fontWeight:600}}>
            <Icon name={h.icon} size={12}/>{h.label}
          </div>
        ))}
      </div>

      {/* Canvas */}
      <div ref={containerRef} style={{flex:1,display:"flex",alignItems:"center",justifyContent:"center",padding:"0 10px",overflow:"hidden"}}>
        {!imgLoaded
          ? <div style={{color:"#666",textAlign:"center"}}>Loading…</div>
          : <canvas ref={canvasRef} style={{touchAction:"none",maxWidth:"100%",borderRadius:8,cursor:"crosshair"}}
              onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}
              onTouchStart={onDown} onTouchMove={onMove} onTouchEnd={onUp}/>
        }
      </div>

      {/* Zoom controls */}
      <div style={{display:"flex",alignItems:"center",gap:8,padding:"6px 16px",flexShrink:0}}>
        <button style={S.iconBtn} onClick={()=>setZoom(z=>Math.max(0.5,z-0.25))}><Icon name="zoomout" size={16}/></button>
        <div style={{flex:1,textAlign:"center"}}>
          <span style={{color:"#555",fontSize:11}}>{Math.round(zoom*100)}%</span>
        </div>
        <button style={S.iconBtn} onClick={()=>setZoom(z=>Math.min(4,z+0.25))}><Icon name="zoomin" size={16}/></button>
      </div>

      {/* Action bar */}
      <div style={{display:"flex",gap:8,padding:"8px 14px 20px",flexShrink:0}}>
        <button style={S.iconBtnLabel} onClick={resetCrop}><Icon name="refresh" size={15}/><span>Reset</span></button>
        <button style={S.iconBtnLabel} onClick={autoCrop}><Icon name="magic" size={15}/><span>Auto</span></button>
        <button style={{...S.primBtn,flex:2}} onClick={performCrop}><Icon name="crop" size={16}/>Next<Icon name="chevdown" size={14}/></button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// GROUPING HELPERS
// ─────────────────────────────────────────────────────────────────────────────
function groupByCategory(images, categories){
  const order=categories.map(c=>c.name);
  const present=Array.from(new Set(images.map(img=>img.category)));
  const ordered=[...order.filter(c=>present.includes(c)),...present.filter(c=>!order.includes(c))];
  return ordered.map(cat=>({category:cat,items:images.filter(img=>img.category===cat)})).filter(g=>g.items.length>0);
}
function groupByPage(items){
  const map=new Map();
  items.forEach(it=>{ if(!map.has(it.page)) map.set(it.page,[]); map.get(it.page).push(it); });
  return Array.from(map.entries());
}

// ─────────────────────────────────────────────────────────────────────────────
// TAMIL FONT
// ─────────────────────────────────────────────────────────────────────────────
let tamilFontFaceReadyPromise=null;
function ensureTamilFontFace(){
  if(!tamilFontFaceReadyPromise){
    const ff=new FontFace(TAMIL_FONT_NAME,`url(${TAMIL_FONT_URL})`);
    tamilFontFaceReadyPromise=ff.load().then(l=>{document.fonts.add(l);return document.fonts.ready;})
      .catch(err=>{ tamilFontFaceReadyPromise=null; throw err; });
  }
  return tamilFontFaceReadyPromise;
}

// ─────────────────────────────────────────────────────────────────────────────
// PDF GENERATION (unchanged logic, enhanced image sizing)
// ─────────────────────────────────────────────────────────────────────────────
const A4_WIDTH_PX    = 794;
const A4_HEIGHT_PX   = 1123;
const PDF_CAPTURE_SCALE = 2;

async function buildPdfBlob(editions, categories){
  await Promise.all([loadScript(JSPDF_CDN),loadScript(HTML2CANVAS_CDN),ensureTamilFontFace()]);
  const { jsPDF }=window.jspdf;
  const html2canvas=window.html2canvas;

  const nonEmpty=editions.filter(ed=>ed.images.length>0);
  const container=document.createElement("div");
  container.style.cssText=`position:fixed;top:0;left:-99999px;width:${A4_WIDTH_PX}px;background:#fff;padding:32px;box-sizing:border-box;`;
  document.body.appendChild(container);
  const root=ReactDOMClient.createRoot(container);
  await new Promise(resolve=>{
    root.render(<ReportContent editions={editions} categories={categories} readOnly forPdfCapture/>);
    requestAnimationFrame(()=>requestAnimationFrame(resolve));
  });

  const imgEls=Array.from(container.querySelectorAll("img"));
  await Promise.all(imgEls.map(img=>img.complete?Promise.resolve():new Promise(r=>{img.onload=r;img.onerror=r;})));

  let blob;
  try{
    const containerTop=container.getBoundingClientRect().top;
    const unitEls=Array.from(container.querySelectorAll("[data-pdf-unit]"));
    const units=unitEls.map(el=>{const r=el.getBoundingClientRect();return{top:r.top-containerTop,bottom:r.bottom-containerTop};});

    const canvas=await html2canvas(container,{scale:PDF_CAPTURE_SCALE,useCORS:true,backgroundColor:"#ffffff",windowWidth:A4_WIDTH_PX});
    const doc=new jsPDF({unit:"px",format:[A4_WIDTH_PX,A4_HEIGHT_PX]});
    const totalHeightCss=canvas.height/PDF_CAPTURE_SCALE;
    const pageBreaksCss=[];
    let pageStart=0;
    while(pageStart<totalHeightCss-1){
      const pageLimit=pageStart+A4_HEIGHT_PX;
      if(pageLimit>=totalHeightCss) break;
      let bestBreak=null;
      for(const u of units) if(u.top>=pageStart&&u.bottom<=pageLimit&&u.bottom>pageStart) bestBreak=u.bottom;
      if(bestBreak===null||bestBreak<=pageStart) bestBreak=pageLimit;
      pageBreaksCss.push(bestBreak); pageStart=bestBreak;
    }
    const pageStartsCss=[0,...pageBreaksCss];
    for(let i=0;i<pageStartsCss.length;i++){
      if(i>0) doc.addPage([A4_WIDTH_PX,A4_HEIGHT_PX]);
      const sliceTopCss=pageStartsCss[i];
      const sliceBottomCss=i+1<pageStartsCss.length?pageStartsCss[i+1]:totalHeightCss;
      const sliceHeightCss=sliceBottomCss-sliceTopCss;
      const sliceTopPx=Math.round(sliceTopCss*PDF_CAPTURE_SCALE);
      const sliceHeightPx=Math.round(sliceHeightCss*PDF_CAPTURE_SCALE);
      const sliceCanvas=document.createElement("canvas"); sliceCanvas.width=canvas.width; sliceCanvas.height=sliceHeightPx;
      const sc=sliceCanvas.getContext("2d");
      sc.fillStyle="#fff"; sc.fillRect(0,0,sliceCanvas.width,sliceCanvas.height);
      sc.drawImage(canvas,0,-sliceTopPx);
      doc.addImage(sliceCanvas.toDataURL("image/jpeg",0.93),"JPEG",0,0,A4_WIDTH_PX,sliceHeightCss);
    }
    if(nonEmpty.length===0){ doc.setTextColor(120,120,120); doc.setFontSize(14); doc.text("No clippings added.",20,30); }
    blob=doc.output("blob");
  } finally { root.unmount(); document.body.removeChild(container); }
  return blob;
}

function blobToDataUrl(blob){ return new Promise((r,j)=>{ const fr=new FileReader(); fr.onload=()=>r(fr.result); fr.onerror=j; fr.readAsDataURL(blob); }); }
function sanitizeFileNamePart(s){ return (s||"").replace(/[\\/:*?"<>|]/g,"").trim(); }
function pdfFileName(editions,district){
  const d=todayStr(); const dp=sanitizeFileNamePart(district);
  return dp?`${dp} Media Reports-${d}.pdf`:`newspaper-clippings-${d}.pdf`;
}
function downloadBlob(blob,name){
  const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function dataUrlToBlob(dataUrl){
  const [h,b]=dataUrl.split(","); const mime=h.match(/data:(.*);base64/)[1];
  const bytes=atob(b); const arr=new Uint8Array(bytes.length);
  for(let i=0;i<bytes.length;i++) arr[i]=bytes.charCodeAt(i);
  return new Blob([arr],{type:mime});
}

// ─────────────────────────────────────────────────────────────────────────────
// REPORT CONTENT (unchanged structure, improved image display)
// ─────────────────────────────────────────────────────────────────────────────
function ReportContent({ editions, categories, onEditImage, onDeleteImage, readOnly, forPdfCapture }){
  const nonEmpty=editions.filter(ed=>ed.images.length>0);
  if(nonEmpty.length===0){
    return(
      <div style={styles.emptyState}>
        <Icon name="image" size={32} style={{opacity:.35,marginBottom:8}}/>
        <div style={{color:"#888",fontSize:14}}>No clippings yet. Fill in the form above and tap <strong>Scan article</strong>.</div>
      </div>
    );
  }
  return(
    <div>
      {nonEmpty.map((ed,edIdx)=>{
        const grouped=groupByCategory(ed.images,categories);
        return(
          <div key={ed.id} style={{marginBottom:edIdx<nonEmpty.length-1?28:0}}>
            {grouped.map((g,gi)=>{
              const pageGroups=groupByPage(g.items);
              return(
                <div key={gi} style={styles.reportCategoryBlock}>
                  {pageGroups.map(([page,items],pi)=>{
                    const isVeryFirst=gi===0&&pi===0;
                    return(
                      <div key={pi} style={styles.reportPageBlock} data-pdf-unit={forPdfCapture?"true":undefined}>
                        {isVeryFirst&&(
                          <div style={styles.reportHeaderBar}>
                            <span style={styles.reportHeaderText}>{ed.newspaper||"Newspaper"}</span>
                            <span style={styles.reportHeaderSubText}>, &nbsp;{formatReportDate(ed.date,ed.timeOfDay)}</span>
                          </div>
                        )}
                        {pi===0&&(
                          <div style={styles.reportCategoryTitle}>
                            <span style={styles.reportCategoryAccent}/>
                            {g.category}
                          </div>
                        )}
                        <span style={styles.reportPagePill}>PAGE {page}</span>
                        <div style={styles.reportImagesRow}>
                          {items.map(it=>(
                            <div key={it.id} style={styles.reportImageWrap}>
                              <div style={styles.reportImageCard}>
                                <img src={it.dataUrl} alt={`${g.category} page ${page}`}
                                  style={{...styles.reportImage, maxHeight: forPdfCapture?undefined:320, objectFit:"contain"}}/>
                              </div>
                              {!readOnly&&(
                                <div style={styles.reportImageActions}>
                                  <button style={styles.reportImageActionBtn} onClick={()=>onEditImage(ed.id,it.id)}><Icon name="edit" size={13}/> Edit</button>
                                  <button style={styles.reportImageActionBtnDanger} onClick={()=>onDeleteImage(ed.id,it.id)}><Icon name="trash" size={13}/> Remove</button>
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

// ─────────────────────────────────────────────────────────────────────────────
// MODAL COMPONENTS (unchanged)
// ─────────────────────────────────────────────────────────────────────────────
function ConfirmModal({ title, body, confirmLabel, onCancel, onConfirm }){
  return(
    <div style={styles.modalOverlay}>
      <div style={styles.modalCard}>
        <div style={styles.modalTitle}>{title}</div>
        <div style={styles.modalBody}>{body}</div>
        <div style={styles.modalActions}>
          <button style={styles.secondaryButton} onClick={onCancel}>Cancel</button>
          <button style={styles.dangerButton} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

function ManageListSheet({ title, placeholder, items, onAdd, onDelete, onClose }){
  const [newName,setNewName]=useState(""); const [error,setError]=useState("");
  const handleAdd=()=>{
    const t=newName.trim(); if(!t) return;
    if(items.some(n=>n.name.toLowerCase()===t.toLowerCase())){ setError("Already in the list"); return; }
    onAdd(t); setNewName(""); setError("");
  };
  return(
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.sheetCard} onClick={e=>e.stopPropagation()}>
        <div style={styles.sheetHandle}/>
        <div style={styles.modalTitle}>{title}</div>
        <div style={styles.addNewspaperRow}>
          <input type="text" style={{...styles.input,flex:1}} placeholder={placeholder} value={newName}
            onChange={e=>{setNewName(e.target.value);if(error)setError("");}} onKeyDown={e=>e.key==="Enter"&&handleAdd()}/>
          <button style={styles.addNewspaperBtn} onClick={handleAdd}><Icon name="plus" size={18}/></button>
        </div>
        {error&&<div style={styles.errorText}>{error}</div>}
        <div style={styles.newspaperListWrap}>
          {items.length===0
            ?<div style={{color:"#999",fontSize:13,padding:"16px 4px",textAlign:"center"}}>Nothing added yet — type a name above and tap +</div>
            :items.map(n=>(
              <div key={n.name} style={styles.newspaperListRow}>
                <span style={styles.newspaperListName}>{n.name}</span>
                <button style={styles.thumbDeleteBtnStatic} onClick={()=>onDelete(n.name)}><Icon name="trash" size={15}/></button>
              </div>
            ))
          }
        </div>
        <button style={styles.sheetCancelBtn} onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

function EditImageSheet({ image, categories, onClose, onRecrop, onReplace, onUpdateMeta }){
  const [cat,setCat]=useState(image.category); const [pg,setPg]=useState(image.page);
  return(
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.sheetCard} onClick={e=>e.stopPropagation()}>
        <div style={styles.sheetHandle}/>
        <div style={styles.modalTitle}>Edit clipping</div>
        <img src={image.dataUrl} alt="" style={styles.sheetThumb}/>
        <div style={{...styles.fieldLabel,marginTop:10}}>Category</div>
        <select style={styles.select} value={cat} onChange={e=>setCat(e.target.value)}>
          {categories.map(c=><option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
        <div style={{...styles.fieldLabel,marginTop:12}}>Page number</div>
        <input type="text" style={styles.input} value={pg} onChange={e=>setPg(e.target.value)}/>
        <button style={styles.sheetPrimaryBtn} onClick={()=>onUpdateMeta(cat,normalizePageValue(pg))}><Icon name="check" size={17}/> Save changes</button>
        <button style={styles.sheetSecondaryBtn} onClick={onRecrop}><Icon name="rotate" size={17}/> Re-crop / rotate this image</button>
        <button style={styles.sheetSecondaryBtn} onClick={onReplace}><Icon name="camera" size={17}/> Replace with new photo</button>
        <button style={styles.sheetCancelBtn} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// HISTORY SCREEN (unchanged)
// ─────────────────────────────────────────────────────────────────────────────
function HistoryScreen({ history, categories, onBack, onLoadEditable, onDeleteEntry, onSharePdf, onDownloadPdf }){
  const [viewing,setViewing]=useState(null); const [confirmDelete,setConfirmDelete]=useState(null);
  if(viewing){
    return(
      <div style={styles.appShell}>
        <div style={styles.topBar}>
          <button style={styles.iconButton} onClick={()=>setViewing(null)}><Icon name="back"/></button>
          <span style={styles.topBarTitle}>{formatTimestamp(viewing.createdAt)}{viewing.district?` · ${viewing.district}`:""}</span>
          <div style={{width:36}}/>
        </div>
        <div style={styles.previewScroll}><div style={styles.reportRoot}><ReportContent editions={viewing.editions} categories={categories} readOnly/></div></div>
        <div style={styles.previewBottomBar}>
          <div style={{display:"flex",gap:10}}>
            <button style={{...styles.secondaryButton,flex:1}} onClick={()=>onDownloadPdf(viewing)}><Icon name="download" size={16}/> Download</button>
            <button style={{...styles.primaryButton,flex:1.4}} onClick={()=>onSharePdf(viewing)}><Icon name="share" size={16}/> Share</button>
          </div>
          <button style={{...styles.sheetSecondaryBtn,marginTop:10}} onClick={()=>onLoadEditable(viewing)}><Icon name="edit" size={16}/> Load as editable session</button>
        </div>
      </div>
    );
  }
  return(
    <div style={styles.appShell}>
      <div style={styles.topBar}>
        <button style={styles.iconButton} onClick={onBack}><Icon name="back"/></button>
        <span style={styles.topBarTitle}>Report history</span>
        <div style={{width:36}}/>
      </div>
      <div style={styles.scrollArea}>
        {history.length===0
          ?<div style={styles.emptyState}><Icon name="history" size={32} style={{opacity:.35,marginBottom:8}}/><div style={{color:"#888",fontSize:14}}>No reports generated yet. Once you generate a PDF, it'll appear here (last {MAX_HISTORY} kept).</div></div>
          :history.map((entry,idx)=>{
            const eWC=entry.editions.filter(ed=>ed.images.length>0);
            const tot=eWC.reduce((s,ed)=>s+ed.images.length,0);
            const names=eWC.map(ed=>ed.newspaper||"Untitled").join(", ");
            const isLatest=idx===0;
            return(
              <div key={entry.id} style={{...styles.historyCard,...(isLatest?styles.historyCardLatest:{})}}>
                <div style={{flex:1}} onClick={()=>setViewing(entry)}>
                  <div style={styles.historyCardTitleRow}>
                    <span style={styles.historyCardTitle}>{names||"Untitled report"}</span>
                    {isLatest&&<span style={styles.latestBadge}>LATEST</span>}
                  </div>
                  {entry.district&&<div style={styles.historyCardDistrict}>{entry.district} district</div>}
                  <div style={styles.historyCardSub}>{formatTimestamp(entry.createdAt)} &middot; {eWC.length} newspaper{eWC.length===1?"":"s"} &middot; {tot} clipping{tot===1?"":"s"}</div>
                </div>
                <button style={styles.thumbDeleteBtnStatic} onClick={()=>setConfirmDelete(entry.id)}><Icon name="trash" size={16}/></button>
              </div>
            );
          })
        }
        <div style={{height:30}}/>
      </div>
      {confirmDelete&&<ConfirmModal title="Delete this report?" body="This removes it from history. Images still in your active session are not affected." confirmLabel="Delete" onCancel={()=>setConfirmDelete(null)} onConfirm={()=>{onDeleteEntry(confirmDelete);setConfirmDelete(null);}}/>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PREVIEW SCREEN (unchanged)
// ─────────────────────────────────────────────────────────────────────────────
function PreviewScreen({ editions, categories, onBack, onGenerate, onDownload, pdfBusy }){
  return(
    <div style={styles.appShell}>
      <div style={styles.topBar}>
        <button style={styles.iconButton} onClick={onBack}><Icon name="back"/></button>
        <span style={styles.topBarTitle}>Preview report</span>
        <div style={{width:36}}/>
      </div>
      <div style={styles.previewScroll}><div style={styles.reportRoot}><ReportContent editions={editions} categories={categories} readOnly/></div></div>
      <div style={styles.previewBottomBar}>
        <div style={{display:"flex",gap:10}}>
          <button style={{...styles.secondaryButton,flex:1,...(pdfBusy?styles.bottomIconBtnDisabled:{})}} onClick={()=>!pdfBusy&&onDownload()} disabled={pdfBusy}><Icon name="download" size={16}/> Download PDF</button>
          <button style={{...styles.primaryButton,flex:1.4,...(pdfBusy?styles.bottomIconBtnDisabled:{})}} onClick={()=>!pdfBusy&&onGenerate()} disabled={pdfBusy}><Icon name={pdfBusy?"spinner":"share"} size={16}/> {pdfBusy?"Working...":"Generate & Share"}</button>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN APP (unchanged logic, unchanged LocalStorage)
// ─────────────────────────────────────────────────────────────────────────────
export default function App(){
  const [editions,setEditions]=useState([newEdition()]);
  const [activeEditionId,setActiveEditionId]=useState(null);
  const [categories,setCategories]=useState(DEFAULT_CATEGORIES.map(n=>({name:n,custom:false})));
  const [category,setCategory]=useState("");
  const [page,setPage]=useState("");
  const [cropTarget,setCropTarget]=useState(null);
  const [toast,setToast]=useState(null);
  const [confirmClear,setConfirmClear]=useState(null);
  const [pageError,setPageError]=useState("");
  const [editingImage,setEditingImage]=useState(null);
  const [pdfBusy,setPdfBusy]=useState(false);
  const [newspapers,setNewspapers]=useState([]);
  const [manageNewspapersOpen,setManageNewspapersOpen]=useState(false);
  const [manageCategoriesOpen,setManageCategoriesOpen]=useState(false);
  const [districts,setDistricts]=useState([]);
  const [district,setDistrict]=useState("");
  const [manageDistrictsOpen,setManageDistrictsOpen]=useState(false);
  const [history,setHistory]=useState([]);
  const [view,setView]=useState("main");

  const fileInputRef=useRef(null);
  const replaceFileInputRef=useRef(null);

  useEffect(()=>{
    const saved=loadSession();
    if(saved&&saved.editions.length>0){ setEditions(saved.editions); setActiveEditionId(saved.activeEditionId||saved.editions[0].id); }
    else { const ed=newEdition(); setEditions([ed]); setActiveEditionId(ed.id); }
    const lc=loadCategories(); setCategories(lc); if(lc.length>0) setCategory(lc[0].name);
    setNewspapers(loadNewspapers()); setDistricts(loadDistricts()); setDistrict(loadActiveDistrict()); setHistory(loadHistory());
  },[]);

  useEffect(()=>{ if(activeEditionId!==null) saveSession({editions,activeEditionId}); },[editions,activeEditionId]);

  const showToast=(msg)=>{ setToast(msg); setTimeout(()=>setToast(null),2200); };
  const activeEdition=editions.find(ed=>ed.id===activeEditionId)||editions[0];
  const updateActiveEdition=(patch)=>setEditions(prev=>prev.map(ed=>ed.id===activeEditionId?{...ed,...patch}:ed));

  const handleNewFileSelected=(e)=>{
    const f=e.target.files&&e.target.files[0]; if(!f) return;
    const r=new FileReader(); r.onload=ev=>setCropTarget({mode:"new",imageSrc:ev.target.result}); r.readAsDataURL(f); e.target.value="";
  };
  const handleReplaceFileSelected=(e)=>{
    const f=e.target.files&&e.target.files[0]; if(!f) return;
    const r=new FileReader(); r.onload=ev=>{ setCropTarget({mode:"replace",imageSrc:ev.target.result,editionId:editingImage.editionId,imageId:editingImage.image.id}); setEditingImage(null); }; r.readAsDataURL(f); e.target.value="";
  };

  const openCamera=()=>{
    if(!activeEdition.newspaper){ showToast("Select or add a newspaper name first"); return; }
    if(!category){ showToast("Select or add a category first"); return; }
    if(!page.trim()){ setPageError("Enter a page number before scanning"); return; }
    setPageError(""); fileInputRef.current&&fileInputRef.current.click();
  };

  const handleCropSave=(dataUrl)=>{
    if(cropTarget.mode==="new"){
      const newImg={id:makeId("img"),category,page:normalizePageValue(page),dataUrl,createdAt:new Date().toISOString()};
      setEditions(prev=>prev.map(ed=>ed.id===activeEditionId?{...ed,images:[...ed.images,newImg]}:ed));
      showToast(`Saved — page ${normalizePageValue(page)}`);
    } else if(cropTarget.mode==="recrop"||cropTarget.mode==="replace"){
      setEditions(prev=>prev.map(ed=>ed.id===cropTarget.editionId?{...ed,images:ed.images.map(img=>img.id===cropTarget.imageId?{...img,dataUrl}:img)}:ed));
      showToast("Clipping updated");
    }
    setCropTarget(null);
  };

  const handleCropCancel=()=>setCropTarget(null);
  const deleteImage=(editionId,imageId)=>setEditions(prev=>prev.map(ed=>ed.id===editionId?{...ed,images:ed.images.filter(img=>img.id!==imageId)}:ed));
  const openEditSheet=(editionId,imageId)=>{ const ed=editions.find(e=>e.id===editionId); setEditingImage({editionId,image:ed.images.find(i=>i.id===imageId)}); };

  const handleRecrop=()=>{
    setCropTarget({mode:"recrop",imageSrc:editingImage.image.dataUrl,editionId:editingImage.editionId,imageId:editingImage.image.id});
    setEditingImage(null);
  };
  const handleReplaceClick=()=>{ replaceFileInputRef.current&&replaceFileInputRef.current.click(); };
  const handleUpdateMeta=(cat,pg)=>{
    setEditions(prev=>prev.map(ed=>ed.id===editingImage.editionId?{...ed,images:ed.images.map(img=>img.id===editingImage.image.id?{...img,category:cat,page:pg}:img)}:ed));
    setEditingImage(null); showToast("Updated");
  };

  const addNewEdition=()=>{ const ed=newEdition(); setEditions(prev=>[...prev,ed]); setActiveEditionId(ed.id); };
  const switchEdition=(id)=>setActiveEditionId(id);
  const deleteEdition=(id)=>{
    setEditions(prev=>{
      const rem=prev.filter(ed=>ed.id!==id);
      if(rem.length===0){ const ed=newEdition(); setActiveEditionId(ed.id); return [ed]; }
      if(id===activeEditionId) setActiveEditionId(rem[0].id);
      return rem;
    });
    setConfirmClear(null); showToast("Newspaper removed");
  };
  const clearAllSessions=()=>{ const ed=newEdition(); setEditions([ed]); setActiveEditionId(ed.id); setDistrict(""); saveActiveDistrict(""); setConfirmClear(null); showToast("Session cleared"); };
  const resetToBlankSession=()=>{ const ed=newEdition(); setEditions([ed]); setActiveEditionId(ed.id); setCategory(categories.length>0?categories[0].name:""); setPage(""); };

  const handleAddNewspaper=(name)=>{ const u=[...newspapers,{name,custom:true}]; setNewspapers(u); saveNewspapers(u); updateActiveEdition({newspaper:name}); showToast(`Added "${name}"`); };
  const handleDeleteNewspaper=(name)=>{ const u=newspapers.filter(n=>n.name!==name); setNewspapers(u); saveNewspapers(u); if(activeEdition.newspaper===name) updateActiveEdition({newspaper:""}); showToast(`Removed "${name}"`); };
  const handleAddCategory=(name)=>{ const u=[...categories,{name,custom:true}]; setCategories(u); saveCategories(u); setCategory(name); showToast(`Added "${name}"`); };
  const handleDeleteCategory=(name)=>{ const u=categories.filter(c=>c.name!==name); setCategories(u); saveCategories(u); if(category===name) setCategory(u.length>0?u[0].name:""); showToast(`Removed "${name}"`); };
  const handleAddDistrict=(name)=>{ const u=[...districts,{name,custom:true}]; setDistricts(u); saveDistricts(u); setDistrict(name); saveActiveDistrict(name); showToast(`Added "${name}"`); };
  const handleDeleteDistrict=(name)=>{ const u=districts.filter(d=>d.name!==name); setDistricts(u); saveDistricts(u); if(district===name){ setDistrict(""); saveActiveDistrict(""); } showToast(`Removed "${name}"`); };
  const handleSelectDistrict=(name)=>{ setDistrict(name); saveActiveDistrict(name); };

  const addToHistory=async(blob)=>{
    try{
      const pdfDataUrl=await blobToDataUrl(blob);
      const entry={id:makeId("hist"),createdAt:new Date().toISOString(),editions:JSON.parse(JSON.stringify(editions)),district,pdfDataUrl};
      const updated=[entry,...history].slice(0,MAX_HISTORY); setHistory(updated); saveHistory(updated);
    } catch(err){ console.error("Could not add to history",err); }
  };

  const handleLoadHistoryEditable=(entry)=>{
    const res=JSON.parse(JSON.stringify(entry.editions)).map(ed=>({...ed,id:makeId("ed")}));
    setEditions(res); setActiveEditionId(res[0].id);
    if(entry.district){ setDistrict(entry.district); saveActiveDistrict(entry.district); }
    setView("main"); showToast("Report loaded — now editable");
  };
  const handleDeleteHistoryEntry=(id)=>{ const u=history.filter(h=>h.id!==id); setHistory(u); saveHistory(u); };
  const handleShareHistoryPdf=async(entry)=>{
    try{
      const blob=dataUrlToBlob(entry.pdfDataUrl); const fname=pdfFileName(entry.editions,entry.district);
      const file=new File([blob],fname,{type:"application/pdf"});
      if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})) await navigator.share({files:[file],title:"Newspaper clipping report"});
      else downloadBlob(blob,fname);
    } catch(err){ if(err&&err.name!=="AbortError") showToast("Could not share this report"); }
  };
  const handleDownloadHistoryPdf=(entry)=>{ downloadBlob(dataUrlToBlob(entry.pdfDataUrl),pdfFileName(entry.editions,entry.district)); };

  const handleGeneratePdf=async()=>{
    setPdfBusy(true);
    try{
      const blob=await buildPdfBlob(editions,categories); const fname=pdfFileName(editions,district);
      const file=new File([blob],fname,{type:"application/pdf"});
      await addToHistory(blob);
      if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){
        try{ await navigator.share({files:[file],title:"Newspaper clipping report"}); showToast("Shared — session cleared"); }
        catch(se){ if(se&&se.name!=="AbortError"){ downloadBlob(blob,fname); showToast("Downloaded — session cleared"); } else { setPdfBusy(false); return; } }
      } else { downloadBlob(blob,fname); showToast("Downloaded — session cleared"); }
      resetToBlankSession(); setView("main");
    } catch(err){ console.error(err); showToast("Could not generate PDF. Please try again."); }
    finally{ setPdfBusy(false); }
  };

  const handleDownloadPdf=async()=>{
    setPdfBusy(true);
    try{
      const blob=await buildPdfBlob(editions,categories); await addToHistory(blob);
      downloadBlob(blob,pdfFileName(editions,district)); showToast("Downloaded — session cleared"); resetToBlankSession(); setView("main");
    } catch(err){ console.error(err); showToast("Could not generate PDF. Please try again."); }
    finally{ setPdfBusy(false); }
  };

  if(cropTarget) return <CropScreen imageSrc={cropTarget.imageSrc} onCancel={handleCropCancel} onSave={handleCropSave}/>;

  const totalImagesAll=editions.reduce((s,ed)=>s+ed.images.length,0);
  const editionsWithContent=editions.filter(ed=>ed.images.length>0).length;

  if(view==="history") return <HistoryScreen history={history} categories={categories} onBack={()=>setView("main")} onLoadEditable={handleLoadHistoryEditable} onDeleteEntry={handleDeleteHistoryEntry} onSharePdf={handleShareHistoryPdf} onDownloadPdf={handleDownloadHistoryPdf}/>;
  if(view==="preview") return <PreviewScreen editions={editions} categories={categories} onBack={()=>setView("main")} onGenerate={handleGeneratePdf} onDownload={handleDownloadPdf} pdfBusy={pdfBusy}/>;

  const pageNumberOptions=Array.from({length:MAX_PAGE_PICKS},(_,i)=>String(i+1));

  return(
    <div style={styles.appShell}>
      <style>{`@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}`}</style>
      <input ref={fileInputRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={handleNewFileSelected}/>
      <input ref={replaceFileInputRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={handleReplaceFileSelected}/>

      <div style={styles.topBar}>
        <div style={styles.topBarTitleRow}><Icon name="newspaper" size={22}/><span style={styles.topBarTitle}>Clipping scanner</span></div>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          {totalImagesAll>0&&<span style={styles.countBadge}>{totalImagesAll} saved</span>}
          <button style={styles.iconButton} onClick={()=>setView("history")}><Icon name="history" size={18}/></button>
        </div>
      </div>

      <div style={styles.scrollArea}>
        {/* District card */}
        <div style={styles.card}>
          <div style={styles.cardHeaderRow}>
            <div style={styles.fieldLabel}><Icon name="newspaper" size={15} style={{marginRight:6,verticalAlign:"-2px"}}/>District</div>
            <button style={styles.manageLink} onClick={()=>setManageDistrictsOpen(true)}><Icon name="settings" size={13} style={{marginRight:4,verticalAlign:"-2px"}}/>Manage list</button>
          </div>
          {districts.length===0
            ?<button style={styles.emptyDropdownPrompt} onClick={()=>setManageDistrictsOpen(true)}><Icon name="plus" size={15}/> Add your first district</button>
            :<select style={styles.select} value={district} onChange={e=>handleSelectDistrict(e.target.value)}>
              <option value="">Select district</option>
              {districts.map(d=><option key={d.name} value={d.name}>{d.name}</option>)}
            </select>
          }
          <div style={styles.dateLinePreview}>Applies to this whole session — used in the final report filename.</div>
        </div>

        {editions.length>1&&(
          <div style={styles.editionStrip}>
            {editions.map(ed=>(
              <button key={ed.id} style={{...styles.editionChip,...(ed.id===activeEditionId?styles.editionChipActive:{})}} onClick={()=>switchEdition(ed.id)}>
                {ed.newspaper||"Untitled"}
                {ed.images.length>0&&<span style={{...styles.editionChipCount,...(ed.id===activeEditionId?styles.editionChipCountActive:{})}}>{ed.images.length}</span>}
                <span role="button" style={styles.editionChipRemove} onClick={e=>{e.stopPropagation();setConfirmClear(ed.id);}}><Icon name="x" size={11}/></span>
              </button>
            ))}
            <button style={styles.editionChipAdd} onClick={addNewEdition}><Icon name="plus" size={16}/></button>
          </div>
        )}

        {/* Newspaper card */}
        <div style={styles.card}>
          <div style={styles.cardHeaderRow}>
            <div style={styles.fieldLabel}><Icon name="newspaper" size={15} style={{marginRight:6,verticalAlign:"-2px"}}/>Newspaper name</div>
            <button style={styles.manageLink} onClick={()=>setManageNewspapersOpen(true)}><Icon name="settings" size={13} style={{marginRight:4,verticalAlign:"-2px"}}/>Manage list</button>
          </div>
          {newspapers.length===0
            ?<button style={styles.emptyDropdownPrompt} onClick={()=>setManageNewspapersOpen(true)}><Icon name="plus" size={15}/> Add your first newspaper name</button>
            :<select style={styles.select} value={activeEdition.newspaper} onChange={e=>updateActiveEdition({newspaper:e.target.value})}>
              <option value="">Select newspaper</option>
              {newspapers.map(n=><option key={n.name} value={n.name}>{n.name}</option>)}
            </select>
          }
          <div style={{...styles.fieldLabel,marginTop:14}}><Icon name="calendar" size={15} style={{marginRight:6,verticalAlign:"-2px"}}/>Date</div>
          <input type="date" style={styles.input} value={activeEdition.date} onChange={e=>updateActiveEdition({date:e.target.value})}/>
          <div style={{...styles.fieldLabel,marginTop:14}}>Edition</div>
          <div style={styles.timeOfDayRow}>
            {["Morning","Evening"].map(t=>(
              <button key={t} style={{...styles.timeOfDayBtn,...(activeEdition.timeOfDay===t?styles.timeOfDayBtnActive:{})}} onClick={()=>updateActiveEdition({timeOfDay:t})}>{t}</button>
            ))}
          </div>
          <div style={styles.dateLinePreview}>{formatReportDate(activeEdition.date,activeEdition.timeOfDay)}</div>
          <button style={styles.addEditionLinkButton} onClick={addNewEdition}><Icon name="plus" size={15}/> Add another newspaper to this session</button>
        </div>

        {/* Scan card */}
        <div style={styles.card}>
          <div style={styles.cardHeaderRow}>
            <div style={styles.sectionTitle}>Add news</div>
            <button style={styles.manageLink} onClick={()=>setManageCategoriesOpen(true)}><Icon name="settings" size={13} style={{marginRight:4,verticalAlign:"-2px"}}/>Manage list</button>
          </div>
          <div style={styles.fieldLabel}>Category</div>
          {categories.length===0
            ?<button style={styles.emptyDropdownPrompt} onClick={()=>setManageCategoriesOpen(true)}><Icon name="plus" size={15}/> Add your first category</button>
            :<select style={styles.select} value={category} onChange={e=>setCategory(e.target.value)}>
              {categories.map(c=><option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          }
          <div style={{...styles.fieldLabel,marginTop:14}}>Page number</div>
          <div style={styles.pageRow}>
            <input type="text" style={{...styles.input,flex:1}} placeholder="e.g. 2, 4, 12, CC2" value={page}
              onChange={e=>{setPage(e.target.value);if(pageError)setPageError("");}}/>
            <select style={styles.pageQuickPick} value="" onChange={e=>{if(e.target.value){setPage(e.target.value);if(pageError)setPageError("");}}}>
              <option value="">Pg #</option>
              {pageNumberOptions.map(n=><option key={n} value={n}>Page {n}</option>)}
            </select>
          </div>
          {pageError&&<div style={styles.errorText}>{pageError}</div>}

          {/* Enhanced scan button */}
          <button style={styles.scanButton} onClick={openCamera}>
            <Icon name="camera" size={22}/> Scan article
          </button>
          <div style={{marginTop:8,fontSize:11,color:"#999",textAlign:"center"}}>
            Auto edge detection · Perspective correction · 8 filters · 7 adjustments
          </div>
        </div>

        {/* Report card */}
        <div style={styles.card}>
          <div style={styles.cardHeaderRow}>
            <div style={styles.sectionTitle}>Report ({totalImagesAll} clipping{totalImagesAll===1?"":"s"})</div>
            {totalImagesAll>0&&<button style={styles.manageLink} onClick={()=>setView("preview")}><Icon name="eye" size={13} style={{marginRight:4,verticalAlign:"-2px"}}/>Preview</button>}
          </div>
          <ReportContent editions={editions} categories={categories} onEditImage={openEditSheet} onDeleteImage={deleteImage}/>
        </div>

        {editionsWithContent>1&&(
          <div style={styles.summaryBanner}>
            <Icon name="stack" size={16} style={{marginRight:8,flexShrink:0}}/>
            Final PDF will include {editionsWithContent} newspapers with {totalImagesAll} total clippings.
          </div>
        )}
        <div style={{height:100}}/>
      </div>

      <div style={styles.bottomBar}>
        <button style={styles.bottomIconBtn} onClick={()=>setConfirmClear("all")}><Icon name="refresh" size={18}/><span style={styles.bottomIconLabel}>Clear all</span></button>
        <button style={{...styles.bottomIconBtn,...(totalImagesAll===0?styles.bottomIconBtnDisabled:{})}} onClick={()=>totalImagesAll>0&&setView("preview")} disabled={totalImagesAll===0}><Icon name="eye" size={18}/><span style={styles.bottomIconLabel}>Preview</span></button>
        <button style={{...styles.bottomPrimaryBtn,...(totalImagesAll===0||pdfBusy?styles.bottomIconBtnDisabled:{})}} onClick={()=>totalImagesAll>0&&!pdfBusy&&handleGeneratePdf()} disabled={totalImagesAll===0||pdfBusy}><Icon name={pdfBusy?"spinner":"share"} size={18}/><span style={styles.bottomIconLabel}>{pdfBusy?"Working...":"Generate & Share"}</span></button>
      </div>

      {toast&&<div style={styles.toast}>{toast}</div>}

      {editingImage&&<EditImageSheet image={editingImage.image} categories={categories} onClose={()=>setEditingImage(null)} onRecrop={handleRecrop} onReplace={handleReplaceClick} onUpdateMeta={handleUpdateMeta}/>}
      {manageNewspapersOpen&&<ManageListSheet title="Manage newspapers" placeholder="New newspaper name" items={newspapers} onAdd={handleAddNewspaper} onDelete={handleDeleteNewspaper} onClose={()=>setManageNewspapersOpen(false)}/>}
      {manageCategoriesOpen&&<ManageListSheet title="Manage categories" placeholder="New category name" items={categories} onAdd={handleAddCategory} onDelete={handleDeleteCategory} onClose={()=>setManageCategoriesOpen(false)}/>}
      {manageDistrictsOpen&&<ManageListSheet title="Manage districts" placeholder="New district name" items={districts} onAdd={handleAddDistrict} onDelete={handleDeleteDistrict} onClose={()=>setManageDistrictsOpen(false)}/>}
      {confirmClear==="all"&&<ConfirmModal title="Clear entire session?" body={`This removes all ${editions.length} newspaper${editions.length===1?"":"s"} and ${totalImagesAll} saved clipping${totalImagesAll===1?"":"s"} from this device. This cannot be undone.`} confirmLabel="Clear everything" onCancel={()=>setConfirmClear(null)} onConfirm={clearAllSessions}/>}
      {confirmClear&&confirmClear!=="all"&&<ConfirmModal title="Remove this newspaper?" body="This removes the newspaper and all its clippings from this session. This cannot be undone." confirmLabel="Remove" onCancel={()=>setConfirmClear(null)} onConfirm={()=>deleteEdition(confirmClear)}/>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CROP-SCREEN STYLES (dark theme for scanner overlay)
// ─────────────────────────────────────────────────────────────────────────────
const S = {
  overlay:   { position:"fixed",inset:0,background:"#0a0a0c",display:"flex",flexDirection:"column",zIndex:1000,maxWidth:480,margin:"0 auto" },
  cropHeader:{ display:"flex",alignItems:"center",justifyContent:"space-between",padding:"14px 14px",flexShrink:0 },
  cropTitle: { color:"#fff",fontSize:15,fontWeight:600 },
  iconBtn:   { width:36,height:36,borderRadius:"50%",border:"none",background:"rgba(255,255,255,0.1)",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0 },
  iconBtnLabel:{ display:"flex",flexDirection:"column",alignItems:"center",gap:3,padding:"8px 12px",borderRadius:10,border:"none",background:"rgba(255,255,255,0.08)",color:"#aaa",fontSize:10,fontWeight:600,cursor:"pointer" },
  primBtn:   { flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:6,padding:"13px 0",fontSize:14,fontWeight:700,color:"#fff",background:BLUE,border:"none",borderRadius:12,cursor:"pointer" },
  secBtn:    { padding:"13px 18px",fontSize:14,fontWeight:600,color:"#aaa",background:"rgba(255,255,255,0.08)",border:"1px solid #333",borderRadius:12,cursor:"pointer" },
};

// ─────────────────────────────────────────────────────────────────────────────
// MAIN APP STYLES (unchanged from original)
// ─────────────────────────────────────────────────────────────────────────────
const styles = {
  appShell:{ display:"flex",flexDirection:"column",height:"100vh",maxWidth:480,margin:"0 auto",background:"#f4f5f7",fontFamily:"-apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",position:"relative",overflow:"hidden" },
  topBar:{ background:BLUE,color:"#fff",padding:"14px 16px",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0 },
  topBarTitleRow:{ display:"flex",alignItems:"center",gap:8 },
  topBarTitle:{ fontSize:17,fontWeight:600,letterSpacing:0.2 },
  countBadge:{ background:"rgba(255,255,255,0.2)",borderRadius:999,padding:"4px 10px",fontSize:12,fontWeight:600 },
  scrollArea:{ flex:1,overflowY:"auto",padding:"12px 12px 0",WebkitOverflowScrolling:"touch" },
  editionStrip:{ display:"flex",gap:8,overflowX:"auto",paddingBottom:4,marginBottom:12 },
  editionChip:{ flexShrink:0,display:"flex",alignItems:"center",gap:6,padding:"8px 10px 8px 14px",borderRadius:999,border:"1px solid #d8dadf",background:"#fff",color:"#444",fontSize:13,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap" },
  editionChipActive:{ background:BLUE,borderColor:BLUE,color:"#fff" },
  editionChipCount:{ background:"#eef0f3",color:"#555",borderRadius:999,padding:"1px 7px",fontSize:11,fontWeight:700 },
  editionChipCountActive:{ background:"rgba(255,255,255,0.25)",color:"#fff" },
  editionChipRemove:{ width:18,height:18,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",background:"rgba(0,0,0,0.08)",marginLeft:2 },
  editionChipAdd:{ flexShrink:0,width:34,height:34,borderRadius:"50%",border:"1px dashed #c3c6cc",background:"#fff",color:"#555",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer" },
  card:{ background:"#fff",borderRadius:14,padding:16,marginBottom:12,boxShadow:"0 1px 3px rgba(0,0,0,0.06)",border:"1px solid #eceef1" },
  cardHeaderRow:{ display:"flex",alignItems:"center",justifyContent:"space-between" },
  manageLink:{ border:"none",background:"none",color:BLUE,fontSize:12,fontWeight:700,padding:0,cursor:"pointer",display:"flex",alignItems:"center" },
  sectionTitle:{ fontSize:15,fontWeight:700,color:"#1a1a1a",marginBottom:12 },
  fieldLabel:{ fontSize:13,fontWeight:600,color:"#555",marginBottom:6 },
  select:{ width:"100%",padding:"12px 12px",fontSize:15,borderRadius:10,border:"1px solid #d8dadf",background:"#fafbfc",color:"#1a1a1a",appearance:"none" },
  input:{ width:"100%",padding:"12px 12px",fontSize:15,borderRadius:10,border:"1px solid #d8dadf",background:"#fafbfc",color:"#1a1a1a",boxSizing:"border-box" },
  errorText:{ color:"#c0362c",fontSize:12,marginTop:6,fontWeight:600 },
  emptyDropdownPrompt:{ width:"100%",padding:"12px 0",fontSize:14,fontWeight:700,color:BLUE,background:"#eef2ff",border:"1px dashed #c7d2fe",borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",gap:6,cursor:"pointer" },
  timeOfDayRow:{ display:"flex",gap:8 },
  timeOfDayBtn:{ flex:1,padding:"10px 0",borderRadius:10,border:"1px solid #d8dadf",background:"#fafbfc",color:"#444",fontSize:13,fontWeight:700,cursor:"pointer" },
  timeOfDayBtnActive:{ background:BLUE,borderColor:BLUE,color:"#fff" },
  dateLinePreview:{ marginTop:10,fontSize:12,color:"#888",fontStyle:"italic" },
  pageRow:{ display:"flex",gap:8 },
  pageQuickPick:{ width:92,padding:"12px 6px",fontSize:13,borderRadius:10,border:"1px solid #d8dadf",background:"#fafbfc",color:"#444" },
  scanButton:{ width:"100%",marginTop:18,padding:"15px 0",fontSize:16,fontWeight:700,color:"#fff",background:BLUE,border:"none",borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",gap:10,cursor:"pointer" },
  addEditionLinkButton:{ width:"100%",marginTop:14,padding:"10px 0",fontSize:13,fontWeight:700,color:BLUE,background:"#eef2ff",border:"1px dashed #c7d2fe",borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",gap:6,cursor:"pointer" },
  emptyState:{ textAlign:"center",padding:"24px 8px" },
  summaryBanner:{ display:"flex",alignItems:"center",background:"#eef2ff",color:"#3344aa",border:"1px solid #c7d2fe",borderRadius:12,padding:"12px 14px",fontSize:13,fontWeight:600,marginBottom:12 },
  bottomBar:{ display:"flex",gap:8,padding:"10px 12px",background:"#fff",borderTop:"1px solid #e6e7ea",flexShrink:0 },
  bottomIconBtn:{ flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:3,padding:"8px 0",background:"#f4f5f7",border:"none",borderRadius:10,color:"#333",fontSize:11,fontWeight:600,cursor:"pointer" },
  bottomPrimaryBtn:{ flex:1.4,display:"flex",flexDirection:"column",alignItems:"center",gap:3,padding:"8px 0",background:BLUE,border:"none",borderRadius:10,color:"#fff",fontSize:11,fontWeight:700,cursor:"pointer" },
  bottomIconBtnDisabled:{ opacity:0.4,cursor:"not-allowed" },
  bottomIconLabel:{ fontSize:11 },
  toast:{ position:"absolute",bottom:76,left:"50%",transform:"translateX(-50%)",background:"#1a1a1a",color:"#fff",padding:"10px 18px",borderRadius:999,fontSize:13,fontWeight:600,boxShadow:"0 4px 12px rgba(0,0,0,0.2)",zIndex:50,whiteSpace:"nowrap",maxWidth:"85%",overflow:"hidden",textOverflow:"ellipsis" },
  modalOverlay:{ position:"absolute",inset:0,background:"rgba(0,0,0,0.45)",display:"flex",alignItems:"flex-end",justifyContent:"center",zIndex:100,padding:0 },
  modalCard:{ background:"#fff",borderRadius:16,padding:20,width:"100%",maxWidth:340,margin:24 },
  modalTitle:{ fontSize:17,fontWeight:700,marginBottom:8 },
  modalBody:{ fontSize:14,color:"#555",lineHeight:1.5,marginBottom:18 },
  modalActions:{ display:"flex",gap:10,justifyContent:"flex-end" },
  secondaryButton:{ padding:"10px 16px",fontSize:14,fontWeight:600,borderRadius:10,border:"1px solid #d8dadf",background:"#fff",color:"#333",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:6 },
  primaryButton:{ padding:"13px 18px",fontSize:15,fontWeight:700,borderRadius:12,border:"none",background:BLUE,color:"#fff",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8,width:"100%" },
  dangerButton:{ padding:"10px 16px",fontSize:14,fontWeight:700,borderRadius:10,border:"none",background:"#c0362c",color:"#fff",cursor:"pointer" },
  iconButton:{ width:36,height:36,borderRadius:"50%",border:"none",background:"rgba(255,255,255,0.15)",color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer" },
  sheetCard:{ background:"#fff",borderRadius:"18px 18px 0 0",padding:"10px 20px 24px",width:"100%",maxWidth:480,maxHeight:"85vh",overflowY:"auto" },
  sheetHandle:{ width:36,height:4,borderRadius:999,background:"#ddd",margin:"4px auto 14px" },
  sheetThumb:{ width:"100%",maxHeight:180,objectFit:"contain",borderRadius:8,border:"1px solid #eceef1",background:"#f4f5f7",marginBottom:4 },
  sheetPrimaryBtn:{ width:"100%",marginTop:16,padding:"13px 0",fontSize:15,fontWeight:700,color:"#fff",background:BLUE,border:"none",borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",gap:8,cursor:"pointer" },
  sheetSecondaryBtn:{ width:"100%",marginTop:10,padding:"13px 0",fontSize:14,fontWeight:600,color:"#333",background:"#f4f5f7",border:"1px solid #e2e4e8",borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",gap:8,cursor:"pointer" },
  sheetCancelBtn:{ width:"100%",marginTop:14,padding:"10px 0",fontSize:14,fontWeight:600,color:"#888",background:"none",border:"none",cursor:"pointer" },
  addNewspaperRow:{ display:"flex",gap:8,marginTop:4 },
  addNewspaperBtn:{ width:46,borderRadius:10,border:"none",background:BLUE,color:"#fff",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0 },
  newspaperListWrap:{ marginTop:14,maxHeight:280,overflowY:"auto" },
  newspaperListRow:{ display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 4px",borderBottom:"1px solid #f0f1f3" },
  newspaperListName:{ fontSize:14,fontWeight:600,color:"#1a1a1a" },
  thumbDeleteBtnStatic:{ width:34,height:34,borderRadius:"50%",background:"#fdecec",color:"#c0362c",border:"none",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",flexShrink:0 },
  historyCard:{ display:"flex",alignItems:"center",gap:10,background:"#fff",borderRadius:14,padding:"14px 16px",marginBottom:10,border:"1px solid #eceef1",boxShadow:"0 1px 3px rgba(0,0,0,0.05)",cursor:"pointer" },
  historyCardLatest:{ border:`1.5px solid ${BLUE}`,boxShadow:"0 2px 8px rgba(29,78,216,0.12)" },
  historyCardTitleRow:{ display:"flex",alignItems:"center",gap:8,flexWrap:"wrap" },
  historyCardTitle:{ fontSize:15,fontWeight:700,color:"#1a1a1a" },
  latestBadge:{ fontSize:10,fontWeight:800,letterSpacing:0.4,color:"#fff",background:BLUE,borderRadius:999,padding:"2px 8px" },
  historyCardDistrict:{ fontSize:12.5,fontWeight:600,color:"#3344aa",marginTop:4 },
  historyCardSub:{ fontSize:12,color:"#888",marginTop:3 },
  previewScroll:{ flex:1,overflowY:"auto",background:"#e9eaed",padding:12 },
  previewBottomBar:{ padding:"12px 16px 18px",background:"#fff",borderTop:"1px solid #e6e7ea",flexShrink:0 },
  reportRoot:{ background:"#fff",borderRadius:10,padding:14,minHeight:200 },
  reportHeaderBar:{ background:`linear-gradient(135deg,${BLUE},#1e40c9)`,color:"#fff",borderRadius:10,padding:"13px 16px",marginBottom:16,display:"flex",alignItems:"baseline",flexWrap:"wrap",boxShadow:"0 2px 8px rgba(29,78,216,0.25)" },
  reportHeaderText:{ fontSize:15.5,fontWeight:700,letterSpacing:0.1 },
  reportHeaderSubText:{ fontSize:12.5,fontWeight:500,opacity:.92,whiteSpace:"nowrap" },
  reportCategoryBlock:{ marginBottom:20 },
  reportCategoryTitle:{ fontSize:13.5,fontWeight:700,color:"#1a2540",marginBottom:12,textAlign:"left",display:"flex",alignItems:"center",gap:8 },
  reportCategoryAccent:{ display:"inline-block",width:4,height:15,borderRadius:2,background:BLUE,flexShrink:0 },
  reportPageBlock:{ marginBottom:16 },
  reportPagePill:{ display:"inline-block",fontSize:10.5,fontWeight:700,letterSpacing:0.3,color:"#3344aa",background:"#eef2ff",borderRadius:999,padding:"3px 10px",marginBottom:8 },
  reportImagesRow:{ display:"flex",flexWrap:"wrap",justifyContent:"center",gap:14 },
  reportImageWrap:{ textAlign:"center",width:"100%",maxWidth:320 },
  reportImageCard:{ background:"#fafafb",border:"1px solid #e7e8ec",borderRadius:10,padding:6,boxShadow:"0 1px 4px rgba(0,0,0,0.05)" },
  reportImage:{ maxWidth:"100%",width:"100%",borderRadius:5,display:"block" },
  reportImageActions:{ display:"flex",gap:8,marginTop:8,justifyContent:"center" },
  reportImageActionBtn:{ display:"flex",alignItems:"center",gap:4,fontSize:12,fontWeight:600,color:BLUE,background:"#eef2ff",border:"none",borderRadius:8,padding:"6px 12px",cursor:"pointer" },
  reportImageActionBtnDanger:{ display:"flex",alignItems:"center",gap:4,fontSize:12,fontWeight:600,color:"#c0362c",background:"#fdecec",border:"none",borderRadius:8,padding:"6px 12px",cursor:"pointer" },
};