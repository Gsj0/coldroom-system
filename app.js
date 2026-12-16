import { getApi, mode, unitState, alertsFor, makeReading, DEFAULTS } from "./data.js";
import { drawLineChart, bucket } from "./charts.js";

/* ---------- أدوات ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n1 = (v) => (isFinite(v) ? (Math.round(v * 10) / 10).toFixed(1) : "—");
const pct = (v) => (isFinite(v) ? Math.round(v) + "%" : "—");
const dt = (ts) => new Date(ts).toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const L = (s) => '<span dir="ltr">' + s + "</span>";
const pair = (label, v) => label + " " + L(n1(v));
const trio = (pairs) => pairs.map(x => pair(x[0], x[1])).join(" · ");
const dayKey = (ts) => { const d = new Date(ts); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const dayLabel = (key) => { const [y, m, d] = key.split("-"); return d + "/" + m; };
const STATE_LABEL = { ok: "تمام", warn: "تحذير", fault: "خطر", unknown: "مفيش قراءة" };
const STATE_PILL = { ok: "pill--ok", warn: "pill--warn", fault: "pill--danger", unknown: "" };
const METRICS = {
  temp: { label: "الحرارة", unit: "°م", color: "#0B5C66", key: "tempC", th: ["tempMin", "tempMax"] },
  current: { label: "الأمبير", unit: "A", color: "#C77A11", key: "currentA", th: ["currentMin", "currentMax"] },
  pressure: { label: "ضغط الفريون", unit: "بار", color: "#1E6F9A", key: "pressureBar", th: ["pressureMin", "pressureMax"] }
};

const state = {
  api: null, session: null, tab: "overview", metric: "temp", range: 24,
  clients: [], units: [], readings: [], ticker: null, reportDate: dayKey(Date.now())
};

/* ---------- إقلاع ---------- */
async function boot() {
  const B = window.BRAND || {};
  document.querySelectorAll('[data-brand="name"]').forEach(el => el.textContent = B.nameAr || "اسم الشركة");
  document.querySelectorAll('[data-brand="logoMark"]').forEach(el => {
    el.textContent = B.logoText || "تبريد";
    if (B.logoImage) el.innerHTML = '<img src="' + B.logoImage + '" alt="">';
  });
  state.api = await getApi();
  const m = mode();
  $("#modePill").textContent = m === "firebase" ? "Firebase" : "عرض تجريبي";
  if (m === "firebase") { $("#demoBanner").className = "notice notice--warn"; }
  if (m === "demo") {
    const hint = $("#demoHint");
    hint.classList.remove("hidden");
    hint.innerHTML = "<b>وضع العرض التجريبي (مفيش قاعدة بيانات متوصلة).</b><br>أدمن: <span dir=ltr>" +
      esc((window.DEMO_ADMIN || {}).email || "admin@demo.local") + " / " + esc((window.DEMO_ADMIN || {}).password || "admin1234") +
      "</span><br>عميل ١: <span dir=ltr>client1@demo.local / client1234</span><br>عميل ٢: <span dir=ltr>client2@demo.local / client1234</span>";
  }
  const sess = await state.api.restore();
  if (sess) enterApp(sess); else showLogin();
}

function showLogin() {
  $("#loginView").classList.remove("hidden");
  $("#appView").classList.add("hidden");
  $("#loginForm").addEventListener("submit", onLogin, { once: false });
}

async function onLogin(e) {
  e.preventDefault();
  const btn = $("#loginBtn"), msg = $("#loginMsg");
  msg.classList.add("hidden"); btn.disabled = true; btn.textContent = "بيدخل…";
  try {
    const sess = await state.api.signIn($("#lEmail").value.trim(), $("#lPass").value);
    await enterApp(sess);
  } catch (err) {
    const map = {
      "auth/invalid-credential": "الإيميل أو كلمة السر غلط.",
      "auth/wrong-password": "كلمة السر غلط.",
      "auth/user-not-found": "مفيش حساب بالإيميل ده.",
      "auth/too-many-requests": "محاولات كتير. جرّب بعد شوية.",
      "auth/invalid-email": "صيغة الإيميل غلط.",
      "profile/missing": "الحساب موجود بس مالوش صلاحية في النظام. كلّم الإدارة."
    };
    msg.textContent = map[err.code] || map[err.message] || "مش قادر أدخل: " + (err.message || err.code || err);
    msg.classList.remove("hidden");
  } finally { btn.disabled = false; btn.textContent = "دخول"; }
}

async function enterApp(sess) {
  state.session = sess;
  $("#loginView").classList.add("hidden");
  $("#appView").classList.remove("hidden");
  $("#rolePill").textContent = sess.role === "admin" ? "أدمن" : "عميل";
  $("#userEmail").textContent = sess.email || "";
  $("#logoutBtn").onclick = async () => { await state.api.signOut(); location.reload(); };
  await loadAll();
  renderTabs();
  render();
  startTicker();
}

