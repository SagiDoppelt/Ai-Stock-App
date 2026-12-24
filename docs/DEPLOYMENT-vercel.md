# פריסה ל-Vercel

המדריך מניח שהקוד כבר נמצא ב-GitHub. כל שלב שכרוך בהרשמה או בתשלום הוא החלטה שלך.

## 1. חשבונות שצריך

| חשבון | חובה? | הערה |
|---|---|---|
| GitHub | כן | המאגר `ai-stock-app` |
| Vercel | כן | Hobby חינם מספיק להתחלה |
| Neon (או Supabase) | כן | PostgreSQL. חינם מספיק להתחלה |
| Finnhub | לנתונים אמיתיים | מפתח חינם |
| Financial Modeling Prep | לנתונים אמיתיים | חינם מוגבל לכ-87 סימבולים. Starter ‏$29 לחודש לכל ארה"ב |
| Anthropic Console | לא חובה | בלעדיו כפתורי ה-AI מציגים "AI לא זמין" |

## 2. מסד נתונים (Neon)

1. צור פרויקט ב-Neon, באזור קרוב לאזור ה-Vercel (למשל `us-east-1`).
2. העתק את ה-connection string במצב **pooled** (מכיל `-pooler`), עם `sslmode=require`.
3. הטבלאות נוצרות לבד: פריסת Production מריצה את המיגרציות לפני ה-build (`scripts/vercel-build.ts`), ואפשר להריץ שוב בבטחה. הרצה ידנית: `npm run db:migrate` עם `DATABASE_URL`.

## 3. חיבור המאגר ל-Vercel

1. ב-Vercel: **Add New → Project → Import** את המאגר מ-GitHub.
2. Framework: Next.js (מזוהה אוטומטית). אין צורך לשנות פקודות build.

## 4. משתני סביבה

ב-**Project → Settings → Environment Variables**, לסביבת Production:

| משתנה | ערך |
|---|---|
| `DATABASE_URL` | מ-Neon |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | רק לדומיין פרטי. בלעדיו נלקחת כתובת ה-Production של Vercel |
| `CRON_SECRET` | `openssl rand -hex 32` |
| `ADMIN_USER_IDS` או `OWNER_EMAILS` | מי מאשר משתמשים חדשים. הסבר ב-[מדריך הצעדים](DEPLOY-STEPS-HE.md) |
| `FINNHUB_API_KEY`, `FMP_API_KEY` | מהספקים |
| `SEC_USER_AGENT` | `StockScope your-email@example.com` |
| `ANTHROPIC_API_KEY` | לא חובה |
| `DATA_MODE` | השאר ריק (live כשיש מפתחות) או `demo` |

**אל תגדיר** `ALLOW_EMBEDDED_DB` בייצור.

## 5. Cron

`vercel.json` מגדיר חמש משימות: ארבע לדוחות השוק (טרום פתיחה ואחרי סגירה, כל אחת בשני זמני UTC לשעון קיץ וחורף, בימים שני עד שישי), ואחת לרענון התוכן של הפיד האישי (`/api/cron/content`, פעם ביום). הפיד מתרענן גם לבד כשמשתמש נכנס, אז ה-cron הוא רק גיבוי. Vercel שולח את `CRON_SECRET` כ-Bearer token באופן אוטומטי. בתוכנית Hobby ההרצה יכולה לקרות בכל רגע בתוך השעה שנקבעה. הקוד בודק בעצמו את חלון הזמן, חגים וימים מקוצרים, ומייצר דוח אחד ליום.

Vercel מסמנת את Cron Jobs כפיצ'ר legacy שיעבור ל-Schedules. כרגע הוא עדיין עובד בכל התוכניות.

## 6. בדיקות לפני ואחרי עלייה

- [ ] `npm run check` ו-`npm run build` עוברים מקומית.
- [ ] `https://<domain>/api/health` מחזיר `"status":"ok"`.
- [ ] הרשמה, התחברות, יצירת תיק והוספת עסקה עובדים.
- [ ] משתמש שני לא רואה את התיק של הראשון.
- [ ] בדיקה ידנית של הקרון:
  `curl -H "Authorization: Bearer $CRON_SECRET" "https://<domain>/api/cron/reports?kind=pre_market&force=1"`
- [ ] בדף Settings מופיע מצב הספקים הנכון (live, ולא demo).

## 7. גרסאות חדשות

כל push ל-`main` יוצר פריסת Production, וכל Pull Request מקבל Preview. כששינית את `schema.ts`: הרץ `npm run db:generate`, ובצע commit למיגרציה. היא תרוץ בפריסת ה-Production הבאה, ואם היא נכשלת הפריסה נעצרת והגרסה הקודמת ממשיכה לפעול.

## 8. לוגים

**Project → Logs** (בקשות ושגיאות) ו-**Settings → Cron Jobs** (היסטוריית ההרצות). שגיאות מסומנות לפי מקור: `[api]`, `[service]`, `[reports]`, `[auth]`.

## 9. עצירה והימנעות מחיובים

- Vercel Hobby לא מחייב. כדי לעצור קרון: מחק אותו מ-`vercel.json` או השבת ב-**Settings → Cron Jobs**.
- Neon Free לא מחייב. אם שדרגת, מחק את הפרויקט ב-**Settings → Delete project**.
- FMP ו-Anthropic: בטל מנוי ב-Dashboard שלהם. ב-Anthropic Console אפשר להגדיר תקרת הוצאה חודשית.
- מחיקת הפרויקט ב-Vercel: **Settings → Advanced → Delete Project**.
