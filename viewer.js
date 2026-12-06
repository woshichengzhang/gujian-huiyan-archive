"use strict";

const data = window.GUJIAN;
const canvas = document.querySelector("#model");
const stage = document.querySelector("#stage");
const ctx = canvas.getContext("2d");
const marker = document.querySelector("#pin");
const desc = document.querySelector("#view-desc");
const viewName = document.querySelector("#modeName");
const projection = document.querySelector("#modeProjection");
const modelLink = document.querySelector("#downloadModel");
const modes = {
  overall: { name: "建筑模型", desc: "整体轴测与构件关系", projection: "轴测 · IFC 建筑构件", file: "GH001-Revit-compatible-overall.ifc", link: "下载 IFC 模型", yaw: -0.59, pitch: 0.37 },
  cut: { name: "透视剖切", desc: "移除前坡屋面，查看梁柱连接", projection: "透视 · IFC 剖切构件", file: "GH001-Revit-compatible-cutaway.ifc", link: "下载 IFC 剖切模型", yaw: -0.48, pitch: 0.38 },
  cloud: { name: "点云模型", desc: "用模拟表面采样点查看整体几何", projection: "透视 · PLY 演示点云", file: "GH001-schematic-point-cloud.ply", link: "下载 PLY 点云", yaw: -0.59, pitch: 0.37 },
};
const home = [0, 2.62, 0];
const view = { mode: "overall", yaw: modes.overall.yaw, pitch: modes.overall.pitch, zoom: 1, focus: home };
const pointers = new Map();
let scheduled = false;
let w = 0;
let h = 0;

function fittedZoom(zoom) {
  return Math.max(0.60, Math.min(2.40, zoom));
}

function buildProjection() {
  const sinYaw = Math.sin(view.yaw);
  const cosYaw = Math.cos(view.yaw);
  const sinPitch = Math.sin(view.pitch);
  const cosPitch = Math.cos(view.pitch);
  const scale = Math.min(w / 15.1, h / 8.2) * view.zoom;
  const perspective = view.mode !== "overall";
  return ([x, y, z]) => {
    x -= view.focus[0];
    y -= view.focus[1];
    z -= view.focus[2];
    const cameraX = cosYaw * x - sinYaw * z;
    const cameraZ = sinYaw * x + cosYaw * z;
    const cameraY = cosPitch * y - sinPitch * cameraZ;
    const depth = sinPitch * y + cosPitch * cameraZ;
    const distance = perspective ? 29 / Math.max(13, 29 - depth) : 1;
    return [w * 0.50 + cameraX * scale * distance, h * 0.50 - cameraY * scale * distance, depth];
  };
}

