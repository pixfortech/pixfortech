import { describe, expect, it } from "vitest";
import { policies, vaccinationPolicy, workplacePolicy } from "@content/policies";
import sitemap from "@/app/sitemap";

const text = (p: (typeof policies)[number]) => [p.heading, p.intro, ...p.summary.map((s) => s.value), ...p.sections.flatMap((s) => [s.title, ...s.blocks.flatMap((b) => ("p" in b ? [b.p] : "note" in b ? [b.note] : [b.lead ?? "", ...b.list]))])].join("\n");

describe("public policies", () => {
  it.each(policies)("$path: unique anchors and a fixed, consistent publication date", (p) => {
    const ids = p.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
    expect(p.updated.iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(p.updated.iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })).toBe(p.updated.label);
  });

  it("states the LinkedIn selections exactly", () => {
    expect(Object.fromEntries(workplacePolicy.summary.map((s) => [s.label, s.value]))).toEqual({
      "Workplace model": "Remote", "Primary location": "Kolkata, India", "Location-based pay": "Employee location does not impact pay", "Collaboration model": "Remote-first",
    });
    expect(vaccinationPolicy.summary.find((s) => s.label === "General vaccination requirement")?.value).toBe("None");
  });

  it.each(policies)("$path: promises nothing that has not been approved", (p) => {
    expect(text(p)).not.toMatch(/stipend|allowance|reimburse|insurance|per diem|\bbonus|office hours|\d+\s*(hours|days) (per|a) (week|month|year)|employees? count|our office/i);
  });

  it.each(policies)("$path: British spelling", (p) => {
    expect(text(p)).not.toMatch(/\b(organiz\w*|prioritiz\w*|behavior\w*|color\w*|center\w*|analyz\w*|favor\w*|license\b)/i);
  });

  it("both policies are in the sitemap, dated by their own wording", async () => {
    const entries = await sitemap();
    for (const p of policies) {
      const e = entries.find((x) => new URL(x.url).pathname === p.path);
      expect(e).toBeDefined();
      expect((e!.lastModified as Date).toISOString().slice(0, 10)).toBe(p.updated.iso);
    }
  });
});
