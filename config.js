/* ============================================================
   إعدادات العلامة التجارية — عدّل من هنا فقط
   كل اسم أو رقم أو لوجو أو لون في الموقع بيتقري من هنا.
   ============================================================ */
window.BRAND = {
  nameAr: "شركة التبريد المصرية",
  nameEn: "Cold Rooms Co.",
  tagline: "تأسيس غرف تبريد وتجميد للمصانع والشركات",
  logoText: "تبريد",              // يظهر جوه مربع اللوجو لو مفيش صورة
  logoImage: "",                   // مثال: "assets/logo.png" — سيبه فاضي لو مفيش صورة
  phone: "+20 100 000 0000",       // يظهر للزائر
  phoneHref: "+201000000000",      // اللي بيتفتح لما يدوس
  whatsapp: "201000000000",        // من غير + ومن غير 00
  email: "info@example.com",
  address: "المعادي، القاهرة",
  hours: "السبت - الخميس، 9 ص إلى 6 م",
  founded: "2015",
  social: { facebook: "", instagram: "" },
  colors: {
    primary: "#0B5C66",
    primaryDark: "#073F46",
    accent: "#F2A63B",
    ice: "#E8F4F6",
    ink: "#12262B",
    muted: "#5C7075",
    ok: "#1E8E5A",
    warn: "#C77A11",
    danger: "#C0392B",
    line: "#D7E3E5",
    bg: "#F6FAFB"
  }
};

/* ============================================================
   إعدادات Firebase — تُملأ بعد إنشاء المشروع
   سيبها فاضية لو عايز الموقع يشتغل بوضع العرض التجريبي المحلي.
   ============================================================ */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyBNLrNIv5HjDfMHDbQMa0f7Eone7w2zYno",
  authDomain: "coldroom-monitor-c9f92.firebaseapp.com",
  projectId: "coldroom-monitor-c9f92",
  storageBucket: "coldroom-monitor-c9f92.firebasestorage.app",
  messagingSenderId: "787189663492",
  appId: "1:787189663492:web:25609548aee41c78fab251"
};

/* أول حساب أدمن في وضع العرض التجريبي (مش Firebase) */
window.DEMO_ADMIN = { email: "admin@demo.local", password: "admin1234" };
