import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

async function handle(req: Request) {
  const auth = await getAuth();
  const h = toNextJsHandler(auth);
  return req.method === "GET" ? h.GET(req) : h.POST(req);
}

export { handle as GET, handle as POST };
