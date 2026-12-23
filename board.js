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
  clip = [],
  frame,
  saveTimer;
const send = (type, data) => api.postMessage({ type, data }),
  data = () => ({ items, x, y, z, grid }),
  persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => send("draft", data()), 160);
  };
const snapshot = () => JSON.stringify(items);
function record(before) {
  if (before === snapshot()) return;
  past.push(before);
  if (past.length > 80) past.shift();
  future = [];
  send("draft", data());
  render();
}
function historyStep(from, to) {
  if (!from.length || drag) return;
  to.push(snapshot());
  items = JSON.parse(from.pop());
  selected.clear();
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
function bounds(s) {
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
const all = (list) => list.map(bounds).reduce(combine);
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
    if (s.t === "text") return true;
    ctx.lineWidth = s.w + 10 / z;
    const r = path(s);
    return (
      ctx.isPointInStroke(r, ...p) || (s.fill && ctx.isPointInPath(r, ...p))
    );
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
  ctx.setLineDash([5 / z, 3 / z]);
  for (const s of selected) outline(pad(bounds(s), 4 / z));
  ctx.setLineDash([]);
  if (drag?.kind === "box") outline(box(drag.start, drag.end), true);
  $("zoom").textContent = Math.round(z * 100) + "%";
  $("hint").textContent = selected.size
    ? "已选 " + selected.size + " 项 · 拖动移动 · Ctrl+D 复制 · Del 删除"
    : $("" + tool).title.split(" ")[0] +
      "　滚轮缩放 · 空格拖动平移 · V 框选 · F 全览";
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  for (const t of tools) $(t).classList.toggle("on", tool === t);
  $("grid").classList.toggle("on", grid);
  $("fill").classList.toggle("on", fill);
  canvas.style.cursor =
    drag?.kind === "pan"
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
canvas.oncontextmenu = (e) => e.preventDefault();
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
  typing = s;
  entry.value = s.label || "";
  entry.style.display = "block";
  entry.style.left =
    Math.max(0, Math.min(innerWidth - 254, s.p[0][0] * z + x)) + "px";
  entry.style.top =
    Math.max(0, Math.min(innerHeight - 40, s.p[0][1] * z + y)) + "px";
  entry.focus();
  entry.select();
}
entry.onblur = () => {
  if (typing && entry.value.trim()) {
    const prev = snapshot();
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
  for (const s of list)
    for (const p of s.p) {
      p[0] += dx;
      p[1] += dy;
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
    before: pan ? null : snapshot(),
  };
  if (!pan) {
    if (tool === "select") {
      const s = hit(p);
      if (s) {
        if (e.shiftKey && selected.has(s)) {
          selected.delete(s);
          drag.kind = "noop";
        } else {
          if (!selected.has(s) && !e.shiftKey) selected.clear();
          selected.add(s);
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
  if (!drag || drag.id !== e.pointerId) return;
  const p = point(e),
    [a, b] = drag.start,
    dx = p[0] - a,
    dy = p[1] - b;
  switch (drag.kind) {
    case "pan":
      x = e.clientX - drag.px;
      y = e.clientY - drag.py;
      break;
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
  if (
    drag.obj &&
    tool !== "pen" &&
    Math.hypot(drag.end[0] - drag.start[0], drag.end[1] - drag.start[1]) * z < 2
  )
    items.pop();
  if (drag.before) record(drag.before);
  else persist();
  drag = null;
  render();
}
canvas.onpointerup =
  canvas.onpointercancel =
  canvas.onlostpointercapture =
    finish;

function change(fn) {
  const before = snapshot();
  fn();
  record(before);
  render();
}
function paste(list) {
  if (!list.length) return;
  change(() => {
    const copies = structuredClone(list);
    shift(copies, 20 / z, 20 / z);
    items.push(...copies);
    selected = new Set(copies);
    choose("select");
    clip = structuredClone(copies);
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
const palette = $("palette"), colorInput = $("color");
function markColor() {
  for (const button of palette.children)
    button.setAttribute("aria-pressed", String(button.value === colorInput.value));
}
function applyColor() {
  markColor();
  if (selected.size) change(() => selected.forEach(s => s.color = colorInput.value));
}
for (const [name, hex] of [
  ["白色", "#ffffff"], ["珊瑚红", "#ff7474"], ["橙色", "#ffa65c"],
  ["亮黄", "#ffdf69"], ["薄荷绿", "#69e3a3"], ["天蓝", "#79baff"],
  ["紫色", "#bd99ff"], ["粉色", "#ff92cb"],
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
      c: () => (clip = structuredClone([...selected])),
      v: () => paste(clip),
      d: () => paste([...selected]),
      x: () => {
        clip = structuredClone([...selected]);
        remove();
      },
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
  space = false;
  finish();
  render();
};
window.onresize = render;
function valid(s) {
  return (
    s &&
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
  const before = snapshot();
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
