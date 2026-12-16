/* ============================================================
   طبقة البيانات — نفس الواجهة لوضعين:
   1) firebase: قاعدة بيانات Firebase حقيقية
   2) demo:     بيانات محلية في المتصفح (للعرض بدون سيرفر)
   الاختيار تلقائي: لو FIREBASE_CONFIG متعبّى يبقى firebase.
   ============================================================ */

const FB_VER = "10.12.2";

export function mode() {
  const c = window.FIREBASE_CONFIG || {};
  return c.apiKey && c.projectId ? "firebase" : "demo";
}

/* ---------- أدوات مشتركة ---------- */
export const DEFAULTS = {
  thresholds: { tempMin: 0, tempMax: 6, currentMin: 1.5, currentMax: 9, pressureMin: 2.5, pressureMax: 6.5 }
};

export function unitState(reading, th) {
  if (!reading) return "unknown";
  const t = { ...DEFAULTS.thresholds, ...(th || {}) };
  const faults = [], warns = [];
  if (reading.tempC > t.tempMax + 2) faults.push("حرارة عالية جدًا");
  else if (reading.tempC > t.tempMax) warns.push("حرارة أعلى من الحد");
  else if (reading.tempC < t.tempMin - 2) faults.push("حرارة منخفضة جدًا");
  else if (reading.tempC < t.tempMin) warns.push("حرارة أقل من الحد");
  if (reading.currentA > t.currentMax * 1.15) faults.push("أمبير عالي جدًا");
  else if (reading.currentA > t.currentMax) warns.push("أمبير أعلى من الحد");
  else if (reading.currentA < t.currentMin) warns.push("أمبير أقل من الحد");
  if (reading.pressureBar > t.pressureMax * 1.15 || reading.pressureBar < t.pressureMin * 0.85) faults.push("ضغط فريون خارج المدى");
  else if (reading.pressureBar > t.pressureMax || reading.pressureBar < t.pressureMin) warns.push("ضغط فريون غير طبيعي");
  if (faults.length) return "fault";
  if (warns.length) return "warn";
  return "ok";
}

export function alertsFor(reading, th, unitName) {
  if (!reading) return [];
  const t = { ...DEFAULTS.thresholds, ...(th || {}) };
  const out = [];
  const add = (sev, text) => out.push({ severity: sev, text, unit: unitName, ts: reading.ts });
  if (reading.tempC > t.tempMax) add(reading.tempC > t.tempMax + 2 ? "fault" : "warn", `الحرارة ${reading.tempC.toFixed(1)}°م أعلى من الحد ${t.tempMax}°م`);
  if (reading.tempC < t.tempMin) add(reading.tempC < t.tempMin - 2 ? "fault" : "warn", `الحرارة ${reading.tempC.toFixed(1)}°م أقل من الحد ${t.tempMin}°م`);
  if (reading.currentA > t.currentMax) add(reading.currentA > t.currentMax * 1.15 ? "fault" : "warn", `الأمبير ${reading.currentA.toFixed(1)}A أعلى من الحد ${t.currentMax}A`);
  if (reading.currentA < t.currentMin) add("warn", `الأمبير ${reading.currentA.toFixed(1)}A أقل من الحد ${t.currentMin}A`);
  if (reading.pressureBar > t.pressureMax) add(reading.pressureBar > t.pressureMax * 1.15 ? "fault" : "warn", `ضغط الفريون ${reading.pressureBar.toFixed(1)} بار أعلى من الحد ${t.pressureMax}`);
  if (reading.pressureBar < t.pressureMin) add(reading.pressureBar < t.pressureMin * 0.85 ? "fault" : "warn", `ضغط الفريون ${reading.pressureBar.toFixed(1)} بار أقل من الحد ${t.pressureMin}`);
  return out;
}

/* ---------- مولد القراءات التجريبية ---------- */
export function makeReading(unit, ts, i) {
  const th = { ...DEFAULTS.thresholds, ...(unit.thresholds || {}) };
  const base = (th.tempMin + th.tempMax) / 2;
  const span = Math.max(1.2, (th.tempMax - th.tempMin) / 2);
  const hour = new Date(ts).getHours();
  const dayCycle = Math.sin(((hour - 5) / 24) * Math.PI * 2);          // فتح أبواب أكتر في النهار
  const noise = (Math.sin(i * 0.7) + Math.sin(i * 1.9)) / 2;
  let temp = base + dayCycle * span * 0.55 + noise * span * 0.22;
  const cBase = (th.currentMin + th.currentMax) / 2;
  let current = cBase + dayCycle * (th.currentMax - th.currentMin) * 0.22 + noise * 0.5;
  let pressure = (th.pressureMin + th.pressureMax) / 2 + noise * 0.18;
  // أحداث متفرقة: ارتفاع حرارة / سحب أمبير عالي / انخفاض ضغط
  const r = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
  if (r > 0.985) temp += span * 0.9;
  if (r > 0.96 && r < 0.975) current += (th.currentMax - th.currentMin) * 0.5;
  if (r > 0.93 && r < 0.94) pressure -= 1.1;
  return {
    unitId: unit.id, clientId: unit.clientId, ts,
    tempC: +temp.toFixed(2), currentA: +current.toFixed(2), pressureBar: +pressure.toFixed(2),
    compressorOn: current > cBase * 0.75
  };
}

