/**
 * Who may use the app. Checked on the server for sign-up, sign-in and every session.
 *  - ALLOWED_EMAILS (comma-separated): only these addresses can sign up or stay signed in.
 *  - ALLOW_SIGNUP=false: no new accounts; existing ones keep working.
 * In production, sign-up is closed unless ALLOWED_EMAILS is set or ALLOW_SIGNUP=true,
 * because every user can spend the owner's AI and market data quota.
 */
const flag = (v: string | undefined) => v?.trim().toLowerCase();
const normalize = (email: string) => email.trim().toLowerCase();

function allowedEmails(): Set<string> | null {
  const list = (process.env.ALLOWED_EMAILS ?? "").split(",").map(normalize).filter(Boolean);
  return list.length ? new Set(list) : null;
}

export function mayUseApp(email: string): boolean {
  return allowedEmails()?.has(normalize(email)) ?? true;
}

export function maySignUp(email: string): boolean {
  const setting = flag(process.env.ALLOW_SIGNUP);
  if (setting === "false" || setting === "0") return false;
  const list = allowedEmails();
  if (list) return list.has(normalize(email));
  return process.env.NODE_ENV !== "production" || setting === "true" || setting === "1";
}

export const ACCESS_ERRORS = {
  SIGNUP_CLOSED: "ההרשמה לאתר סגורה. אם אתם צריכים גישה, פנו לבעל האתר.",
  EMAIL_NOT_ALLOWED: "האתר פרטי, וכתובת האימייל הזו לא מורשית להתחבר.",
} as const;