async function loadAll() {
  const s = state.session;
  const clientId = s.role === "client" ? s.clientId : null;
  state.units = await state.api.listUnits(clientId);
  if (s.role === "admin") state.clients = await state.api.listClients();
  const ids = state.units.map(u => u.id);
  const since = Date.now() - 8 * 24 * 3600 * 1000;
  state.readings = ids.length ? await state.api.getReadings(ids, since) : [];
  state.byUnit = {};
  ids.forEach(id => state.byUnit[id] = []);
  state.readings.forEach(r => { (state.byUnit[r.unitId] ||= []).push(r); });
  Object.values(state.byUnit).forEach(arr => arr.sort((a, b) => a.ts - b.ts));
}

function lastOf(unitId) {
  const arr = state.byUnit[unitId] || [];
  return arr.length ? arr[arr.length - 1] : null;
}

/* ---------- تبويبات ---------- */
function tabsFor(role) {
  return role === "admin"
    ? [["overview", "نظرة عامة"], ["alerts", "التنبيهات"], ["manage", "العملاء والوحدات"], ["thresholds", "الحدود"], ["demo", "البيانات التجريبية"]]
    : [["overview", "وحداتي"], ["reports", "التقارير"]];
}
function renderTabs() {
  const host = $("#tabs");
  host.innerHTML = tabsFor(state.session.role).map(([id, label]) =>
    `<button role="tab" data-tab="${id}" aria-selected="${state.tab === id}">${label}</button>`).join("");
  host.querySelectorAll("button").forEach(b => b.onclick = () => {
    state.tab = b.dataset.tab; renderTabs(); render();
  });
}

/* ---------- الرسم ---------- */
function render() {
  if (!tabsFor(state.session.role).some(([id]) => id === state.tab)) state.tab = "overview";
  const root = $("#viewRoot");
  if (state.tab === "overview") root.innerHTML = state.session.role === "admin" ? adminOverview() : clientOverview();
  else if (state.tab === "alerts") root.innerHTML = adminAlerts();
  else if (state.tab === "manage") root.innerHTML = adminManage();
  else if (state.tab === "thresholds") root.innerHTML = adminThresholds();
  else if (state.tab === "demo") root.innerHTML = adminDemo();
  else if (state.tab === "reports") root.innerHTML = clientReports();
  wire();
}

function unitCard(u) {
  const r = lastOf(u.id);
  const st = unitState(r, u.thresholds);
  return `<article class="unit-card ${st === "warn" ? "is-warn" : st === "fault" ? "is-fault" : ""}">
    <div class="unit-card__head">
      <div><h3>${esc(u.name)}</h3><div class="small muted">${esc(u.location || "")}</div></div>
      <span class="pill ${STATE_PILL[st]}">${STATE_LABEL[st]}</span>
    </div>
    <div class="readings">
      <div class="reading"><b>${L(r ? n1(r.tempC) + "°" : "—")}</b><span>حرارة</span></div>
      <div class="reading"><b>${L(r ? n1(r.currentA) : "—")}</b><span>أمبير</span></div>
      <div class="reading"><b>${L(r ? n1(r.pressureBar) : "—")}</b><span>ضغط بار</span></div>
    </div>
    <div class="small muted">آخر قراءة: ${r ? L(dt(r.ts)) : "مفيش"}</div>
  </article>`;
}

function kpis(units) {
  const alerts = [];
  units.forEach(u => alerts.push(...alertsFor(lastOf(u.id), u.thresholds, u.name)));
  const faults = units.filter(u => unitState(lastOf(u.id), u.thresholds) === "fault").length;
  const warns = units.filter(u => unitState(lastOf(u.id), u.thresholds) === "warn").length;
  const lastTs = Math.max(0, ...state.readings.map(r => r.ts));
  return `<div class="kpi-grid" style="margin-bottom:1.2rem">
    <div class="kpi"><b>${L(units.length)}</b><span>وحدات</span></div>
    <div class="kpi"><b style="color:var(--danger)">${L(faults)}</b><span>وحدات في خطر</span></div>
    <div class="kpi"><b style="color:var(--warn)">${L(warns)}</b><span>وحدات في تحذير</span></div>
    <div class="kpi"><b style="font-size:1rem">${lastTs ? L(dt(lastTs)) : "—"}</b><span>آخر قراءة وصلت</span></div>
  </div>`;
}