/* ============================================================
   وضع العرض التجريبي (بدون Firebase)
   ============================================================ */
const LS_KEY = "coldroom_demo_v1";

function seedDemo() {
  const clients = [
    { id: "c1", name: "مصنع النيل للأغذية", phone: "01000000001", contact: "م. أحمد سامي" },
    { id: "c2", name: "مخازن الدلتا", phone: "01000000002", contact: "أ. منى فؤاد" }
  ];
  const units = [
    { id: "u1", clientId: "c1", name: "غرفة تبريد ١", location: "خط الإنتاج A", thresholds: { tempMin: 0, tempMax: 5, currentMin: 2, currentMax: 9, pressureMin: 2.6, pressureMax: 6.4 } },
    { id: "u2", clientId: "c1", name: "غرفة تجميد ١", location: "مخزن التجميد", thresholds: { tempMin: -22, tempMax: -16, currentMin: 2.5, currentMax: 11, pressureMin: 1.4, pressureMax: 4.2 } },
    { id: "u3", clientId: "c2", name: "غرفة تبريد أ", location: "مخزن الدلتا - الدور الأرضي", thresholds: { tempMin: 1, tempMax: 7, currentMin: 1.5, currentMax: 8, pressureMin: 2.4, pressureMax: 6.2 } }
  ];
  const users = [
    { uid: "admin1", email: (window.DEMO_ADMIN || {}).email || "admin@demo.local", password: (window.DEMO_ADMIN || {}).password || "admin1234", role: "admin", name: "إدارة النظام" },
    { uid: "client1", email: "client1@demo.local", password: "client1234", role: "client", clientId: "c1", name: "مصنع النيل للأغذية" },
    { uid: "client2", email: "client2@demo.local", password: "client1234", role: "client", clientId: "c2", name: "مخازن الدلتا" }
  ];
  const readings = [];
  const now = Date.now();
  const step = 10 * 60 * 1000;            // قراءة كل 10 دقائق لآخر 7 أيام
  let i = 0;
  for (const u of units) {
    for (let t = now - 7 * 24 * 3600 * 1000; t <= now; t += step) {
      readings.push(makeReading(u, t, i++));
    }
  }
  return { clients, units, users, readings, seededAt: now };
}

function loadDemo() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  const s = seedDemo();
  saveDemo(s);
  return s;
}
function saveDemo(s) { try { localStorage.setItem(LS_KEY, JSON.stringify(s)); } catch (e) {} }