function grid(project) {
  ctx.beginPath();
  for (let i = -9; i <= 9; i += 1) {
    const a = project([i, -0.27, -7]);
    const b = project([i, -0.27, 7]);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  for (let i = -7; i <= 7; i += 1) {
    const a = project([-9, -0.27, i]);
    const b = project([9, -0.27, i]);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
  }
  ctx.strokeStyle = view.mode === "cloud" ? "#38534d70" : "#7a8d7838";
  ctx.lineWidth = 0.7;
  ctx.stroke();
}

function litColor(hex, multiplier) {
  const color = Number.parseInt(hex.slice(1), 16);
  const tint = (v) => Math.min(255, Math.round(v * multiplier));
  return "rgb(" + [tint(color >>> 16), tint((color >>> 8) & 255), tint(color & 255)].join(",") + ")";
}

function model(project) {
  const strips = [];
  const selected = view.mode === "cut";
  for (const part of data.parts) {
    if (selected && part.cut) continue;
    if (!selected && (part.n === "Roof purlin" || part.n === "Longitudinal ridge beam")) continue;
    const v = part.v.map(project);
    const faces = part.g === "tile" ? [part.f[1]] : part.f;
    for (let index = 0; index < faces.length; index += 1) {
      const points = faces[index].map((i) => v[i]);
      const [a,b,c] = points;
      // The authored surface rings are inward, so positive viewport winding faces the viewer.
      const winding = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (winding < 0.015) continue;
      const depth = points.reduce((total, point) => total + point[2], 0) / points.length + (part.g === "tile" ? 0.015 : 0);
      const shade = part.g === "tile" ? 1.01 : ([0.77,1.14,0.82,0.98,0.91,1.02][index % 6]);
      strips.push({points, depth, fill:litColor(part.c, shade), element:part.id, tile:part.g==="tile"});
    }
  }
  strips.sort((a, b) => a.depth - b.depth);
  for (const f of strips) {
    ctx.beginPath();
    f.points.forEach((v, i) => { if (i === 0) ctx.moveTo(v[0], v[1]); else ctx.lineTo(v[0], v[1]); });
    ctx.closePath();
    ctx.fillStyle = f.fill;
    ctx.fill();
    if (!f.tile) {
      ctx.strokeStyle = f.element === "B-01" ? "#f1b978" : "#273c3377";
      ctx.lineWidth = f.element === "B-01" ? 1.1 : 0.46;
      ctx.stroke();
    }
  }
}

function cloud(project) {
  const stride = w < 620 ? 2 : 1;
  for (const [min, max, color] of [
    [-1, 0.40, "#88b5a794"],
    [0.40, 3.7, "#65cfc3b0"],
    [3.7, 8, "#e7bf7eb0"],
  ]) {
    ctx.fillStyle = color;
    const size = Math.min(1.9, 1.0 + view.zoom * .26);
    for (let i = 0; i < data.points.length; i += stride) {
      const p = data.points[i];
      if (p[1] < min || p[1] >= max) continue;
      const [x,y] = project(p);
      if (x >= 0 && x < w && y >= 0 && y < h) ctx.fillRect(x, y, size, size);
    }
  }
}

function draw() {
  scheduled = false;
  const box = canvas.getBoundingClientRect();
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  w = box.width;
  h = box.height;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w*ratio) || canvas.height !== Math.round(h*ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  const project = buildProjection();
  grid(project);
  if (view.mode === "cloud") cloud(project);
  else model(project);
  const [x,y] = project(data.anchor);
  marker.hidden = x < 4 || y < 4 || x > w - 14 || y > h - 4;
  marker.style.left = x + "px";
  marker.style.top = y + "px";
}

function schedule() {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(draw);
  }
}

function resetView() {
  const start = modes[view.mode];
  Object.assign(view,{yaw:start.yaw,pitch:start.pitch,zoom:1,focus:home});
  schedule();
}

