# Prestige Panel — Railway Edition

پورت‌شده از **Cloudflare Workers** به **Node.js** برای اجرا روی **Railway** (یا هر هاست دیگری که Node/Docker را ساپورت کند). هدف این نسخه این است که هرکسی بتواند این ریپو را **فورک** کند، مستقیم روی Railway دیپلویش کند، و نسخه‌ی مستقل خودش را داشته باشد — بدون وابستگی به اکانت Cloudflare و بدون خطر Suspend شدن (کد 9109).

## چی تغییر کرد؟

منطق اصلی پنل (`zeus.js`, حدود ۶۲۰۰ خط) **دست‌نخورده** باقی مانده — فقط یک خط import عوض شده. سه API مخصوص Cloudflare با شیم (shim) جایگزین شدند:

| قابلیت Cloudflare Workers | جایگزین در Node/Railway |
|---|---|
| `import { connect } from "cloudflare:sockets"` | `shims/sockets.js` — همون کار را با `net.connect` + Web Streams انجام می‌دهد |
| `env.DB` (Cloudflare D1) | `shims/d1-sqlite.js` — همون API (`prepare().bind().first()/.all()/.run()`) روی یک فایل SQLite واقعی (`better-sqlite3`) |
| `new WebSocketPair()` + `Response({webSocket})` | `shims/websocketpair.js` + بریج در `server.js` با کتابخانه‌ی `ws` |

لیست‌های پروکسی (`proxy/*.txt` و آدرس‌های VIP) در کد اصلی هم مستقیم از GitHub (`IR-NETLIFY/zeus`) با fetch خونده می‌شن، نه از فایل لوکال — پس نیازی به کپی کردن پوشه‌ی `proxy/` نبود.

## دیپلوی روی Railway

1. این ریپو رو **Fork** کن (یا مستقیم پوش کن روی گیت‌هاب خودت).
2. توی Railway: **New Project → Deploy from GitHub repo** و ریپو رو انتخاب کن.
3. Railway به خاطر وجود `railway.json` خودش با Dockerfile بیلد می‌کنه.
4. یک **Volume** بساز و mount کن روی مسیر `/data` (Settings → Volumes). این کار ضروریه چون دیتابیس SQLite (کاربران، تنظیمات، پسورد پنل) داخل همین مسیر ذخیره میشه؛ بدون Volume با هر ری‌دیپلوی همه‌چیز پاک میشه.
5. متغیر محیطی لازم نیست چیز خاصی ست کنی؛ `PORT` رو خود Railway میده. اگه خواستی مسیر دیتابیس رو عوض کنی، `DB_PATH` رو ست کن (باید داخل همون Volume باشه).
6. بعد از دیپلوی، آدرس Railway رو باز کن → مسیر `/panel` یا `/login` برای اولین بار پسورد پنل رو ست می‌کنه.

## اجرای لوکال (تست قبل از دیپلوی)

```bash
npm install
mkdir -p data
DB_PATH=./data/prestige.db node server.js
```

یا با Docker:

```bash
docker build -t prestige-panel .
docker run -p 8080:8080 -v $(pwd)/data:/data prestige-panel
```

## نکات مهم قبل از استفاده‌ی واقعی

- **حذف رمز/توکن‌های قدیمی:** قبل از پوش روی گیت‌هاب عمومی، فایل `zeus deployer.js` و `wrangler.toml` قدیمی (که `database_id` کلودفلر داشت) رو یا حذف کن یا مطمئن شو هیچ API Token/Account ID واقعی داخلش نمونده. این‌ها دیگه لازم نیستن چون دیپلوی از طریق Railway انجام میشه نه دیپلویر کلودفلری.
- **دامنه/HTTPS:** Railway خودش پشت یک پروکسی HTTPS هست، پس نیازی به تنظیم TLS دستی نیست؛ هدر `X-Forwarded-Proto` رو `server.js` می‌خونه تا URLها درست ساخته بشن.
- **آی‌پی واقعی کاربر:** به جای هدر `CF-Connecting-IP` مخصوص کلودفلر، `server.js` این هدر رو خودش از `X-Forwarded-For` می‌سازه تا محدودیت‌های per-IP (که در `zeus.js` هست) بدون تغییر کار کنن.
- **پرفورمنس/جغرافیا:** روی Cloudflare Workers، ترافیک از نزدیک‌ترین edge دنیا رد میشه؛ روی Railway همه‌چیز از یک ریجن ثابت (که موقع ساخت پروژه انتخاب می‌کنی) اجرا میشه. برای کاربرای ایران بهتره ریجنی رو انتخاب کنی که لتنسی کمتری داره (مثلاً اروپا).
- بستن پورت‌های خروجی: بعضی هاست‌ها پورت‌های غیر ۸۰/۴۴۳ رو خروجی محدود می‌کنن؛ Railway معمولاً محدودیت پورت خروجی نداره ولی اگه پروکسی روی پورت خاصی وصل نشد، همین رو چک کن.

## ساختار پروژه

```
.
├── server.js              # نقطه‌ی ورود Node/Railway (bridge بین HTTP خام و fetch handler)
├── zeus.js                # منطق اصلی پنل (بدون تغییر جز خط import سوکت)
├── shims/
│   ├── sockets.js         # جایگزین cloudflare:sockets
│   ├── d1-sqlite.js       # جایگزین Cloudflare D1
│   └── websocketpair.js   # جایگزین WebSocketPair
├── Dockerfile
├── railway.json
└── .env.example
```

## برای کسانی که فورک می‌کنن

نیازی به ساخت اکانت Cloudflare یا Wrangler نیست. فقط فورک کن → به Railway وصل کن → Volume بساز → دیپلوی. برای آپدیت گرفتن از نسخه‌ی اصلی زئوس در آینده، چون فقط یک خط `zeus.js` تغییر کرده، merge/rebase کردن آپدیت‌های بالادستی ساده می‌مونه.
