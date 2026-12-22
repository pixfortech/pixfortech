import { AuthCard } from "@/components/app/AuthCard";
import { LoginForm } from "./LoginForm";
import { getSessionUser } from "@/server/auth/session";
import { homeFor } from "@/server/auth/permissions";
import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";

export const metadata = pageMetadata({ title: "Sign in", description: "Sign in to the Pixel Forge client portal.", path: "/login", noIndex: true });

function safeNext(next?: string): string | undefined {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return undefined;
  return next;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; verified?: string }> }) {
  const { next, error, verified } = await searchParams;
  const safeDestination = safeNext(next);
  const user = await getSessionUser();
  if (user) redirect(safeDestination ?? homeFor(user));
  const google = Boolean(process.env.GOOGLE_CLIENT_ID);
  return (
    <AuthCard title="Sign in" lead="Your projects, requests and files, in one place." footer={<>Trouble signing in? <Link href="/forgot-password" className="link-line text-bone-50">Reset your password</Link></>}>
      {verified && <p className="mb-4 rounded-md border border-[#7ed0a2]/40 bg-[#7ed0a2]/10 px-3 py-2 text-[0.8125rem] text-[#9fe0bb]">Email verified. You can sign in now.</p>}
      {error && <p className="mb-4 rounded-md border border-forge-500/40 bg-forge-500/10 px-3 py-2 text-[0.8125rem] text-forge-300">{safeDecode(error)}</p>}
      <LoginForm next={safeDestination} google={google} />
    </AuthCard>
  );
}
