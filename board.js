const api = acquireVsCodeApi(),
  $ = (id) => document.getElementById(id),
  canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d");
const tools =
  "select hand pen eraser text line arrow rect round ellipse diamond".split(
    " ",
  );
let items = [],
  selected = new Set(),
  past = [],
  future = [],
  tool = "pen",
  x = 0,
  y = 0,
  z = 1,
  grid = true,
  fill = false,
  space = false,
  drag = null,
  typing = null,
  lastPaste = null,
  frame,
  saveTimer;
const send = (type, data) => api.postMessage({ type, data }),
  data = () => ({ items, x, y, z, grid }),
  persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => send("draft", data()), 160);
  };
const snapshot = () => JSON.stringify(items);
// Selection indices belong only to the matching item snapshot.
function selectionIndices() {
  const indices = [];
  if (selected.size)
    items.forEach((item, index) => {
      if (selected.has(item)) indices.push(index);
    });
  return indices;
}
const historyState = () => ({
  drawing: snapshot(),
  indices: selectionIndices(),
});
function record(before) {
  if (before.drawing === snapshot()) return;
  past.push(before);
  if (past.length > 80) past.shift();
  future = [];
  send("draft", data());
  render();
}
function historyStep(from, to) {
  if (!from.length || drag) return;
  to.push(historyState());
  const { drawing, indices } = from.pop();
  items = JSON.parse(drawing);
  selected = new Set(indices.map((index) => items[index]));
  if (selected.size) tool = "select";
  send("draft", data());
  render();
}
const box = ([a, b], [c, d]) => [
  Math.min(a, c),
  Math.min(b, d),
  Math.max(a, c),
  Math.max(b, d),
];
const combine = ([a, b, c, d], [e, f, g, h]) => [
  Math.min(a, e),
  Math.min(b, f),
  Math.max(c, g),
  Math.max(d, h),
];
const pad = ([a, b, c, d], n) => [a - n, b - n, c + n, d + n];
const inside = ([x, y], [a, b, c, d]) => x >= a && x <= c && y >= b && y <= d;
const font = (s) => 12 + 4 * s.w + "px sans-serif";
function localBounds(s) {
  const [a, b] = s.p[0];
  if (s.t === "text") {
    ctx.font = font(s);
    return [a, b, a + ctx.measureText(s.label).width, b + 14 + 4 * s.w];
  }
  return pad(
    s.p.reduce((r, [u, v]) => combine(r, [u, v, u, v]), [a, b, a, b]),
    s.t === "arrow" ? Math.max(12, s.w * 4) : s.w / 2,
  );
}
// Keep paths editable in their original coordinate system.
const matrixOf = (s) => new DOMMatrix(s.matrix);
const mapPoint = ({ a, b, c, d, e, f }, [u, v]) => [
  a * u + c * v + e,
  b * u + d * v + f,
];
function bounds(s) {
  const local = localBounds(s);
  if (!s.matrix) return local;
  const m = matrixOf(s),
    [l, t, r, b] = local;
  if (["pen", "arrow", "line"].includes(s.t)) {
    const [u, v] = mapPoint(m, s.p[0]);
    const rect = s.p.reduce(
      (rect, p) => {
        const [a, b] = mapPoint(m, p);
        return combine(rect, [a, b, a, b]);
      },
      [u, v, u, v],
    );
    const radius = s.t === "arrow" ? Math.max(12, s.w * 4) : s.w / 2;
    const dx = radius * Math.hypot(m.a, m.c),
      dy = radius * Math.hypot(m.b, m.d);
    return [rect[0] - dx, rect[1] - dy, rect[2] + dx, rect[3] + dy];
  }
  const center = mapPoint(m, [(l + r) / 2, (t + b) / 2]);
  const w = (r - l) / 2,
    h = (b - t) / 2;
  const extent =
    s.t === "ellipse" ? Math.hypot : (a, b) => Math.abs(a) + Math.abs(b);
  const dx = extent(m.a * w, m.c * h),
    dy = extent(m.b * w, m.d * h);
  return [center[0] - dx, center[1] - dy, center[0] + dx, center[1] + dy];
}
const all = (list) => list.map(bounds).reduce(combine);
const menu = $("transformMenu");
function selectionFrame() {
  const content = all([...selected]);
  const rect = pad(content, 6 / z);
  const [l, t, r, b] = rect,
    cx = (l + r) / 2,
    cy = (t + b) / 2;
  const below =
    t * z + y - 42 <
    document.querySelector("nav").getBoundingClientRect().bottom;
  const edge = below ? b : t;
  return {
    rect,
    content,
    cx,
    cy,
    edge,
    handle: [cx, edge + (below ? 32 : -32) / z],
  };
}
function grips({ rect: [l, t, r, b], cx, cy }) {
  const result = [];
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1]) {
      if (!i && !j) continue;
      if ((!i && (r - l) * z < 24) || (!j && (b - t) * z < 24)) continue;
      const cursor = !i
        ? "ns-resize"
        : !j
          ? "ew-resize"
          : i === j
            ? "nwse-resize"
            : "nesw-resize";
      result.push({
        i,
        j,
        u: i < 0 ? l : i ? r : cx,
        v: j < 0 ? t : j ? b : cy,
        cursor,
      });
    }
  return result;
}
function selectionTarget([x0, y0], shiftKey) {
  if (!selected.size) return;
  const frame = selectionFrame();
  const [a, b] = frame.handle;
  if (Math.hypot(x0 - a, y0 - b) * z <= 14)
    return { kind: "rotate", cursor: "grab", frame };
  const grip = grips(frame).find(
    ({ u, v }) => Math.max(Math.abs(x0 - u), Math.abs(y0 - v)) * z <= 6,
  );
  if (grip) return { kind: "resize", frame, ...grip };
  if (!shiftKey && inside([x0, y0], frame.rect))
    return { kind: "move", cursor: "move" };
}
function resizeSelection(dx, dy, locked) {
  const {
    frame: {
      content: [l, t, r, b],
    },
    base,
    i,
    j,
  } = drag;
  const w = Math.max(r - l, 1e-9),
    h = Math.max(b - t, 1e-9);
  // The six-pixel selection padding stays fixed while the drawing scales.
  const ax = i < 0 ? r : l,
    ay = j < 0 ? b : t;
  const minX = Math.min(1, 2 / (z * w)),
    minY = Math.min(1, 2 / (z * h));
  let sx = Math.max(minX, 1 + (i * dx) / w),
    sy = Math.max(minY, 1 + (j * dy) / h);
  if (locked && i && j) {
    sx = sy = Math.max(
      minX,
      minY,
      1 + (i * dx * w + j * dy * h) / (w * w + h * h),
    );
  }
  const op = new DOMMatrix([sx, 0, 0, sy, ax * (1 - sx), ay * (1 - sy)]);
  if (sx !== 1 || sy !== 1 || drag.changed) {
    applyTransform(base, op);
    drag.changed = true;
  }
}
function drawSelection() {
  const rotating = drag?.kind === "rotate";
  const {
    rect: [l, t, r, b],
    cx,
    cy,
    edge,
    handle: [hx, hy],
  } = rotating ? drag.frame : selectionFrame();
  ctx.save();
  if (rotating) {
    ctx.translate(cx, cy);
    ctx.rotate((drag.angle * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }
  ctx.setLineDash([5 / z, 3 / z]);
  ctx.strokeRect(l, t, r - l, b - t);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(cx, edge);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.fillStyle = "#202c40";
  for (const { u, v } of grips({ rect: [l, t, r, b], cx, cy })) {
    ctx.fillRect(u - 3.5 / z, v - 3.5 / z, 7 / z, 7 / z);
    ctx.strokeRect(u - 3.5 / z, v - 3.5 / z, 7 / z, 7 / z);
  }
  ctx.translate(hx, hy);
  ctx.scale(1 / z, 1 / z);
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0.4, 5.85);
  ctx.lineTo(5, -7);
  ctx.moveTo(5.45, -2.5);
  ctx.lineTo(1, -2.5);
  ctx.stroke();
  ctx.restore();
}
function originals() {
  return [...selected].map((s) => [s, matrixOf(s)]);
}
function transformGroup({ cx, cy }, base, degrees, flip) {
  const op = new DOMMatrix()
    .translate(cx, cy)
    .rotate(degrees)
    .scale(flip === "x" ? -1 : 1, flip === "y" ? -1 : 1)
    .translate(-cx, -cy);
  applyTransform(base, op);
}
function applyTransform(base, op) {
  for (const [s, m] of base) {
    const { a, b, c, d, e, f } = op.multiply(m);
    s.matrix = [a, b, c, d, e, f];
  }
}
function showMenu(e) {
  const p = point(e);
  if (!selected.size || !inside(p, selectionFrame().rect)) {
    const s = hit(p);
    if (!s) return;
    choose("select");
    selected = new Set([s]);
  }
  menu.hidden = false;
  menu.style.left =
    Math.max(0, Math.min(e.clientX, innerWidth - menu.offsetWidth)) + "px";
  menu.style.top =
    Math.max(0, Math.min(e.clientY, innerHeight - menu.offsetHeight)) + "px";
  render();
}
menu.onclick = (e) => {
  const btn = e.target.closest("button");
  if (!btn || !selected.size) return;
  menu.hidden = true;
  change(() =>
    transformGroup(
      selectionFrame(),
      originals(),
      Number(btn.dataset.angle || 0),
      btn.dataset.flip,
    ),
  );
};
window.addEventListener(
  "pointerdown",
  (e) => {
    if (!menu.contains(e.target)) menu.hidden = true;
  },
  true,
);
function path(s) {
  const r = new Path2D(),
    [p, q] = s.p,
    [a, b] = p,
    [c, d] = q || p,
    [u, v, U, V] = box(p, q || p),
    w = U - u,
    h = V - v;
  switch (s.t) {
    case "rect":
      r.rect(u, v, w, h);
      break;
    case "round":
      r.roundRect(u, v, w, h, Math.min(14, w / 3, h / 3));
      break;
    case "ellipse":
      r.ellipse(u + w / 2, v + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case "diamond":
      r.moveTo(u + w / 2, v);
      r.lineTo(U, v + h / 2);
      r.lineTo(u + w / 2, V);
      r.lineTo(u, v + h / 2);
      r.closePath();
      break;
    default:
      r.moveTo(a, b);
      for (let i = 1; i < s.p.length; i++) r.lineTo(...s.p[i]);
      if (s.p.length === 1) r.lineTo(a + 0.001, b);
      if (s.t === "arrow") {
        const angle = Math.atan2(d - b, c - a),
          len = Math.max(12, 4 * s.w);
        for (const t of [angle - 0.48, angle + 0.48]) {
          r.moveTo(c, d);
          r.lineTo(c - len * Math.cos(t), d - len * Math.sin(t));
        }
      }
  }
  return r;
}
function paint(g, s) {
  g.save();
  if (s.matrix) g.transform(...s.matrix);
  paintLocal(g, s);
  g.restore();
}
function paintLocal(g, s) {
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = g.fillStyle = s.color;
  g.lineWidth = s.w;
  if (s.t === "text") {
    g.font = font(s);
    g.textBaseline = "top";
    g.fillText(s.label, ...s.p[0]);
    return;
  }
  const r = path(s);
  if (s.fill) g.fill(r);
  g.stroke(r);
}
function hit(p) {
  ctx.save();
  ctx.resetTransform();
  ctx.lineCap = ctx.lineJoin = "round";
  const found = items.findLast((s) => {
    if (!inside(p, pad(bounds(s), 5 / z))) return false;
    const local = s.matrix ? mapPoint(matrixOf(s).inverse(), p) : p;
    if (s.t === "text") return inside(local, localBounds(s));
    ctx.lineWidth = s.matrix ? s.w : s.w + 10 / z;
    const r = path(s);
    if (
      ctx.isPointInStroke(r, ...local) ||
      (s.fill && ctx.isPointInPath(r, ...local))
    )
      return true;
    if (!s.matrix) return false;
    const world = new Path2D();
    world.addPath(r, matrixOf(s));
    ctx.lineWidth = 10 / z;
    return ctx.isPointInStroke(world, ...p);
  });
  ctx.restore();
  return found;
}
function render() {
  if (!frame) frame = requestAnimationFrame(draw);
}
function draw() {
  frame = null;
  const dpi = devicePixelRatio,
    W = innerWidth,
    H = innerHeight;
  if (
    canvas.width !== Math.round(W * dpi) ||
    canvas.height !== Math.round(H * dpi)
  ) {
    canvas.width = Math.round(W * dpi);
    canvas.height = Math.round(H * dpi);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
  }
  ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (grid) {
    let step = 32 * z;
    while (step < 18) step *= 2;
    while (step > 68) step /= 2;
    ctx.beginPath();
    for (let a = x % step; a < W; a += step) {
      ctx.moveTo(a, 0);
      ctx.lineTo(a, H);
    }
    for (let b = y % step; b < H; b += step) {
      ctx.moveTo(0, b);
      ctx.lineTo(W, b);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#292c34";
    ctx.stroke();
  }
  ctx.translate(x, y);
  ctx.scale(z, z);
  items.forEach((s) => paint(ctx, s));
  ctx.lineWidth = 1.3 / z;
  ctx.strokeStyle = "#83bbff";
  ctx.fillStyle = "#73acff24";
  function outline([a, b, c, d], shade) {
    if (shade) ctx.fillRect(a, b, c - a, d - b);
    ctx.strokeRect(a, b, c - a, d - b);
  }
  if (selected.size) drawSelection();
  if (drag?.kind === "box") outline(box(drag.start, drag.end), true);
  $("zoom").textContent = Math.round(z * 100) + "%";
  $("hint").textContent = selected.size
    ? drag?.kind === "rotate"
      ? Math.round(drag.angle) + "° · Shift 吸附 15° · Esc 取消"
      : "已选 " + selected.size + " 项 · 拖方块缩放 · Shift 等比 · 拖圆柄旋转"
    : $("" + tool).title.split(" ")[0] +
      "　滚轮缩放 · 空格拖动平移 · V 框选 · F 全览";
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  for (const t of tools) $(t).classList.toggle("on", tool === t);
  $("grid").classList.toggle("on", grid);
  $("fill").classList.toggle("on", fill);
  canvas.style.cursor =
    drag?.kind === "move"
      ? "move"
      : drag?.kind === "resize"
        ? drag.cursor
        : drag?.kind === "pan" || drag?.kind === "rotate"
          ? "grabbing"
          : space || tool === "hand"
            ? "grab"
            : tool === "select"
              ? "default"
              : tool === "text"
                ? "text"
                : "crosshair";
}
function zoom(n, a = innerWidth / 2, b = innerHeight / 2) {
  if (drag) return;
  n = Math.max(0.05, Math.min(32, n));
  x = a - ((a - x) * n) / z;
  y = b - ((b - y) * n) / z;
  z = n;
  render();
  persist();
}
function fit() {
  if (!items.length) {
    x = y = 0;
    z = 1;
  } else {
    const [a, b, c, d] = all(items),
      top = document.querySelector("nav").getBoundingClientRect().bottom + 30;
    z = Math.max(
      0.05,
      Math.min(
        4,
        (innerWidth - 80) / (c - a || 1),
        (innerHeight - top - 80) / (d - b || 1),
      ),
    );
    x = (innerWidth - (a + c) * z) / 2;
    y = (innerHeight + top - 80 - (b + d) * z) / 2;
  }
  render();
  persist();
}
canvas.onwheel = (e) => {
  menu.hidden = true;
  e.preventDefault();
  zoom(
    z *
      Math.exp(
        -Math.max(-400, Math.min(400, e.deltaY * (e.deltaMode ? 16 : 1))) *
          0.0016,
      ),
    e.clientX,
    e.clientY,
  );
};
canvas.oncontextmenu = (e) => {
  e.preventDefault();
  e.stopPropagation();
};
const point = (e) => [(e.clientX - x) / z, (e.clientY - y) / z];
const shape = (p) => ({
  t: tool,
  p: [p],
  color: $("color").value,
  w: +$("size").value,
  fill: fill && ["rect", "round", "ellipse", "diamond"].includes(tool),
});
function choose(t) {
  if (drag) return;
  tool = t;
  if (t !== "select") selected.clear();
  render();
}
const entry = $("entry");
function edit(s) {
  const [u, v] = mapPoint(matrixOf(s), s.p[0]);
  typing = s;
  entry.value = s.label || "";
  entry.style.display = "block";
  entry.style.left = Math.max(0, Math.min(innerWidth - 254, u * z + x)) + "px";
  entry.style.top = Math.max(0, Math.min(innerHeight - 40, v * z + y)) + "px";
  entry.focus();
  entry.select();
}
entry.onblur = () => {
  if (typing && entry.value.trim()) {
    const prev = historyState();
    typing.label = entry.value;
    if (!items.includes(typing)) items.push(typing);
    record(prev);
  }
  typing = null;
  entry.style.display = "none";
  render();
};
canvas.ondblclick = (e) => {
  if (tool === "select") {
    const s = hit(point(e));
    if (s?.t === "text") edit(s);
  }
};
function shift(list, dx, dy) {
  for (const s of list) {
    if (s.matrix) {
      s.matrix[4] += dx;
      s.matrix[5] += dy;
      continue;
    }
    for (const p of s.p) {
      p[0] += dx;
      p[1] += dy;
    }
  }
}
function erase(p) {
  const s = hit(p);
  if (s) items.splice(items.indexOf(s), 1);
}
canvas.onpointerdown = (e) => {
  if (drag) return;
  document.activeElement.blur();
  const p = point(e),
    pan = space || e.button !== 0 || tool === "hand";
  if (!pan && tool === "text") {
    e.preventDefault();
    edit(shape(p));
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  drag = {
    id: e.pointerId,
    start: p,
    end: p,
    kind: pan ? "pan" : tool,
    px: e.clientX - x,
    py: e.clientY - y,
    before: pan ? null : historyState(),
    right: e.button === 2 && !space,
    origin: [e.clientX, e.clientY],
  };
  if (!pan) {
    if (tool === "select") {
      const handle = selectionTarget(p, e.shiftKey);
      if (handle?.kind === "move") {
        drag.kind = "move";
        render();
        return;
      }
      if (handle) {
        const { frame } = handle;
        Object.assign(drag, {
          ...handle,
          base: originals(),
          angle: 0,
          initial: Math.atan2(p[1] - frame.cy, p[0] - frame.cx),
        });
        render();
        return;
      }
      const s = hit(p);
      if (s) {
        if (e.shiftKey && selected.has(s)) {
          selected.delete(s);
          drag.kind = "noop";
        } else {
          if (!selected.has(s) && !e.shiftKey) selected.clear();
          selected.add(s);
          drag.before.indices = selectionIndices();
          drag.kind = "move";
        }
      } else {
        if (!e.shiftKey) selected.clear();
        drag.kind = "box";
        drag.base = [...selected];
      }
    } else if (tool === "eraser") erase(p);
    else {
      drag.obj = shape([...p]);
      if (tool !== "pen") drag.obj.p.push([...p]);
      items.push(drag.obj);
    }
  }
  render();
};
canvas.onpointermove = (e) => {
  if (!drag && tool === "select" && !space)
    canvas.style.cursor =
      selectionTarget(point(e), e.shiftKey)?.cursor ?? "default";
  if (!drag || drag.id !== e.pointerId) return;
  const p = point(e),
    [a, b] = drag.start,
    dx = p[0] - a,
    dy = p[1] - b;
  switch (drag.kind) {
    case "pan":
      if (
        drag.right &&
        Math.hypot(e.clientX - drag.origin[0], e.clientY - drag.origin[1]) < 4
      )
        break;
      drag.right = false;
      x = e.clientX - drag.px;
      y = e.clientY - drag.py;
      break;
    case "resize":
      resizeSelection(dx, dy, e.shiftKey);
      break;
    case "rotate": {
      const { cx, cy } = drag.frame;
      let degrees =
        ((Math.atan2(p[1] - cy, p[0] - cx) - drag.initial) * 180) / Math.PI;
      degrees = ((degrees + 540) % 360) - 180;
      drag.angle = e.shiftKey ? Math.round(degrees / 15) * 15 : degrees;
      if (drag.angle || drag.changed) {
        transformGroup(drag.frame, drag.base, drag.angle);
        drag.changed = true;
      }
      break;
    }
    case "box": {
      const [l, t, r, bottom] = box(drag.start, p);
      selected = new Set(drag.base);
      if (Math.hypot(dx, dy) * z > 3)
        for (const s of items) {
          const [u, v, U, V] = bounds(s);
          if (u <= r && v <= bottom && U >= l && V >= t) selected.add(s);
        }
      break;
    }
    case "move":
      shift(selected, p[0] - drag.end[0], p[1] - drag.end[1]);
      break;
    case "noop":
      break;
    case "eraser":
      erase(p);
      break;
    case "pen":
      if (Math.hypot(p[0] - drag.end[0], p[1] - drag.end[1]) * z > 0.4)
        drag.obj.p.push(p);
      break;
    default:
      if (e.shiftKey) {
        if (["line", "arrow"].includes(tool)) {
          const rad =
            (Math.round((Math.atan2(dy, dx) * 4) / Math.PI) * Math.PI) / 4;
          p[0] = a + Math.cos(rad) * Math.hypot(dx, dy);
          p[1] = b + Math.sin(rad) * Math.hypot(dx, dy);
        } else {
          const m = Math.max(Math.abs(dx), Math.abs(dy));
          p[0] = a + Math.sign(dx || 1) * m;
          p[1] = b + Math.sign(dy || 1) * m;
        }
      }
      drag.obj.p[1] = p;
  }
  drag.end = p;
  render();
};
function finish(e) {
  if (!drag || (e && e.pointerId !== drag.id)) return;
  if (e?.type === "pointerup") canvas.onpointermove(e);
  if (drag.obj && drag.kind !== "pen") {
    const distance =
      Math.hypot(drag.end[0] - drag.start[0], drag.end[1] - drag.start[1]) * z;
    if (distance < 2) items.pop();
    else if (e?.type === "pointerup") {
      selected = new Set([drag.obj]);
      tool = "select";
    }
  }
  const contextClick = drag.right && e?.type === "pointerup";
  if (drag.before) record(drag.before);
  else persist();
  drag = null;
  if (contextClick) showMenu(e);
  render();
}
canvas.onpointerup =
  canvas.onpointercancel =
  canvas.onlostpointercapture =
    finish;

function change(fn) {
  const before = historyState();
  fn();
  record(before);
  render();
}
const boardId = crypto.randomUUID();
const clipboardPrefix = "InkGrid/1:";
function copySelection(e) {
  if (typing || drag || !selected.size || !e.clipboardData) return;
  const payload = {
    source: boardId,
    id: crypto.randomUUID(),
    items: items.filter((s) => selected.has(s)),
  };
  const raw = clipboardPrefix + JSON.stringify(payload);
  if (raw.length > 32e6) {
    e.preventDefault();
    send("clipTooLarge");
    return;
  }
  e.clipboardData.setData("text/plain", raw);
  e.preventDefault();
  if (e.type === "cut") remove();
}
window.addEventListener("copy", copySelection);
window.addEventListener("cut", copySelection);
window.addEventListener("paste", (e) => {
  if (typing || drag || !e.clipboardData) return;
  const raw = e.clipboardData.getData("text/plain");
  if (!raw.startsWith(clipboardPrefix)) return;
  e.preventDefault();
  let payload;
  try {
    if (raw.length > 32e6) throw Error();
    payload = JSON.parse(raw.slice(clipboardPrefix.length));
    if (
      !Array.isArray(payload.items) ||
      !payload.items.length ||
      typeof payload.id !== "string" ||
      !payload.items.every(valid)
    )
      throw Error();
  } catch {
    send("invalid");
    return;
  }
  const [l, t, r, b] = all(payload.items);
  const cx = (l + r) / 2,
    cy = (t + b) / 2;
  const top = document.querySelector("nav").getBoundingClientRect().bottom;
  const repeat =
    lastPaste?.id === payload.id &&
    lastPaste.x === x &&
    lastPaste.y === y &&
    lastPaste.z === z;
  const centered =
    payload.source !== boardId ||
    !inside([cx * z + x, cy * z + y], [0, top, innerWidth, innerHeight - 60]);
  const count = repeat ? lastPaste.count + 1 : centered ? 0 : 1;
  const offset = (20 * count) / z;
  paste(
    payload.items,
    offset + (centered ? (innerWidth / 2 - x) / z - cx : 0),
    offset + (centered ? ((innerHeight + top - 60) / 2 - y) / z - cy : 0),
  );
  lastPaste = { id: payload.id, x, y, z, count };
});
function paste(list, dx = 20 / z, dy = 20 / z) {
  if (!list.length) return;
  change(() => {
    const copies = structuredClone(list);
    shift(copies, dx, dy);
    items.push(...copies);
    selected = new Set(copies);
    choose("select");
  });
}
function remove() {
  change(() => {
    items = items.filter((s) => !selected.has(s));
    selected.clear();
  });
}
function exportPng() {
  if (!items.length) return;
  const [a, b, c, d] = pad(all(items), 24),
    k = Math.min(
      2,
      8192 / (c - a),
      8192 / (d - b),
      Math.sqrt(24e6 / ((c - a) * (d - b))),
    );
  const output = document.createElement("canvas");
  output.width = Math.ceil((c - a) * k);
  output.height = Math.ceil((d - b) * k);
  const g = output.getContext("2d");
  g.fillStyle = "#17191f";
  g.fillRect(0, 0, output.width, output.height);
  g.scale(k, k);
  g.translate(-a, -b);
  items.forEach((s) => paint(g, s));
  send("png", output.toDataURL().split(",")[1]);
}
const actions = {
  undo: () => historyStep(past, future),
  redo: () => historyStep(future, past),
  out: () => zoom(z / 1.2),
  plus: () => zoom(z * 1.2),
  zoom: () => zoom(1),
  fit,
  grid: () => {
    grid = !grid;
    render();
    persist();
  },
  fill: () => {
    fill = !fill;
    change(() => {
      for (const s of selected)
        if (["rect", "round", "ellipse", "diamond"].includes(s.t))
          s.fill = fill;
    });
  },
  save: () => send("save", data()),
  png: exportPng,
  open: () => send("open"),
  clear: () => send("clear"),
};
for (const t of tools) $(t).onclick = () => choose(t);
for (const [id, fn] of Object.entries(actions))
  $(id).onclick = () => {
    if (!drag) fn();
  };
const palette = $("palette"),
  colorInput = $("color");
function markColor() {
  for (const button of palette.children)
    button.setAttribute(
      "aria-pressed",
      String(button.value === colorInput.value),
    );
}
function applyColor() {
  markColor();
  if (selected.size)
    change(() => selected.forEach((s) => (s.color = colorInput.value)));
}
for (const [name, hex] of [
  ["白色", "#ffffff"],
  ["珊瑚红", "#ff7474"],
  ["橙色", "#ffa65c"],
  ["亮黄", "#ffdf69"],
  ["薄荷绿", "#69e3a3"],
  ["天蓝", "#79baff"],
  ["紫色", "#bd99ff"],
  ["粉色", "#ff92cb"],
]) {
  const button = document.createElement("button");
  button.value = hex;
  button.title = name + " " + hex;
  button.setAttribute("aria-label", name);
  button.style.setProperty("--ink", hex);
  button.onclick = () => {
    if (drag) return;
    colorInput.value = hex;
    applyColor();
  };
  palette.append(button);
}
colorInput.onchange = applyColor;
markColor();
$("size").onchange = () =>
  change(() => selected.forEach((s) => (s.w = +$("size").value)));
window.onkeydown = (e) => {
  if (!menu.hidden) {
    menu.hidden = true;
    if (e.key === "Escape") return;
  }
  if (e.key === "Escape" && ["resize", "rotate"].includes(drag?.kind)) {
    const old = JSON.parse(drag.before.drawing);
    items.forEach((s, i) => {
      if (old[i].matrix) s.matrix = old[i].matrix;
      else delete s.matrix;
    });
    drag = null;
    render();
    return;
  }
  if (typing) {
    if (!e.isComposing && ["Escape", "Enter"].includes(e.key)) {
      if (e.key === "Escape") typing = null;
      entry.blur();
    }
    return;
  }
  if (
    (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") &&
    e.key.length !== 1
  )
    return;
  const k = e.key.toLowerCase();
  if (k === " ") {
    e.preventDefault();
    space = true;
    render();
    return;
  }
  if (drag) return;
  if (e.ctrlKey || e.metaKey) {
    const fn = {
      s: actions.save,
      z: e.shiftKey ? actions.redo : actions.undo,
      y: actions.redo,
      a: () => {
        choose("select");
        selected = new Set(items);
        render();
      },
      d: () => paste([...selected]),
    }[k];
    if (fn) {
      e.preventDefault();
      fn();
    }
    return;
  }
  const t = {
    v: "select",
    h: "hand",
    p: "pen",
    e: "eraser",
    t: "text",
    l: "line",
    a: "arrow",
    r: "rect",
    o: "ellipse",
  }[k];
  if (t) choose(t);
  if (k === "escape") {
    selected.clear();
    choose("select");
  }
  if (k === "delete" || k === "backspace") remove();
  if (k === "f") fit();
  if (k === "g") actions.grid();
};
window.onkeyup = (e) => {
  if (e.key === " ") {
    space = false;
    render();
  }
};
window.onblur = () => {
  menu.hidden = true;
  space = false;
  finish();
  render();
};
window.onresize = render;
function validMatrix(m) {
  if (m === undefined) return true;
  if (
    !Array.isArray(m) ||
    m.length !== 6 ||
    !m.every((n) => Number.isFinite(n) && Math.abs(n) < 1e10)
  )
    return false;
  const [a, b, c, d] = m;
  return Math.abs(a * d - b * c) > 0;
}
function valid(s) {
  return (
    s &&
    validMatrix(s.matrix) &&
    tools.slice(2).includes(s.t) &&
    s.t !== "eraser" &&
    typeof s.color === "string" &&
    /^#[0-9a-f]{6}$/i.test(s.color) &&
    Number.isFinite(s.w) &&
    s.w > 0 &&
    s.w <= 100 &&
    Array.isArray(s.p) &&
    (s.t === "pen"
      ? s.p.length > 0
      : s.t === "text"
        ? s.p.length === 1 && typeof s.label === "string"
        : s.p.length === 2) &&
    s.p.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every((n) => Number.isFinite(n) && Math.abs(n) < 1e9),
    )
  );
}
window.onmessage = ({ data: m }) => {
  if (m.type === "clear") {
    change(() => {
      items = [];
      selected.clear();
    });
    return;
  }
  const d = m.data;
  if (m.type === "restore" && !d) return;
  if (
    !d ||
    !Array.isArray(d.items) ||
    !d.items.every(valid) ||
    ![d.x, d.y, d.z].every(Number.isFinite) ||
    d.z < 0.05 ||
    d.z > 32
  ) {
    send("invalid");
    return;
  }
  const before = historyState();
  items = d.items;
  selected.clear();
  x = d.x;
  y = d.y;
  z = d.z;
  grid = d.grid !== false;
  if (m.type === "load") {
    record(before);
    fit();
  }
  render();
};
render();
send("ready");