const demoApi = {
  mode: "demo",
  async signIn(email, password) {
    const s = loadDemo();
    const u = s.users.find(x => x.email.toLowerCase() === String(email).toLowerCase() && x.password === password);
    if (!u) throw new Error("auth/invalid-credential");
    const sess = { uid: u.uid, email: u.email, role: u.role, clientId: u.clientId || null, name: u.name };
    sessionStorage.setItem("coldroom_session", JSON.stringify(sess));
    return sess;
  },
  async restore() {
    try { const s = sessionStorage.getItem("coldroom_session"); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  },
  async signOut() { sessionStorage.removeItem("coldroom_session"); },
  async listClients() { return loadDemo().clients.slice(); },
  async listUnits(clientId) {
    const s = loadDemo();
    return s.units.filter(u => !clientId || u.clientId === clientId).slice();
  },
  async getReadings(unitIds, sinceMs) {
    const s = loadDemo();
    const set = new Set(unitIds);
    return s.readings.filter(r => set.has(r.unitId) && r.ts >= sinceMs).sort((a, b) => a.ts - b.ts);
  },
  async createClient({ name, phone, contact, email, password }) {
    const s = loadDemo();
    if (s.users.some(u => u.email.toLowerCase() === String(email).toLowerCase())) throw new Error("auth/email-already-in-use");
    const id = "c" + (s.clients.length + 1) + "_" + Math.random().toString(36).slice(2, 6);
    s.clients.push({ id, name, phone, contact });
    s.users.push({ uid: "u_" + id, email, password, role: "client", clientId: id, name });
    saveDemo(s);
    return { id };
  },
  async createUnit({ clientId, name, location, thresholds }) {
    const s = loadDemo();
    const id = "u" + (s.units.length + 1) + "_" + Math.random().toString(36).slice(2, 6);
    s.units.push({ id, clientId, name, location, thresholds: { ...DEFAULTS.thresholds, ...(thresholds || {}) } });
    saveDemo(s);
    return { id };
  },
  async updateThresholds(unitId, thresholds) {
    const s = loadDemo();
    const u = s.units.find(x => x.id === unitId);
    if (u) u.thresholds = { ...DEFAULTS.thresholds, ...thresholds };
    saveDemo(s);
  },
  async addReading(reading) {
    const s = loadDemo();
    s.readings.push(reading);
    const cut = Date.now() - 8 * 24 * 3600 * 1000;
    s.readings = s.readings.filter(r => r.ts >= cut);
    saveDemo(s);
  },
  async addReadingsBulk(list) {
    const s = loadDemo();
    s.readings.push(...list);
    const cut = Date.now() - 8 * 24 * 3600 * 1000;
    s.readings = s.readings.filter(r => r.ts >= cut);
    saveDemo(s);
  },
  async countUnits() { return loadDemo().units.length; },
  async resetDemo() { localStorage.removeItem(LS_KEY); sessionStorage.removeItem("coldroom_session"); }
};

/* ============================================================
   وضع Firebase
   ============================================================ */
async function makeFirebaseApi() {
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app.js`);
  const A = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-auth.js`);
  const F = await import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-firestore.js`);

  const app = initializeApp(window.FIREBASE_CONFIG);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);

  const profileOf = async (uid) => {
    const snap = await F.getDoc(F.doc(db, "users", uid));
    if (!snap.exists()) throw new Error("profile/missing");
    return { uid, ...snap.data() };
  };

  return {
    mode: "firebase",
    async signIn(email, password) {
      const cred = await A.signInWithEmailAndPassword(auth, email, password);
      return await profileOf(cred.user.uid);
    },
    async restore() {
      return await new Promise((resolve) => {
        const unsub = A.onAuthStateChanged(auth, async (u) => {
          unsub();
          if (!u) return resolve(null);
          try { resolve(await profileOf(u.uid)); } catch (e) { resolve(null); }
        });
      });
    },
    async signOut() { await A.signOut(auth); },
    async listClients() {
      const q = F.query(F.collection(db, "clients"), F.orderBy("name"));
      const snap = await F.getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    },
    async listUnits(clientId) {
      // من غير orderBy مع where عشان مانحتاجش فهرس مركب: الترتيب بيحصل بعد القراءة
      const col = F.collection(db, "units");
      const q = clientId ? F.query(col, F.where("clientId", "==", clientId)) : F.query(col);
      const snap = await F.getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name), "ar"));
    },
    async getReadings(unitIds, sinceMs) {
      const out = [];
      for (const uid of unitIds) {
        const q = F.query(
          F.collection(db, "units", uid, "readings"),
          F.where("ts", ">=", sinceMs),
          F.orderBy("ts", "asc"),
          F.limit(4000)
        );
        const snap = await F.getDocs(q);
        snap.docs.forEach(d => out.push({ id: d.id, ...d.data() }));
      }
      return out.sort((a, b) => a.ts - b.ts);
    },
    async createClient({ name, phone, contact, email, password }) {
      // إنشاء حساب العميل من غير ما الأدمن يخرج من حسابه: تطبيق Firebase ثانوي
      const secondary = initializeApp(window.FIREBASE_CONFIG, "secondary-" + Date.now());
      const sAuth = A.getAuth(secondary);
      const cred = await A.createUserWithEmailAndPassword(sAuth, email, password);
      const uid = cred.user.uid;
      await A.signOut(sAuth);
      const clientRef = F.doc(F.collection(db, "clients"));
      const batch = F.writeBatch(db);
      batch.set(clientRef, { name, phone: phone || "", contact: contact || "", createdAt: Date.now() });
      batch.set(F.doc(db, "users", uid), { email, role: "client", clientId: clientRef.id, name });
      await batch.commit();
      return { id: clientRef.id, uid };
    },
    async createUnit({ clientId, name, location, thresholds }) {
      const ref = F.doc(F.collection(db, "units"));
      await F.setDoc(ref, {
        clientId, name, location: location || "",
        thresholds: { ...DEFAULTS.thresholds, ...(thresholds || {}) },
        createdAt: Date.now()
      });
      return { id: ref.id };
    },
    async updateThresholds(unitId, thresholds) {
      await F.updateDoc(F.doc(db, "units", unitId), { thresholds });
    },
    async addReading(reading) {
      const ref = F.doc(F.collection(db, "units", reading.unitId, "readings"));
      await F.setDoc(ref, { ...reading, ts: reading.ts });
    },
    async addReadingsBulk(list) {
      for (let i = 0; i < list.length; i += 400) {
        const chunk = list.slice(i, i + 400);
        const batch = F.writeBatch(db);
        for (const r of chunk) {
          const ref = F.doc(F.collection(db, "units", r.unitId, "readings"));
          batch.set(ref, { ...r });
        }
        await batch.commit();
      }
    },
    async countUnits() {
      const snap = await F.getDocs(F.query(F.collection(db, "units"), F.limit(1)));
      return snap.size;
    }
  };
}

let _api = null;
export async function getApi() {
  if (_api) return _api;
  _api = mode() === "firebase" ? await makeFirebaseApi() : demoApi;
  return _api;
}
