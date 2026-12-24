/**
 * Central access check, before any page or API route runs. In production only approved
 * accounts pass; everyone else reaches the welcome page, sign-in and the waiting page.
 * API routes and page components check again (src/lib/auth.ts), so this is not the only guard.
 */
import { NextResponse, type NextRequest } from "next/server";
import { approvalRequired } from "@/lib/access";
import { accessFor } from "@/lib/auth";

// Exact paths and folders only. A rule such as "ends with .png" would also open /stocks/X.png.
const PUBLIC_PATHS = new Set(["/sign-in", "/access", "/api/health", "/manifest.webmanifest", "/icon.png", "/apple-icon.png", "/favicon.ico"]);
// Sign-in itself, scheduled jobs (they check CRON_SECRET) and home-screen icons.
const PUBLIC_FOLDERS = ["/api/auth/", "/api/cron/", "/icons/"];

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (!approvalRequired() || PUBLIC_PATHS.has(pathname) || PUBLIC_FOLDERS.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const api = pathname.startsWith("/api/");
  let access;
  try {
    access = await accessFor(req.headers);
  } catch (e) {
    console.error("[proxy] access check failed", e);
    const message = "האתר לא זמין כרגע. נסו שוב בעוד כמה דקות.";
    return api ? NextResponse.json({ error: message }, { status: 503 }) : new NextResponse(message, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (access?.allowed) return NextResponse.next();
  if (api) {
    return access
      ? NextResponse.json({ error: access.status === "rejected" ? "אין לחשבון הזה גישה לאתר." : "החשבון ממתין לאישור של בעל האתר." }, { status: 403 })
      : NextResponse.json({ error: "נדרשת התחברות." }, { status: 401 });
  }
  if (access) return NextResponse.redirect(new URL("/access", req.url));
  // Signed-out visitors see the welcome page at "/".
  if (pathname === "/") return NextResponse.next();
  const signIn = new URL("/sign-in", req.url);
  signIn.searchParams.set("next", pathname + search);
  return NextResponse.redirect(signIn);
}

export const config = { matcher: ["/((?!_next/static/|_next/image).*)"] };