function chartSection(units) {
  const M = METRICS[state.metric];
  const since = Date.now() - state.range * 3600 * 1000;
  const charts = units.map(u => {
    const th = { ...DEFAULTS.thresholds, ...(u.thresholds || {}) };
    return `<div class="chart-box">
      <div class="chart-box__head"><b>${esc(u.name)}</b><span class="small muted">${M.label} ${L("(" + M.unit + ")")}</span></div>
      <div class="chart-legend">
        <span><i style="background:#C77A11"></i>الحد الأدنى ${L(th[M.th[0]])}</span>
        <span><i style="background:#C0392B"></i>الحد الأعلى ${L(th[M.th[1]])}</span>
      </div>
      <div data-chart="${u.id}"></div>
    </div>`;
  }).join("");
  setTimeout(() => {
    units.forEach(u => {
      const host = document.querySelector(`[data-chart="${u.id}"]`);
      if (!host) return;
      const pts = (state.byUnit[u.id] || []).filter(r => r.ts >= since).map(r => ({ ts: r.ts, value: r[M.key] }));
      const bucketed = state.range > 24 ? bucket(pts, 3600 * 1000) : pts;
      const th = { ...DEFAULTS.thresholds, ...(u.thresholds || {}) };
      drawLineChart(host, {
        points: bucketed, color: M.color, unit: M.unit, xMode: state.range > 24 ? "week" : "day",
        thresholds: [
          { value: th[M.th[0]], color: "#C77A11" },
          { value: th[M.th[1]], color: "#C0392B" }
        ]
      });
    });
  }, 0);
  return `<div class="chart-box">
      <div class="chart-box__head">
        <b>القراءات</b>
        <div class="row-actions">
          <div class="seg" id="metricSeg">${Object.entries(METRICS).map(([k, v]) =>
            `<button data-metric="${k}" aria-pressed="${state.metric === k}">${v.label}</button>`).join("")}</div>
          <div class="seg" id="rangeSeg">
            <button data-range="24" aria-pressed="${state.range === 24}">٢٤ ساعة</button>
            <button data-range="168" aria-pressed="${state.range === 168}">٧ أيام</button>
          </div>
        </div>
      </div>
    </div>${charts}`;
}

function clientOverview() {
  if (!state.units.length) return `<div class="empty">مفيش وحدات مربوطة بحسابك لحد الآن.<br>كلّم إدارة الشركة تضيف وحدتك.</div>`;
  return kpis(state.units) + `<div class="unit-grid" style="margin-bottom:1.4rem">${state.units.map(unitCard).join("")}</div>` + chartSection(state.units);
}

/* ---------- تقارير العميل ---------- */
function dayStats(unit, fromMs, toMs) {
  const rows = (state.byUnit[unit.id] || []).filter(r => r.ts >= fromMs && r.ts < toMs);
  if (!rows.length) return null;
  const t = rows.map(r => r.tempC), c = rows.map(r => r.currentA), p = rows.map(r => r.pressureBar);
  const alerts = rows.reduce((n, r) => n + alertsFor(r, unit.thresholds, unit.name).length, 0);
  const onCount = rows.filter(r => r.compressorOn).length;
  return {
    n: rows.length,
    tMin: Math.min(...t), tAvg: t.reduce((a, b) => a + b, 0) / t.length, tMax: Math.max(...t),
    cAvg: c.reduce((a, b) => a + b, 0) / c.length, cMax: Math.max(...c),
    pMin: Math.min(...p), pMax: Math.max(...p),
    run: (onCount / rows.length) * 100, alerts
  };
}

