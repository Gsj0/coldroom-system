/* رسم خطي بسيط بـ SVG — من غير أي مكتبات خارجية */
const NS = "http://www.w3.org/2000/svg";
function el(name, attrs) {
  const n = document.createElementNS(NS, name);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
}
function fmtTime(ts, mode) {
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, "0");
  if (mode === "day") return p(d.getHours()) + ":" + p(d.getMinutes());
  return p(d.getDate()) + "/" + p(d.getMonth() + 1);
}

/**
 * @param {HTMLElement} host
 * @param {{points:{ts:number,value:number}[], color?:string, height?:number,
 *          unit?:string, thresholds?:{value:number,label?:string,color?:string}[],
 *          xMode?:'day'|'week'}} opts
 */
export function drawLineChart(host, opts) {
  const points = (opts.points || []).filter(p => isFinite(p.value));
  host.innerHTML = "";
  const W = 720, H = opts.height || 220;
  const padL = 46, padR = 12, padT = 14, padB = 26;
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", preserveAspectRatio: "none", role: "img", direction: "ltr", style: "direction:ltr" });
  if (points.length < 2) {
    const t = el("text", { x: W / 2, y: H / 2, "text-anchor": "middle", fill: "#5C7075", "font-size": "14", "font-family": "inherit", direction: "ltr" });
    t.textContent = "مفيش قراءات كفاية في الفترة دي";
    svg.appendChild(t);
    host.appendChild(svg);
    return;
  }
  const xs = points.map(p => p.ts), ys = points.map(p => p.value);
  const th = (opts.thresholds || []).map(t => t.value);
  let minY = Math.min(...ys, ...th), maxY = Math.max(...ys, ...th);
  if (maxY - minY < 0.001) { maxY += 1; minY -= 1; }
  const pad = (maxY - minY) * 0.12;
  minY -= pad; maxY += pad;
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const sx = (x) => padL + ((x - minX) / Math.max(1, maxX - minX)) * (W - padL - padR);
  const sy = (y) => padT + (1 - (y - minY) / (maxY - minY)) * (H - padT - padB);

  // شبكة + محور ص
  for (let i = 0; i <= 4; i++) {
    const v = minY + ((maxY - minY) * i) / 4;
    const y = sy(v);
    svg.appendChild(el("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: "#E4EDEF", "stroke-width": 1 }));
    const lbl = el("text", { x: padL - 6, y: y + 4, "text-anchor": "end", fill: "#7C8F93", "font-size": "11", direction: "ltr", style: "direction:ltr;unicode-bidi:isolate" });
    lbl.textContent = (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
    svg.appendChild(lbl);
  }
  // حدود الخطر
  (opts.thresholds || []).forEach(t => {
    const y = sy(t.value);
    svg.appendChild(el("line", { x1: padL, y1: y, x2: W - padR, y2: y, stroke: t.color || "#C0392B", "stroke-width": 1.2, "stroke-dasharray": "6 5", opacity: .75 }));
    if (t.label) {
      const lb = el("text", { x: W - padR - 2, y: y - 5, "text-anchor": "end", fill: t.color || "#C0392B", "font-size": "10", direction: "ltr", style: "direction:ltr;unicode-bidi:isolate" });
      lb.textContent = t.label;
      svg.appendChild(lb);
    }
  });

  // المسار
  const color = opts.color || "#0B5C66";
  let d = "";
  points.forEach((p, i) => { d += (i ? "L" : "M") + sx(p.ts).toFixed(1) + " " + sy(p.value).toFixed(1) + " "; });
  const area = d + `L${sx(maxX).toFixed(1)} ${(H - padB)} L${sx(minX).toFixed(1)} ${(H - padB)} Z`;
  const gid = "grad" + Math.random().toString(36).slice(2, 8);
  const defs = el("defs", {});
  const lg = el("linearGradient", { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
  lg.appendChild(el("stop", { offset: "0%", "stop-color": color, "stop-opacity": ".22" }));
  lg.appendChild(el("stop", { offset: "100%", "stop-color": color, "stop-opacity": "0" }));
  defs.appendChild(lg); svg.appendChild(defs);
  svg.appendChild(el("path", { d: area, fill: `url(#${gid})`, stroke: "none" }));
  svg.appendChild(el("path", { d, fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));

  // محور س
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const ts = minX + ((maxX - minX) * i) / ticks;
    const x = sx(ts);
    const lb = el("text", { x, y: H - 8, "text-anchor": i === 0 ? "start" : i === ticks ? "end" : "middle", fill: "#7C8F93", "font-size": "11", direction: "ltr", style: "direction:ltr;unicode-bidi:isolate" });
    lb.textContent = fmtTime(ts, opts.xMode || "day");
    svg.appendChild(lb);
  }
  host.appendChild(svg);
}

/* تجميع القراءات لمتوسطات كل ساعة/يوم */
export function bucket(points, ms) {
  const m = new Map();
  points.forEach(p => {
    const k = Math.floor(p.ts / ms) * ms;
    if (!m.has(k)) m.set(k, { sum: 0, n: 0 });
    const o = m.get(k); o.sum += p.value; o.n++;
  });
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([ts, o]) => ({ ts, value: o.sum / o.n }));
}
