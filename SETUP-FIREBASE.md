# ربط قاعدة البيانات (Firebase)

المشروع الحالي متوصّل بالفعل بمشروع Firebase اسمه `coldroom-monitor`.
الخطوات دي لو عايز تعمل مشروع جديد بحسابك انت.

## ١) إنشاء المشروع

1. افتح <https://console.firebase.google.com> واختار **Create a project**.
2. الاسم: `coldroom-monitor` (أو أي اسم)، واقفل Google Analytics لو مش محتاجها.
3. بعد الإنشاء: **Build → Authentication → Get started → Email/Password → Enable → Save**.

## ٢) قاعدة البيانات

1. **Build → Firestore Database → Create database**.
2. اختار **Standard edition**.
3. المكان: **me-central1 (Doha)** — أقرب مكان لمصر. المكان مش بيتغير بعد الإنشاء.
4. اختار **Start in production mode** (بيبدأ مقفول، وده الصح).

## ٣) قواعد الأمان

1. من Firestore افتح تبويب **Rules**.
2. امسح اللي موجود، والصق محتوى ملف `firestore.rules` من الريبو.
3. **Publish**.

## ٤) تسجيل تطبيق الويب وأخذ الإعدادات

1. **Project settings (الترس) → General → Your apps → علامة `</>` (Web)**.
2. اسم التطبيق: `coldroom-web`، ومتقفّلش Firebase Hosting.
3. هتلاقي كود فيه `firebaseConfig`. انسخ القيم.
4. افتح `config.js` واملأ `window.FIREBASE_CONFIG` بالقيم دي.

بعد كده الموقع بيشتغل على قاعدة البيانات الحقيقية تلقائيًا. لو `FIREBASE_CONFIG` فاضي، الموقع بيشتغل في وضع عرض محلي في المتصفح.

## ٥) أول حساب أدمن

الحسابات بتتعمل من الأدمن، فالأدمن الأول لازم يتعمل بإيدك:

1. **Authentication → Users → Add user**: إيميل وباسورد.
2. من **Firestore → Data** اعمل collection اسمها `users`، وجوّاها document بالـ **UID** بتاع الحساب ده (هتلاقيه في صفحة Users)، وفيه الحقول:
   - `email`: نفس الإيميل
   - `role`: `admin`
   - `name`: اسمك

من غير الخطوة دي الحساب بيدخل بس مش شايف أي بيانات (القواعد بتمنع).

## ٦) النشر على GitHub Pages

الريبو لازم يكون **Public** عشان GitHub Pages يشتغل على الخطة المجانية.

1. من الريبو: **Settings → Pages**.
2. Source: **Deploy from a branch**، والبرانش `main`، والمجلد `/ (root)`.
3. الموقع هيبقى على `https://<username>.github.io/<repo>/`.

## ملاحظات أمان

- `apiKey` بتاع Firebase مش سر: هو معرّف للمشروع، والحماية الحقيقية في `firestore.rules`.
- أي حد يقدر يعمل حساب Auth (لأن Email/Password مفعّل)، لكن من غير مستند في `users` القواعد بتمنعه من قراءة أي حاجة.
- كتابة القراءات مقصورة على الأدمن في المرحلة الأولى. في المرحلة التانية جهاز ESP32 هيكتب القراءات، وساعتها هتتضاف طريقة مصادقة للجهاز (Service Account أو Cloud Function) بدل ما نفتح الكتابة للعملاء.
