# פריסה ל-Google Cloud Run

חלופה ל-Vercel. דורשת חשבון Google Cloud עם חיוב מופעל (יש מכסה חינמית, אבל צריך כרטיס אשראי).

## 1. דרישות

- פרויקט ב-Google Cloud עם Billing מופעל.
- `gcloud` מותקן ומחובר: `gcloud auth login && gcloud config set project <PROJECT_ID>`.
- מסד PostgreSQL: Neon (פשוט וזול) או Cloud SQL (יקר יותר, בתוך GCP).

## 2. הפעלת שירותים

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  cloudbuild.googleapis.com secretmanager.googleapis.com cloudscheduler.googleapis.com
```

## 3. סודות (Secret Manager)

```bash
printf '%s' "postgresql://..." | gcloud secrets create DATABASE_URL --data-file=-
openssl rand -base64 32 | tr -d '\n' | gcloud secrets create BETTER_AUTH_SECRET --data-file=-
openssl rand -hex 32 | tr -d '\n' | gcloud secrets create CRON_SECRET --data-file=-
printf '%s' "<key>" | gcloud secrets create FINNHUB_API_KEY --data-file=-
printf '%s' "<key>" | gcloud secrets create FMP_API_KEY --data-file=-
# אופציונלי: ANTHROPIC_API_KEY
```

תן ל-service account של Cloud Run הרשאת `roles/secretmanager.secretAccessor`.

## 4. מיגרציות

```bash
DATABASE_URL="postgresql://..." npm run db:migrate
```

## 5. בנייה ופריסה

ה-`Dockerfile` בונה פלט `standalone` של Next.js ורץ כמשתמש לא-root על פורט 8080.

```bash
REGION=us-east1
gcloud run deploy stockscope --source . --region $REGION --allow-unauthenticated \
  --set-secrets DATABASE_URL=DATABASE_URL:latest,BETTER_AUTH_SECRET=BETTER_AUTH_SECRET:latest,CRON_SECRET=CRON_SECRET:latest,FINNHUB_API_KEY=FINNHUB_API_KEY:latest,FMP_API_KEY=FMP_API_KEY:latest \
  --set-env-vars SEC_USER_AGENT="StockScope your-email@example.com" \
  --min-instances 0 --max-instances 2 --memory 1Gi
```

אחרי הפריסה הראשונה, עדכן את `BETTER_AUTH_URL` לכתובת השירות:

```bash
gcloud run services update stockscope --region $REGION --set-env-vars BETTER_AUTH_URL=https://stockscope-xxxx.run.app
```

`--allow-unauthenticated` הופך את האתר לציבורי. נתוני התיק מוגנים בהתחברות בכל מקרה.

## 6. Cloud Scheduler (דוחות)

Cloud Scheduler תומך באזור זמן, לכן מספיק זמן אחד לכל דוח:

```bash
URL=https://stockscope-xxxx.run.app
SECRET=$(gcloud secrets versions access latest --secret CRON_SECRET)
gcloud scheduler jobs create http premarket-report --location $REGION \
  --schedule "15 8 * * 1-5" --time-zone "America/New_York" \
  --uri "$URL/api/cron/reports?kind=pre_market" --http-method GET \
  --headers "Authorization=Bearer $SECRET"
gcloud scheduler jobs create http postmarket-report --location $REGION \
  --schedule "45 16 * * 1-5" --time-zone "America/New_York" \
  --uri "$URL/api/cron/reports?kind=post_market" --http-method GET \
  --headers "Authorization=Bearer $SECRET"
```

בימי מסחר מקוצרים (סגירה ב-13:00) הדוח של 16:45 עדיין בתוך החלון. בחגים הקוד מדלג.

## 7. בדיקות, גרסאות ולוגים

- אותה רשימת בדיקות כמו במדריך של Vercel (סעיף 6).
- גרסה חדשה: הרץ מיגרציות ואז שוב `gcloud run deploy`. חזרה לגרסה קודמת: **Cloud Run → Revisions → Manage traffic**.
- לוגים: **Cloud Run → stockscope → Logs**, או `gcloud run services logs read stockscope --region $REGION`.

## 8. עצירה והימנעות מחיובים

```bash
gcloud scheduler jobs delete premarket-report --location $REGION
gcloud scheduler jobs delete postmarket-report --location $REGION
gcloud run services delete stockscope --region $REGION
gcloud artifacts repositories delete cloud-run-source-deploy --location $REGION
```

עם `--min-instances 0` אין חיוב כשאין תנועה, אבל Artifact Registry ו-Secret Manager מחייבים סכומים קטנים על אחסון. הדרך הבטוחה ביותר היא למחוק את כל הפרויקט ב-GCP. הגדר גם Budget alert ב-**Billing → Budgets & alerts**.

**הרשמה:** בייצור ההרשמה סגורה כברירת מחדל. הגדר את `ALLOWED_EMAILS` (אימיילים מופרדים בפסיק) כמשתנה סביבה של השירות.