function clientReports() {
  if (!state.units.length) return `<div class="empty">مفيش وحدات مربوطة بحسابك لحد الآن.</div>`;
  // تقرير يومي
  const [y, m, d] = state.reportDate.split("-").map(Number);
  const from = new Date(y, m - 1, d, 0, 0, 0).getTime();
  const to = from + 24 * 3600 * 1000;
  const daily = state.units.map(u => ({ u, s: dayStats(u, from, to) }));
  const rows = daily.map(({ u, s }) => {
    return `<tr><td>${esc(u.name)}</td>${s
      ? `<td>${trio([["أقل", s.tMin], ["متوسط", s.tAvg], ["أعلى", s.tMax]])}</td>
         <td>${trio([["متوسط", s.cAvg], ["أعلى", s.cMax]])}</td>
         <td>${trio([["أقل", s.pMin], ["أعلى", s.pMax]])}</td>
         <td>${L(pct(s.run))}</td>
         <td>${s.alerts ? '<span class="pill pill--warn">' + L(s.alerts) + '</span>' : '<span class="pill pill--ok">0</span>'}</td>`
      : `<td colspan="5" class="muted">لا توجد قراءات في اليوم المختار</td>`}</tr>`;
  }).join("");
  // نفس التقرير ككروت للموبايل (أقل من 600px)
  const cards = daily.map(({ u, s }) => `<div class="day-card">
      <div class="day-card__head"><b>${esc(u.name)}</b>${s
        ? (s.alerts ? `<span class="pill pill--warn">${L(s.alerts)} تنبيه</span>` : `<span class="pill pill--ok">مفيش تنبيهات</span>`)
        : ""}</div>
      ${s ? `<dl class="dl">
        <dt>حرارة</dt><dd>${trio([["أقل", s.tMin], ["متوسط", s.tAvg], ["أعلى", s.tMax]])}</dd>
        <dt>أمبير</dt><dd>${trio([["متوسط", s.cAvg], ["أعلى", s.cMax]])}</dd>
        <dt>ضغط</dt><dd>${trio([["أقل", s.pMin], ["أعلى", s.pMax]])}</dd>
        <dt>نسبة التشغيل</dt><dd>${L(pct(s.run))}</dd>
      </dl>` : `<div class="small muted">لا توجد قراءات في اليوم المختار</div>`}
    </div>`).join("");

  // تقرير شهري: لكل وحدة لوحدها، وبس الأيام اللي فيها قراءات فعلاً
  const days = [];
  const today = new Date();
  for (let i = 29; i >= 0; i--) {
    const dd = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    days.push(dayKey(dd.getTime()));
  }
  const monthlyBlocks = state.units.map(u => {
    const rows = [];
    days.forEach(key => {
      const [yy, mm, dd] = key.split("-").map(Number);
      const f = new Date(yy, mm - 1, dd).getTime(), t2 = f + 24 * 3600 * 1000;
      const st = dayStats(u, f, t2);
      if (st) rows.push({ key, avg: st.tAvg, tMax: st.tMax, cMax: st.cMax, al: st.alerts });
    });
    const note = rows.length
      ? `أيام فيها قراءات: ${L(dayLabel(rows[0].key))} إلى ${L(dayLabel(rows[rows.length - 1].key))} — ${L(rows.length)} يوم`
      : `لا توجد قراءات مسجّلة في آخر ٣٠ يوم`;
    const body = rows.length
      ? rows.map(r => `<tr><td>${L(dayLabel(r.key))}</td><td>${trio([["متوسط", r.avg], ["أعلى", r.tMax]])}</td><td>${L(n1(r.cMax))}</td>
          <td>${r.al ? '<span class="pill pill--warn">' + L(r.al) + '</span>' : '<span class="pill pill--ok">0</span>'}</td></tr>`).join("")
      : `<tr><td colspan="4" class="muted center" style="padding:1.2rem">لا توجد قراءات مسجّلة في آخر ٣٠ يوم</td></tr>`;
    return `<div style="margin-bottom:1.4rem">
      <div class="chart-box__head"><b style="font-size:.95rem">${esc(u.name)}</b></div>
      <div class="small muted" style="margin-bottom:.5rem">${note}</div>
      <div class="table-wrap" style="border:0">
        <table><thead><tr><th>اليوم</th><th>حرارة</th><th>أعلى أمبير</th><th>تنبيهات</th></tr></thead>
        <tbody>${body}</tbody></table>
      </div>
    </div>`;
  }).join("");

  return `<div class="chart-box">
      <div class="chart-box__head">
        <b>تقرير يومي</b>
        <div class="row-actions">
          <input type="date" id="reportDate" value="${state.reportDate}" style="font-family:inherit;padding:.4rem .6rem;border:1.5px solid var(--line);border-radius:10px">
        </div>
      </div>
      <div class="only-wide"><div class="table-wrap" style="border:0">
        <table><thead><tr><th>الوحدة</th><th>حرارة</th><th>أمبير</th><th>ضغط</th><th>تشغيل</th><th>تنبيهات</th></tr></thead>
        <tbody>${rows}</tbody></table>
      </div></div>
      <div class="only-narrow">${cards}</div>
    </div>
    <div class="chart-box">
      <div class="chart-box__head"><b>تقرير شهري — آخر ٣٠ يوم</b><span class="small muted">لكل وحدة على حدة</span></div>
      ${monthlyBlocks}
    </div>`;
}

/* ---------- شاشات الأدمن ---------- */
function allAlerts() {
  const out = [];
  state.units.forEach(u => out.push(...alertsFor(lastOf(u.id), u.thresholds, u.name)));
  return out.sort((a, b) => (a.severity === b.severity ? b.ts - a.ts : a.severity === "fault" ? -1 : 1));
}

