"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import { moveTaskAction } from "@/server/actions/tasks";
import { Avatar, Badge, Progress, dueTone, fmtDate, humanise, priorityTone, statusTone } from "@/components/app/primitives";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/useHydrated";

export type BoardTask = {
  id: string;
  key: string;
  title: string;
  status: string;
  priority: string;
  dueDate: Date | null;
  assigneeName: string | null;
  assigneeImage: string | null;
  projectCode: string;
  projectTitle: string;
  clientVisible: boolean;
  labels: string | null;
};

const COLS = [
  ["todo", "To do"],
  ["in_progress", "In progress"],
  ["in_review", "In review"],
  ["blocked", "Blocked"],
  ["done", "Done"],
] as const;

const PRIORITIES = ["all", "urgent", "high", "medium", "low"] as const;

/**
 * Interactive Kanban + List task board with live search, priority & client-visibility
 * filters, completion progress bar, native drag-and-drop, and one-click status moves.
 */
export function TaskBoard({ tasks, showProject }: { tasks: BoardTask[]; showProject?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const hydrated = useHydrated();
  const [optimistic, apply] = useOptimistic(tasks, (state, patch: { id: string; status: string }) =>
    state.map((t) => (t.id === patch.id ? { ...t, status: patch.status } : t)),
  );
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("all");
  const [clientOnly, setClientOnly] = useState(false);
  const [layout, setLayout] = useState<"board" | "list">("board");

  const move = (id: string, status: string) => {
    const t = optimistic.find((x) => x.id === id);
    if (!t || t.status === status) return;
    start(async () => {
      apply({ id, status });
      const res = await moveTaskAction({ id, status: status as "todo" });
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return optimistic.filter((t) => {
      if (priority !== "all" && t.priority !== priority) return false;
      if (clientOnly && !t.clientVisible) return false;
      if (q && !`${t.title} ${t.key} ${t.assigneeName ?? ""} ${t.projectCode}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [optimistic, query, priority, clientOnly]);

  const total = optimistic.length;
  const doneCount = optimistic.filter((t) => t.status === "done").length;
  const blockedCount = optimistic.filter((t) => t.status === "blocked").length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  const backlog = filtered.filter((t) => t.status === "backlog");

  return (
    <div aria-busy={pending} className="space-y-4">
      {/* Interactive Summary & Filter Bar */}
      <div className="rounded-lg border border-line bg-ink-850/70 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[0.75rem]">
            <span className="font-medium text-bone-100">
              {doneCount}/{total} tasks done ({pct}%)
            </span>
            {blockedCount > 0 && <Badge tone="bad" dot>{blockedCount} blocked</Badge>}
          </div>
          <div className="w-full sm:w-56">
            <Progress value={pct} tone={pct === 100 ? "good" : "hot"} label={`${pct}% tasks completed`} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter tasks by title, key, or assignee…"
            aria-label="Filter tasks"
            className="min-w-[12rem] flex-1 rounded-md border border-line bg-ink-900 px-3 py-1.5 text-[0.8125rem] text-bone-50 placeholder:text-bone-500 focus:border-forge-500 focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-1">
            {PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriority(p)}
                className={cn(
                  "rounded-pill border px-2.5 py-1 text-[0.75rem] capitalize transition-colors cursor-pointer",
                  priority === p ? "border-forge-500 bg-forge-500/15 text-bone-50" : "border-line text-bone-400 hover:text-bone-50",
                )}
              >
                {p}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 rounded-pill border border-line bg-ink-900 px-2.5 py-1 text-[0.75rem] text-bone-300 cursor-pointer">
            <input type="checkbox" checked={clientOnly} onChange={(e) => setClientOnly(e.target.checked)} className="accent-forge-500" />
            Client visible
          </label>
          <div className="flex rounded-md border border-line p-0.5 text-[0.75rem]">
            {(["board", "list"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setLayout(v)}
                className={cn("rounded-sm px-2.5 py-1 capitalize cursor-pointer", layout === v ? "bg-bone-50/10 text-bone-50" : "text-bone-400 hover:text-bone-50")}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && <p role="alert" className="text-[0.8125rem] text-forge-300">{error}</p>}

      {layout === "board" ? (
        <div className="grid gap-3 md:grid-cols-5">
          {COLS.map(([status, label]) => {
            const items = filtered.filter((t) => t.status === status || (status === "todo" && t.status === "backlog"));
            return (
              <section
                key={status}
                aria-label={label}
                data-over={over === status}
                className="pf-kanban-col flex min-h-[10rem] flex-col rounded-lg border border-line bg-ink-850/50"
                onDragOver={(e) => { e.preventDefault(); setOver(status); }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/task") || dragging;
                  if (id) move(id, status);
                  setOver(null);
                  setDragging(null);
                }}
              >
                <header className="flex items-center justify-between px-3 py-2.5">
                  <h3 className="text-[0.75rem] font-medium uppercase tracking-[0.08em] text-bone-400">{label}</h3>
                  <span className="num text-[0.75rem] text-bone-600">{items.length}</span>
                </header>
                <ul className="flex flex-1 flex-col gap-2 px-2 pb-2">
                  {items.map((t) => (
                    <li
                      key={t.id}
                      draggable={hydrated && !pending}
                      onDragStart={(e) => { e.dataTransfer.setData("text/task", t.id); setDragging(t.id); }}
                      onDragEnd={() => setDragging(null)}
                      className={cn("pf-drag rounded-md border border-line bg-ink-900 p-3 text-[0.8125rem] shadow-1 transition-colors hover:border-line-strong", dragging === t.id && "opacity-50")}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link href={`/admin/tasks/${t.id}`} className="font-medium text-bone-50 hover:text-forge-300">
                          {t.title}
                        </Link>
                        <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="num text-[0.6875rem] text-bone-400">
                          {t.key}{showProject ? ` · ${t.projectCode}` : ""}
                        </span>
                        {t.clientVisible && <Badge tone="cool">Client</Badge>}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-[0.75rem] text-bone-400">
                          {t.assigneeName ? <><Avatar name={t.assigneeName} image={t.assigneeImage} size={16} />{t.assigneeName.split(" ")[0]}</> : "Unassigned"}
                        </span>
                        {t.dueDate && <Badge tone={dueTone(t.dueDate, t.status === "done")}>{fmtDate(t.dueDate)}</Badge>}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <label className="sr-only" htmlFor={`mv-${t.id}`}>Move {t.title}</label>
                        <select
                          id={`mv-${t.id}`}
                          disabled={!hydrated || pending}
                          value={t.status === "backlog" ? "todo" : t.status}
                          onChange={(e) => move(t.id, e.target.value)}
                          className="w-full rounded-sm border border-line bg-ink-850 px-1.5 py-0.5 text-[0.6875rem] text-bone-300"
                        >
                          {COLS.map(([s, l]) => <option key={s} value={s}>{l}</option>)}
                        </select>
                        {t.status !== "done" && (
                          <button
                            type="button"
                            disabled={!hydrated || pending}
                            onClick={() => move(t.id, "done")}
                            title="Mark done"
                            className="shrink-0 rounded-sm border border-line px-1.5 py-0.5 text-[0.6875rem] text-[#9fe0bb] hover:border-[#7ed0a2] cursor-pointer"
                          >
                            ✓
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                  {items.length === 0 && (
                    <li className="rounded-md border border-dashed border-line-faint px-3 py-4 text-center text-[0.75rem] text-bone-600">
                      {status === "done" ? "Nothing finished yet." : "Nothing here."}
                    </li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <ul className="divide-y divide-line-faint rounded-lg border border-line bg-ink-850/60">
          {filtered.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[0.8125rem]">
              <div className="min-w-0 flex-1">
                <Link href={`/admin/tasks/${t.id}`} className="font-medium text-bone-50 hover:text-forge-300">{t.title}</Link>
                <p className="num text-[0.6875rem] text-bone-400">{t.key}{showProject ? ` · ${t.projectCode}` : ""}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {t.clientVisible && <Badge tone="cool">Client</Badge>}
                <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
                <Badge tone={statusTone(t.status)}>{humanise(t.status)}</Badge>
                {t.dueDate && <Badge tone={dueTone(t.dueDate, t.status === "done")}>{fmtDate(t.dueDate)}</Badge>}
                <select
                  aria-label={`Change status for ${t.title}`}
                  disabled={!hydrated || pending}
                  value={t.status === "backlog" ? "todo" : t.status}
                  onChange={(e) => move(t.id, e.target.value)}
                  className="rounded-sm border border-line bg-ink-900 px-2 py-1 text-[0.75rem] text-bone-200"
                >
                  {COLS.map(([s, l]) => <option key={s} value={s}>{l}</option>)}
                </select>
              </div>
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-4 py-8 text-center text-[0.8125rem] text-bone-400">No tasks match your current filters.</li>
          )}
        </ul>
      )}
      {backlog.length > 0 && (
        <p className="text-[0.75rem] text-bone-600">
          {backlog.length} backlog item{backlog.length > 1 ? "s" : ""} shown in To do. {humanise("drag_to_move")}.
        </p>
      )}
    </div>
  );
}
