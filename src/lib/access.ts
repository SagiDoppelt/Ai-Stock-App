/**
 * Who may use the app (environment settings only; the per-user status is in the database).
 *
 * A new account is "pending" until an admin approves it. In production, visitors who are not
 * approved reach only the welcome page, sign-in and the waiting page.
 *  - REQUIRE_APPROVAL: on in production, off in development. "false" / "true" override that.
 *  - ALLOWED_EMAILS: these addresses are approved automatically when they sign up.
 *  - OWNER_EMAILS / ADMIN_USER_IDS: who the admins are, see isAdmin().
 *  - ALLOW_SIGNUP=false: no new accounts at all.
 */
export type AccessStatus = "pending" | "approved" | "rejected";

const normalize = (v: string) => v.trim().toLowerCase();
const isOff = (v: string | undefined) => ["false", "0"].includes(normalize(v ?? ""));
const isOn = (v: string | undefined) => ["true", "1"].includes(normalize(v ?? ""));
// These values are pasted by hand into a hosting dashboard, so quotes, other separators and invisible
// direction marks (\p{Cf}, common when copying from Hebrew text) are ignored rather than breaking the match.
const ids = (v: string | undefined) => (v ?? "").replace(/[\p{Cf}"']/gu, "").split(/[\s,;]+/).filter(Boolean);
const emails = (v: string | undefined) => ((v ?? "").match(/[^\s,;:=<>()"'“”„״׳\p{Cf}]+@[^\s,;:=<>()"'“”„״׳\p{Cf}]+/gu) ?? []).map((e) => normalize(e).replace(/\.+$/, ""));

export function approvalRequired(): boolean {
  const v = process.env.REQUIRE_APPROVAL;
  return process.env.NODE_ENV === "production" ? !isOff(v) : isOn(v);
}

export const signupOpen = () => !isOff(process.env.ALLOW_SIGNUP);

const isOwnerEmail = (email: string) => emails(process.env.OWNER_EMAILS).includes(normalize(email));

/**
 * Email addresses are not verified, so an owner's address is never approved automatically:
 * otherwise a stranger could register with it first and become an admin.
 */
export function approvedOnSignup(email: string): boolean {
  return emails(process.env.ALLOWED_EMAILS).includes(normalize(email)) && !isOwnerEmail(email);
}

/** Admins: listed account ids, or an account that is already approved and has an owner's address. */
export function isAdmin(user: { id: string; email: string }, status: AccessStatus): boolean {
  if (ids(process.env.ADMIN_USER_IDS).includes(user.id)) return true;
  return status === "approved" && isOwnerEmail(user.email);
}

export const ACCESS_ERRORS = {
  SIGNUP_CLOSED: "ההרשמה לאתר סגורה. אם אתם צריכים גישה, פנו לבעל האתר.",
} as const;