function adminOverview() {
  if (!state.units.length) return `<div class="empty">
    <b>مفيش عملاء أو وحدات لسه.</b><br>
    ابدأ من تبويب «البيانات التجريبية» لإنشاء عملاء ووحدات وقراءات للعرض، أو ضيف عميل من «العملاء والوحدات».
  </div>`;
  const clientName = (id) => (state.clients.find(c => c.id === id) || {}).name || "—";
  const rows = state.units.map(u => {
    const r = lastOf(u.id), st = unitState(r, u.thresholds);
    return `<tr>
      <td>${esc(clientName(u.clientId))}</td>
      <td>${esc(u.name)}<div class="small muted">${esc(u.location || "")}</div></td>
      <td>${L(r ? n1(r.tempC) + "°" : "—")}</td>
      <td>${L(r ? n1(r.currentA) : "—")}</td>
      <td>${L(r ? n1(r.pressureBar) : "—")}</td>
      <td><span class="pill ${STATE_PILL[st]}">${STATE_LABEL[st]}</span></td>
      <td class="small muted">${r ? L(dt(r.ts)) : "—"}</td>
    </tr>`;
  }).join("");
  const al = allAlerts();
  const alertBox = al.length
    ? `<div class="table-wrap" style="border:0"><table><thead><tr><th>الخطورة</th><th>الوحدة</th><th>التنبيه</th><th>الوقت</th></tr></thead><tbody>` +
      al.slice(0, 12).map(a => `<tr><td><span class="pill ${a.severity === "fault" ? "pill--danger" : "pill--warn"}">${a.severity === "fault" ? "خطر" : "تحذير"}</span></td>
        <td>${esc(a.unit)}</td><td>${esc(a.text)}</td><td class="small muted">${L(dt(a.ts))}</td></tr>`).join("") +
      `</tbody></table></div>`
    : `<div class="notice notice--ok"><span>✓</span><span>كل الوحدات جوه الحدود في آخر قراءة.</span></div>`;
  return kpis(state.units) +
    `<div class="chart-box"><div class="chart-box__head"><b>كل الوحدات</b><span class="small muted">آخر قراءة لكل وحدة</span></div>
      <div class="table-wrap" style="border:0"><table><thead><tr><th>العميل</th><th>الوحدة</th><th>حرارة</th><th>أمبير</th><th>ضغط</th><th>الحالة</th><th>آخر قراءة</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>
    <div class="chart-box"><div class="chart-box__head"><b>التنبيهات الحالية</b><span class="small muted">${al.length} تنبيه</span></div>${alertBox}</div>`;
}

function adminAlerts() {
  const al = allAlerts();
  if (!al.length) return `<div class="notice notice--ok"><span>✓</span><span>مفيش تنبيهات دلوقتي: كل وحدة في آخر قراءة جوه الحدود المضبوطة.</span></div>`;
  const rows = al.map(a => `<tr>
    <td><span class="pill ${a.severity === "fault" ? "pill--danger" : "pill--warn"}">${a.severity === "fault" ? "خطر" : "تحذير"}</span></td>
    <td>${esc(a.unit)}</td><td>${esc(a.text)}</td><td class="small muted">${L(dt(a.ts))}</td></tr>`).join("");
  return `<div class="chart-box"><div class="chart-box__head"><b>تنبيهات آخر قراءة</b><span class="small muted">${al.length} تنبيه</span></div>
    <div class="table-wrap" style="border:0"><table><thead><tr><th>الخطورة</th><th>الوحدة</th><th>التنبيه</th><th>الوقت</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>
  <div class="notice notice--info"><span>ℹ</span><span>التنبيهات بتتحسب من آخر قراءة لكل وحدة مقارنة بالحدود اللي ضبطتها في تبويب «الحدود».</span></div>`;
}

