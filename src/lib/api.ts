import "server-only";
import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { ForbiddenError, UnauthorizedError } from "@/lib/auth";
import { NotFoundError, PortfolioError } from "@/lib/db/repo";
import { ProviderError } from "@/lib/providers/types";

/** Maps known errors to HTTP responses with safe, user-facing messages. */
export function apiError(e: unknown): NextResponse {
  // Let Next.js control-flow errors (prerender bail-outs, redirects) propagate.
  unstable_rethrow(e);
  if (e instanceof UnauthorizedError) return NextResponse.json({ error: e.message }, { status: 401 });
  if (e instanceof ForbiddenError) return NextResponse.json({ error: e.message }, { status: 403 });
  if (e instanceof ZodError) return NextResponse.json({ error: "בקשה לא תקינה", issues: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });
  if (e instanceof NotFoundError) return NextResponse.json({ error: e.message }, { status: 404 });
  if (e instanceof PortfolioError) return NextResponse.json({ error: e.message }, { status: 422 });
  if (e instanceof ProviderError) {
    const status = e.kind === "rate_limited" || e.kind === "quota_exhausted" ? 429 : e.kind === "not_found" ? 404 : e.kind === "not_configured" ? 503 : 502;
    return NextResponse.json({ error: e.message, kind: e.kind }, { status });
  }
  console.error("[api] unexpected error", e);
  return NextResponse.json({ error: "שגיאה פנימית" }, { status: 500 });
}
