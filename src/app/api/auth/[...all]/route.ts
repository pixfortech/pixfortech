import { NextResponse } from "next/server";
import { getAuth } from "@/server/auth/auth";

export const runtime = "nodejs";

function isProdAuthConfigured(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return Boolean(process.env.DATABASE_URL && process.env.BETTER_AUTH_SECRET && process.env.BETTER_AUTH_SECRET.length >= 32);
}

const handler = (req: Request) => {
  if (!isProdAuthConfigured()) {
    const pathname = new URL(req.url).pathname;
    if (req.method === "GET" && pathname.endsWith("/get-session")) {
      return NextResponse.json(null, { status: 200, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json(
      { message: "Authentication database is not connected yet. Configure DATABASE_URL and BETTER_AUTH_SECRET in Cloud Run." },
      { status: 503 },
    );
  }
  return getAuth().handler(req);
};
export { handler as GET, handler as POST };