function adminManage() {
  const clientOpts = state.clients.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  const clientsHtml = state.clients.map(c => {
    const us = state.units.filter(u => u.clientId === c.id);
    return `<div class="card card--pad-sm" style="margin-bottom:.8rem">
      <div class="unit-card__head" style="margin-bottom:.4rem">
        <div><h3 style="font-size:1rem">${esc(c.name)}</h3><div class="small muted">${esc(c.contact || "")} · ${esc(c.phone || "")}</div></div>
        <span class="pill">${us.length} وحدة</span>
      </div>
      ${us.length ? `<ul class="small" style="margin:0;padding-inline-start:1.1rem;color:var(--muted)">${us.map(u => `<li>${esc(u.name)} — ${esc(u.location || "")}</li>`).join("")}</ul>` : `<div class="small muted">مفيش وحدات</div>`}
    </div>`;
  }).join("") || `<div class="empty">مفيش عملاء لسه.</div>`;

  return `<div class="grid grid--2">
    <div class="chart-box">
      <div class="chart-box__head"><b>إضافة عميل</b><span class="small muted">بيعمل حساب دخول للعميل</span></div>
      <form id="addClientForm">
        <div class="field"><label for="acName">اسم العميل / الشركة</label><input id="acName" required placeholder="مصنع …"></div>
        <div class="field"><label for="acContact">مسؤول التواصل</label><input id="acContact" placeholder="اسم المسؤول"></div>
        <div class="field"><label for="acPhone">موبايل</label><input id="acPhone" inputmode="tel" placeholder="01xxxxxxxxx"></div>
        <div class="field"><label for="acEmail">إيميل الدخول</label><input id="acEmail" type="email" required dir="ltr" placeholder="client@example.com"></div>
        <div class="field"><label for="acPass">كلمة السر المبدئية</label><input id="acPass" required dir="ltr" minlength="6" placeholder="٦ حروف على الأقل"></div>
        <button class="btn btn--block" type="submit" id="addClientBtn">إنشاء العميل</button>
        <div id="addClientMsg" class="notice hidden" style="margin-top:.8rem"></div>
      </form>
    </div>
    <div class="chart-box">
      <div class="chart-box__head"><b>إضافة وحدة</b><span class="small muted">لعميل موجود</span></div>
      ${state.clients.length ? `<form id="addUnitForm">
        <div class="field"><label for="auClient">العميل</label><select id="auClient">${clientOpts}</select></div>
        <div class="field"><label for="auName">اسم الوحدة</label><input id="auName" required placeholder="غرفة تبريد ١"></div>
        <div class="field"><label for="auLoc">المكان داخل الموقع</label><input id="auLoc" placeholder="خط الإنتاج A"></div>
        <div class="grid grid--2" style="gap:.5rem">
          <div class="field"><label for="auTmin">حرارة أقل</label><input id="auTmin" type="number" step="0.5" value="0" dir="ltr"></div>
          <div class="field"><label for="auTmax">حرارة أعلى</label><input id="auTmax" type="number" step="0.5" value="6" dir="ltr"></div>
          <div class="field"><label for="auCmin">أمبير أقل</label><input id="auCmin" type="number" step="0.1" value="1.5" dir="ltr"></div>
          <div class="field"><label for="auCmax">أمبير أعلى</label><input id="auCmax" type="number" step="0.1" value="9" dir="ltr"></div>
          <div class="field"><label for="auPmin">ضغط أقل</label><input id="auPmin" type="number" step="0.1" value="2.5" dir="ltr"></div>
          <div class="field"><label for="auPmax">ضغط أعلى</label><input id="auPmax" type="number" step="0.1" value="6.5" dir="ltr"></div>
        </div>
        <button class="btn btn--block" type="submit" id="addUnitBtn">إضافة الوحدة</button>
        <div id="addUnitMsg" class="notice hidden" style="margin-top:.8rem"></div>
      </form>` : `<div class="empty">ضيف عميل الأول.</div>`}
    </div>
  </div>
  <div class="chart-box" style="margin-top:1rem"><div class="chart-box__head"><b>العملاء</b><span class="small muted">${state.clients.length} عميل · ${state.units.length} وحدة</span></div>${clientsHtml}</div>`;
}

function adminThresholds() {
  if (!state.units.length) return `<div class="empty">مفيش وحدات لضبط حدودها.</div>`;
  const rows = state.units.map(u => {
    const t = { ...DEFAULTS.thresholds, ...(u.thresholds || {}) };
    const f = (k, label) => `<div class="field" style="margin:0"><label class="small">${label}</label>
      <input type="number" step="0.1" dir="ltr" data-th="${u.id}:${k}" value="${t[k]}"></div>`;
    return `<div class="card card--pad-sm" style="margin-bottom:.8rem">
      <div class="unit-card__head" style="margin-bottom:.6rem"><div><h3 style="font-size:.98rem">${esc(u.name)}</h3>
        <div class="small muted">${esc((state.clients.find(c => c.id === u.clientId) || {}).name || "")}</div></div>
        <button class="btn btn--sm" data-save-th="${u.id}">حفظ</button></div>
      <div class="grid grid--3" style="gap:.6rem">
        ${f("tempMin", "حرارة أقل °م")}${f("tempMax", "حرارة أعلى °م")}
        ${f("currentMin", "أمبير أقل A")}${f("currentMax", "أمبير أعلى A")}
        ${f("pressureMin", "ضغط أقل بار")}${f("pressureMax", "ضغط أعلى بار")}
      </div>
      <div class="small muted" id="thMsg-${u.id}" style="margin-top:.4rem"></div>
    </div>`;
  }).join("");
  return `<div class="notice notice--info"><span>ℹ</span><span>الحدود دي بتحدد حالة الوحدة والتنبيهات: أي قراءة برّه المدى تتحول تحذير، والانحراف الكبير يتحول خطر.</span></div>` + rows;
}