function setMode(mode) {
  view.mode = mode;
  const details = modes[mode];
  desc.textContent = details.desc;
  viewName.textContent = details.name;
  projection.textContent = details.projection;
  modelLink.href = "./" + details.file;
  modelLink.textContent = details.link;
  document.querySelectorAll(".mode").forEach((button) =>
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  stage.classList.toggle("cloud",mode === "cloud");
  resetView();
}

document.querySelectorAll(".mode").forEach((button) => button.addEventListener("click",() => setMode(button.dataset.mode)));
canvas.addEventListener("pointerdown", (event) => {
  pointers.set(event.pointerId,[event.clientX,event.clientY]);
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", (event) => {
  const old = pointers.get(event.pointerId);
  if (!old) return;
  const current = [event.clientX,event.clientY];
  if (pointers.size === 2) {
    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
    const dist = (v) => Math.hypot(v[0]-other[0],v[1]-other[1]);
    if (dist(old) > 4) view.zoom = fittedZoom(view.zoom * dist(current) / dist(old));
  } else if (pointers.size === 1) {
    view.yaw -= (current[0]-old[0]) * 0.008;
    view.pitch = Math.max(-0.19,Math.min(0.92, view.pitch + (current[1]-old[1]) * 0.006));
  }
  pointers.set(event.pointerId,current);
  schedule();
});
for (const event of ["pointerup","pointercancel","lostpointercapture"]) {
  canvas.addEventListener(event, (input) => pointers.delete(input.pointerId));
}
function changeZoom(factor) {
  view.zoom = fittedZoom(view.zoom * factor);
  schedule();
}
canvas.addEventListener("wheel", (event) => {
  if (!event.ctrlKey && !event.metaKey && document.activeElement !== canvas) return;
  event.preventDefault();
  changeZoom(Math.exp(-event.deltaY * 0.001));
}, {passive:false});
canvas.addEventListener("keydown", (event) => {
  const keys = {ArrowLeft:()=>view.yaw += .12, ArrowRight:()=>view.yaw -= .12,
    ArrowUp:()=>view.pitch=Math.max(-.19,view.pitch-.1), ArrowDown:()=>view.pitch=Math.min(.92,view.pitch+.1),
    "+":()=>changeZoom(1.18), "=":()=>changeZoom(1.18), "-":()=>changeZoom(1/1.18), Home:resetView};
  if (keys[event.key]) { event.preventDefault(); keys[event.key](); schedule(); }
});
document.querySelector("#zoomOut").onclick = () => changeZoom(1/1.19);
document.querySelector("#zoomIn").onclick = () => changeZoom(1.19);
document.querySelector("#reset").onclick = resetView;
document.querySelector("#locate").onclick = () => {
  setMode("cut");
  view.focus = [data.anchor[0] - .18, data.anchor[1] - .22, data.anchor[2]];
  view.yaw = -0.24;
  view.pitch = 0.16;
  view.zoom = 1.85;
  schedule();
  stage.scrollIntoView({block:"nearest"});
  marker.focus({preventScroll:true});
};

const detail = document.querySelector("#detail");
const image = document.querySelector("#largePhoto");
const caption = document.querySelector("#detail-caption");
const magnify = document.querySelector("#magnify");
const detailViews = {
  visual: ["S01-visual.jpg","木梁表面模拟伤痕","示意伤痕位于梁端外侧。后续按同一位置复查外观并量测范围。"],
  cloud: ["S01-point-cloud.jpg","木梁外表面的点云位置","点云用于对齐外轮廓和定位 S-01。不能据此判断木梁内部状况。"],
  bim: ["S01-BIM.jpg","BIM 构件上的伤痕范围标记","示例记录 S-01 挂接 B-01 大梁，后续补录检测依据、范围与复核状态。"],
};
function showDetail(kind) {
  const [file,alt,copy] = detailViews[kind];
  image.src = "./" + file;
  image.alt = alt;
  caption.textContent = copy;
  document.querySelectorAll("[data-detail]").forEach((button) =>
    button.setAttribute("aria-pressed",String(button.dataset.detail === kind)));
  image.parentElement.classList.remove("is-zoom");
  magnify.setAttribute("aria-pressed","false");
  magnify.textContent = "再放大";
}
function openDetail() {
  showDetail(view.mode === "cloud" ? "cloud" : view.mode === "cut" ? "bim" : "visual");
  detail.showModal();
}
marker.onclick = openDetail;
document.querySelector("#detailPhoto").onclick = () => { showDetail("visual"); detail.showModal(); };
document.querySelectorAll("[data-detail]").forEach((button) =>
  button.onclick = () => showDetail(button.dataset.detail));
magnify.onclick = () => {
  const zoomed = image.parentElement.classList.toggle("is-zoom");
  magnify.setAttribute("aria-pressed",String(zoomed));
  magnify.textContent = zoomed ? "还原图片" : "再放大";
};

const sharing = document.querySelector("#sharing");
const shareStatus = document.querySelector("#copyStatus");
const shareButton = document.querySelector("#share");
const qrImage = document.querySelector("#qrImage");
shareButton.hidden = location.protocol === "file:";
shareButton.onclick = () => {
  shareStatus.textContent = "";
  document.querySelector("#shareLink").textContent = new URL("./",location.href).href;
  qrImage.onload = () => { qrImage.hidden = false; };
  qrImage.onerror = () => { qrImage.hidden = true; };
  qrImage.src = "./gujian-public-qr.png";
  sharing.showModal();
};
document.querySelector("#copyLink").onclick = async () => {
  const value = document.querySelector("#shareLink").textContent;
  try {
    await navigator.clipboard.writeText(value);
    shareStatus.textContent = "访问链接已复制";
  } catch {
    shareStatus.textContent = "请长按上方链接复制";
  }
};
document.querySelectorAll("[data-close]").forEach((button) => button.onclick = () => button.closest("dialog").close());
for (const dialog of [detail,sharing]) {
  dialog.addEventListener("click",(event) => { if (event.target === dialog) dialog.close(); });
}
new ResizeObserver(schedule).observe(canvas);
setMode("overall");
