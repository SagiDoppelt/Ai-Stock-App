"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { ACCESS_ERRORS } from "@/lib/access";
import { Card, buttonClass, inputClass } from "@/components/ui/primitives";

// Better Auth returns English messages; show Hebrew text for the common error codes.
const AUTH_ERRORS_HE: Record<string, string> = {
  ...ACCESS_ERRORS,
  INVALID_EMAIL_OR_PASSWORD: "האימייל או הסיסמה שגויים.",
  INVALID_EMAIL: "כתובת האימייל לא תקינה.",
  INVALID_PASSWORD: "הסיסמה שגויה.",
  USER_ALREADY_EXISTS: "כבר קיים חשבון עם האימייל הזה.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "כבר קיים חשבון עם האימייל הזה.",
  PASSWORD_TOO_SHORT: "הסיסמה קצרה מדי (לפחות 8 תווים).",
  PASSWORD_TOO_LONG: "הסיסמה ארוכה מדי.",
  USER_NOT_FOUND: "לא נמצא משתמש עם האימייל הזה.",
};

function safeNext(next: string | null) {
  // Only allow same-site relative paths to prevent open redirects.
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

export function SignInForm({ needsApproval }: { needsApproval: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email"));
    const password = String(fd.get("password"));
    const res =
      mode === "signin"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name: String(fd.get("name") || email.split("@")[0]) });
    setBusy(false);
    if (res.error) {
      setError((res.error.code && AUTH_ERRORS_HE[res.error.code]) || (res.error.status === 429 ? "יותר מדי ניסיונות. נסו שוב בעוד דקה." : "ההתחברות נכשלה."));
      return;
    }
    router.push(safeNext(params.get("next")));
    router.refresh();
  }

  return (
    <Card>
      <h1 className="text-lg font-semibold">{mode === "signin" ? "התחברות" : "יצירת חשבון"}</h1>
      <p className="mt-1 text-xs text-muted">רשימות המעקב, התיק וההעדפות שלכם פרטיים לחשבון שלכם.</p>
      {needsApproval && mode === "signup" ? <p className="mt-2 text-xs text-warn">אחרי ההרשמה, בעל האתר צריך לאשר את החשבון לפני שאפשר להיכנס.</p> : null}
      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        {mode === "signup" ? (
          <label className="block text-xs text-muted">
            שם
            <input name="name" autoComplete="name" className={`${inputClass} mt-1`} maxLength={60} />
          </label>
        ) : null}
        <label className="block text-xs text-muted">
          אימייל
          <input name="email" type="email" required autoComplete="email" className={`${inputClass} mt-1`} dir="ltr" />
        </label>
        <label className="block text-xs text-muted">
          סיסמה (לפחות 8 תווים)
          <input name="password" type="password" required minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} className={`${inputClass} mt-1`} />
        </label>
        {error ? (
          <p role="alert" className="text-xs text-down">
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={busy} className={`${buttonClass} w-full`}>
          {busy ? "רק רגע…" : mode === "signin" ? "התחברות" : "יצירת חשבון"}
        </button>
      </form>
      <button type="button" onClick={() => setMode(mode === "signin" ? "signup" : "signin")} className="mt-3 text-xs text-accent hover:underline">
        {mode === "signin" ? "אין לכם חשבון? צרו חשבון חדש" : "כבר יש לכם חשבון? התחברו"}
      </button>
    </Card>
  );
}