function adminDemo() {
  const m = mode();
  return `<div class="chart-box">
    <div class="chart-box__head"><b>البيانات التجريبية</b><span class="pill badge-demo">مهم للعرض</span></div>
    <p class="small muted">النظام في المرحلة الأولى بيشتغل على قراءات مولّدة آليًا، عشان الجرافات والتقارير تبان حقيقية قبل ما أجهزة ESP32 تتركب في المرحلة التانية.</p>
    <div class="row-actions">
      <button class="btn" id="seedBtn">إنشاء عملاء ووحدات وقراءات ٧ أيام</button>
      <button class="btn btn--ghost" id="tickBtn">${state.ticker ? "إيقاف التوليد كل دقيقة" : "تشغيل توليد قراءة كل دقيقة"}</button>
      ${m === "demo" ? '<button class="btn btn--ghost" id="resetBtn">مسح البيانات المحلية وإعادة التهيئة</button>' : ""}
    </div>
    <div id="seedMsg" class="notice hidden" style="margin-top:.9rem"></div>
    <p class="small muted" style="margin-top:1rem">وضع التشغيل الحالي: <b>${m === "firebase" ? "Firebase (قاعدة بيانات حقيقية)" : "عرض محلي في المتصفح"}</b>.
    ${m === "firebase" ? "القراءات بتتكتب في قاعدة البيانات بصلاحية الأدمن، والعميل بيقرا وحداته بس." : "مفيش قاعدة بيانات متوصلة، فكل حاجة محفوظة في المتصفح."}</p>
  </div>`;
}

/* ---------- ربط الأحداث ---------- */
function wire() {
  const ms = $("#metricSeg");
  if (ms) ms.querySelectorAll("button").forEach(b => b.onclick = () => { state.metric = b.dataset.metric; render(); });
  const rs = $("#rangeSeg");
  if (rs) rs.querySelectorAll("button").forEach(b => b.onclick = () => { state.range = +b.dataset.range; render(); });
  const rd = $("#reportDate");
  if (rd) rd.onchange = () => { state.reportDate = rd.value; render(); };

  const acf = $("#addClientForm");
  if (acf) acf.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("#addClientBtn"), msg = $("#addClientMsg");
    btn.disabled = true; btn.textContent = "بيتعمل…";
    try {
      await state.api.createClient({
        name: $("#acName").value.trim(), contact: $("#acContact").value.trim(),
        phone: $("#acPhone").value.trim(), email: $("#acEmail").value.trim(), password: $("#acPass").value
      });
      msg.className = "notice notice--ok"; msg.textContent = "تم إنشاء العميل وحساب الدخول.";
      msg.classList.remove("hidden");
      await loadAll(); setTimeout(render, 600);
    } catch (err) {
      msg.className = "notice notice--danger";
      msg.textContent = err.code === "auth/email-already-in-use" ? "الإيميل ده مستخدم بالفعل." :
        err.code === "auth/weak-password" ? "كلمة السر ضعيفة (٦ حروف على الأقل)." : "مش قادر أنشئ العميل: " + (err.message || err.code || err);
      msg.classList.remove("hidden");
    } finally { btn.disabled = false; btn.textContent = "إنشاء العميل"; }
  };

  const auf = $("#addUnitForm");
  if (auf) auf.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("#addUnitBtn"), msg = $("#addUnitMsg");
    btn.disabled = true; btn.textContent = "بتتضاف…";
    try {
      await state.api.createUnit({
        clientId: $("#auClient").value, name: $("#auName").value.trim(), location: $("#auLoc").value.trim(),
        thresholds: {
          tempMin: +$("#auTmin").value, tempMax: +$("#auTmax").value,
          currentMin: +$("#auCmin").value, currentMax: +$("#auCmax").value,
          pressureMin: +$("#auPmin").value, pressureMax: +$("#auPmax").value
        }
      });
      msg.className = "notice notice--ok"; msg.textContent = "تمت إضافة الوحدة."; msg.classList.remove("hidden");
      await loadAll(); setTimeout(render, 600);
    } catch (err) {
      msg.className = "notice notice--danger"; msg.textContent = "مش قادر أضيف الوحدة: " + (err.message || err.code || err);
      msg.classList.remove("hidden");
    } finally { btn.disabled = false; btn.textContent = "إضافة الوحدة"; }
  };

  document.querySelectorAll("[data-save-th]").forEach(b => b.onclick = async () => {
    const id = b.dataset.saveTh;
    const th = {};
    document.querySelectorAll(`[data-th^="${id}:"]`).forEach(inp => { th[inp.dataset.th.split(":")[1]] = +inp.value; });
    b.disabled = true;
    try {
      await state.api.updateThresholds(id, th);
      const m = $("#thMsg-" + id); if (m) m.textContent = "تم الحفظ " + new Date().toLocaleTimeString("ar-EG");
      const u = state.units.find(x => x.id === id); if (u) u.thresholds = th;
    } catch (err) { const m = $("#thMsg-" + id); if (m) m.textContent = "مش قادر أحفظ: " + (err.message || err); }
    finally { b.disabled = false; }
  });

  const sb = $("#seedBtn");
  if (sb) sb.onclick = seedDemoData;
  const tb = $("#tickBtn");
  if (tb) tb.onclick = () => { if (state.ticker) { clearInterval(state.ticker); state.ticker = null; } else startTicker(true); render(); };
  const rb = $("#resetBtn");
  if (rb) rb.onclick = async () => { if (confirm("هتمسح البيانات المحلية وتبدأ من جديد. متأكد؟")) { await state.api.resetDemo(); location.reload(); } };
}

