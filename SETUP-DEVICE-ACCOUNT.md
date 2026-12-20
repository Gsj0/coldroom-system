# حساب الجهاز (ESP32) — خطوات النشر والكتابة

الملف ده بيوصف الحاجة الوحيدة الناقصة عشان الجهاز يبعت قراءات حقيقية للوحة:
إزاي الجهاز يدخل على Firebase وإزاي يكتب، من غير ما نفتح قاعدة البيانات للكل.

**مهم:** القواعد في `firestore.rules` مش بتشتغل بمجرد ما تتحفظ في الريبو.
لازم تتنشر من Firebase Console (خطوة ٣ تحت).

---

## ١. إنشاء حساب الجهاز

Firebase Console → Authentication → Users → **Add user**:

| الحقل | القيمة |
|---|---|
| Email | `device.<unitId>@coldroom.app` — بدّل `<unitId>` بمعرّف الوحدة من Firestore |
| Password | كلمة سر طويلة عشوائية (20 حرف أو أكتر) — تتحفظ عندك، مش في الكود |

بعدها Firestore → Users → **Add document** بالمعرّف اللي ظهر في Authentication (الـ UID):

```json
{
  "role": "device",
  "unitId": "<unitId>",
  "name": "جهاز <اسم الوحدة>"
}
```

`unitId` هو نفسه معرّف المستند في مجموعة `units`. الجهاز بيكتب على الوحدة دي بس.

> جهاز واحد لكل وحدة. لو فيه أكتر من وحدة، كرّر الخطوتين لكل واحدة، وكل جهاز بياخد
> الـ email والـ password بتوعه.

---

## ٢. اللي بيتسلّم لمين بيكتب كود الـ ESP32

```
PROJECT_ID = coldroom-monitor-c9f92
API_KEY    = <نفس apiKey اللي في config.js>
EMAIL      = device.<unitId>@coldroom.app
PASSWORD   = <كلمة السر اللي حطيتها>
UNIT_ID    = <unitId>
```

مفيش أي مفاتيح سرية تانية. الـ API_KEY مش سر — هو بيحدد المشروع بس، والصلاحية كلها
جاية من الـ idToken بتاع الحساب.

---

## ٣. نشر القواعد

Firebase Console → Firestore Database → Rules → الصق محتوى `firestore.rules` بالكامل → **Publish**.

اللي بتضيفه النسخة دي:

- `role = "device"` مع `unitId` يقدر **يعمل** قراءة جديدة في `units/<unitId>/readings` لوحده بس.
- القراءة لازم تكون فيها الحقول الخمسة دي وبس: `ts, tempC, currentA, pressureBar, compressorOn`،
  بأنواعها الصحيحة (رقم/بولين)، و`ts` بالمللي ثانية.
- الجهاز **مش** بيقدر يعدّل أو يمسح قراءة، ومش بيقرا وحدات تانية ولا عملاء ولا مستخدمين.
- العميل زي ما هو: بيقرا عملاءه ووحداته وقراءاته بس. الأدمن زي ما هو: كل حاجة.

---

## ٤. طريقة الكتابة من الجهاز (REST)

### أ. تسجيل الدخول (مرة كل ساعة تقريبًا)

```
POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=API_KEY
Content-Type: application/json

{"email": "device.<unitId>@coldroom.app", "password": "...", "returnSecureToken": true}
```

الرد فيه `idToken` (صلاحيته ساعة) و`refreshToken`.

تجديد التوكن من غير ما تبعته الإيميل والباسورد تاني:

```
POST https://securetoken.googleapis.com/v1/token?key=API_KEY
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token&refresh_token=REFRESH_TOKEN
```

الرد فيه `id_token` جديد.

### ب. كتابة القراءة

```
POST https://firestore.googleapis.com/v1/projects/coldroom-monitor-c9f92/databases/(default)/documents/units/UNIT_ID/readings?key=API_KEY
Authorization: Bearer ID_TOKEN
Content-Type: application/json

{
  "fields": {
    "ts":           {"integerValue": "1734690000000"},
    "tempC":        {"doubleValue": 2.4},
    "currentA":     {"doubleValue": 5.4},
    "pressureBar":  {"doubleValue": 4.5},
    "compressorOn": {"booleanValue": true}
  }
}
```

- `ts` بالمللي ثانية (13 رقم)، و`integerValue` بيتكتب **كنص** في JSON.
- `doubleValue` للأرقام العشرية، `booleanValue` لصح/غلط.
- المعرّف الجديد بيتولد تلقائي. لو حبيت تتحكم فيه:
  `?documentId=<معرّف فريد>` — وساعتها لو المستند موجود بيرجع خطأ (الإنشاء بس مسموح).
- الرد 200 معناه اتكتب. 403 معناه التوكن خلص أو الحساب مش `device` أو `unitId` مش مطابق.

### ج. اختبار سريع

بعد ما تبعت قراءة واحدة، افتح اللوحة بحساب الأدمن: الوحدة المفروض تطلع بقراءة جديدة
ووقتها الحالي. لو ظهرت رسالة «لسه مفيش قراءات من …» يبقى الكتابة ماوصلتش.

---

## ملاحظات

- القراءات مش بتتقرا من الجهاز؛ الجهاز بيكتب بس.
- كل قراءة بتتخزن كـ document في subcollection الوحدة. للتنضيف الدوري (قراءات أقدم من
  مدة معينة) نحتاج دالة مجدولة أو تنضيف يدوي — مش جزء من المرحلة دي.
- تغيير `unitId` لحساب جهاز = تعديل مستند `users/<uid>` بس.
