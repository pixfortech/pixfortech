import { NextResponse } from "next/server";
import { requireUser, AuthError } from "@/server/auth/session";
import { requireProject } from "@/server/services/access";
import { isStaff } from "@/server/auth/permissions";

export const runtime = "nodejs";

type DayCommit = {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  date: string;
  files: string[];
};

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    const project = await requireProject(user, id);
    const { searchParams } = new URL(req.url);
    const date = (searchParams.get("date") ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: "Invalid date format (expected YYYY-MM-DD)." }, { status: 400 });
    }

    const staff = isStaff(user);
    const repo = project.githubRepo;
    const branch = project.githubDefaultBranch || "main";
    if (!repo) {
      return NextResponse.json({
        date,
        repo: null,
        branch: staff ? branch : "",
        commits: [],
        note: staff
          ? "Connect a GitHub repository in the Live Preview to fetch daily commits."
          : "No build updates recorded on this day.",
      });
    }

    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "pixfortech-timeline",
    };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

    const since = `${date}T00:00:00Z`;
    const until = `${date}T23:59:59Z`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);

    try {
      const res = await fetch(
        `https://api.github.com/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&since=${encodeURIComponent(since)}&until=${encodeURIComponent(until)}&per_page=10`,
        { headers, signal: ctrl.signal, cache: "no-store" },
      );
      if (!res.ok) {
        return NextResponse.json({
          date,
          repo: staff ? repo : null,
          branch: staff ? branch : "",
          commits: [],
          note: staff
            ? (res.status === 404 ? "Repository is private or branch not found." : `GitHub API returned HTTP ${res.status}.`)
            : "No build updates recorded on this day.",
        });
      }
      const raw = (await res.json()) as Array<{
        sha: string;
        commit?: { message?: string; author?: { name?: string; date?: string } };
      }>;

      const commits: DayCommit[] = [];
      for (const c of raw.slice(0, 6)) {
        let files: string[] = [];
        // Staff see changed file paths from the commit detail; clients see plain update summaries only.
        if (staff) {
          try {
            const detailRes = await fetch(`https://api.github.com/repos/${repo}/commits/${c.sha}`, {
              headers,
              signal: ctrl.signal,
              cache: "no-store",
            });
            if (detailRes.ok) {
              const detail = (await detailRes.json()) as { files?: Array<{ filename: string }> };
              files = (detail.files ?? []).slice(0, 8).map((f) => f.filename);
            }
          } catch {
            // non-fatal
          }
        }
        commits.push({
          sha: staff ? c.sha : `upd-${commits.length + 1}`,
          shortSha: staff ? c.sha.slice(0, 7) : "",
          message: (c.commit?.message ?? "Update").split("\n")[0].slice(0, 140),
          author: staff ? (c.commit?.author?.name ?? "Team") : "Pixel Forge team",
          date: c.commit?.author?.date ?? since,
          files,
        });
      }

      return NextResponse.json(
        { date, repo: staff ? repo : null, branch: staff ? branch : "", commits, note: null },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Could not load repository timeline data." }, { status: 500 });
  }
}