/* ---------- مولد البيانات ---------- */
async function seedDemoData() {
  const msg = $("#seedMsg"), btn = $("#seedBtn");
  btn.disabled = true; btn.textContent = "بيتولد…";
  msg.className = "notice notice--info"; msg.textContent = "بيتعمل عملاء ووحدات…"; msg.classList.remove("hidden");
  try {
    const specs = [
      { name: "مصنع النيل للأغذية", contact: "م. أحمد سامي", phone: "01000000001", email: "client1@coldroom.demo", password: "client1234" },
      { name: "مخازن الدلتا", contact: "أ. منى فؤاد", phone: "01000000002", email: "client2@coldroom.demo", password: "client1234" }
    ];
    const created = [];
    for (const s of specs) {
      try { created.push(await state.api.createClient(s)); } catch (e) { /* موجود بالفعل */ }
    }
    await loadAll();
    const c1 = state.clients.find(c => c.name === "مصنع النيل للأغذية") || state.clients[0];
    const c2 = state.clients.find(c => c.name === "مخازن الدلتا") || state.clients[1] || c1;
    if (!c1) throw new Error("مش قادر أنشئ عميل");
    const unitSpecs = [
      { clientId: c1.id, name: "غرفة تبريد ١", location: "خط الإنتاج A", thresholds: { tempMin: 0, tempMax: 5, currentMin: 2, currentMax: 9, pressureMin: 2.6, pressureMax: 6.4 } },
      { clientId: c1.id, name: "غرفة تجميد ١", location: "مخزن التجميد", thresholds: { tempMin: -22, tempMax: -16, currentMin: 2.5, currentMax: 11, pressureMin: 1.4, pressureMax: 4.2 } },
      { clientId: c2.id, name: "غرفة تبريد أ", location: "مخزن الدلتا", thresholds: { tempMin: 1, tempMax: 7, currentMin: 1.5, currentMax: 8, pressureMin: 2.4, pressureMax: 6.2 } }
    ];
    await loadAll();
    const existing = new Set(state.units.map(u => u.name));
    for (const s of unitSpecs) { if (!existing.has(s.name)) await state.api.createUnit(s); }
    await loadAll();
    msg.textContent = "بيتولد قراءات ٧ أيام…";
    const now = Date.now(), step = 10 * 60 * 1000;
    const all = [];
    let i = 0;
    for (const u of state.units) {
      for (let t = now - 7 * 24 * 3600 * 1000; t <= now; t += step) all.push(makeReading(u, t, i++));
    }
    if (state.api.addReadingsBulk) await state.api.addReadingsBulk(all);
    else for (const r of all) await state.api.addReading(r);
    await loadAll(); render();
    const done = document.getElementById("seedMsg");
    if (done) {
      done.className = "notice notice--ok";
      done.innerHTML = "تم. العملاء: <span dir=ltr>client1@coldroom.demo / client1234</span> و <span dir=ltr>client2@coldroom.demo / client1234</span> — " + all.length + " قراءة.";
    }
  } catch (err) {
    msg.className = "notice notice--danger";
    msg.textContent = "حصل خطأ: " + (err.message || err.code || err);
  } finally { btn.disabled = false; btn.textContent = "إنشاء عملاء ووحدات وقراءات ٧ أيام"; }
}

function startTicker(force) {
  if (state.session.role !== "admin") return;
  if (state.ticker && !force) return;
  if (state.ticker) clearInterval(state.ticker);
  state.ticker = setInterval(async () => {
    if (!state.units.length) return;
    const now = Date.now();
    for (const u of state.units) {
      const prev = (state.byUnit[u.id] || []).length;
      const r = makeReading(u, now, prev + 1);
      try { await state.api.addReading(r); (state.byUnit[u.id] ||= []).push(r); } catch (e) {}
    }
    if (state.tab === "overview" || state.tab === "alerts") render();
  }, 60 * 1000);
}

boot().catch(err => {
  console.error(err);
  document.body.insertAdjacentHTML("afterbegin",
    '<div style="background:#FCEAE8;color:#8c2a1f;padding:1rem;font-family:inherit">خطأ في تشغيل اللوحة: ' + esc(err.message || err) + '</div>');
});
