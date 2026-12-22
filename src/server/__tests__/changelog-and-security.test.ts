import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  generateClientChangelog,
  matchesAllowedOrigin,
  matchesBranchRule,
  matchesSharedRepoPaths,
  sanitizeClientText,
  sanitizePagePath,
  verifyWebhookSignature,
} from "../services/changelog-generator";
import { allowedRequestTransitions, type Actor } from "../auth/permissions";
import { REQUEST_STATUSES } from "../db/schema";

describe("changelog sanitizer and generator", () => {
  it("generates plain-language grouped entries from structured metadata and resolved requests", () => {
    const out = generateClientChangelog({
      structured: {
        summary: "Added Catering to the menu",
        added: ["You can now open Catering from the main menu."],
        fixed: ["The mobile menu now closes after you select a page."],
        testingInstructions: "On your phone, open the menu, tap Catering, and confirm the page opens with the menu closed.",
      },
      resolvedRequests: [
        { id: "r1", ref: "PF-REQ-0139", title: "Move the mobile navigation CTA above the menu items", type: "design" },
      ],
    });
    expect(out.needsEnrichment).toBe(false);
    expect(out.summary).toBe("Added Catering to the menu");
    expect(out.entries.added).toEqual(["You can now open Catering from the main menu."]);
    expect(out.entries.fixed).toEqual(["The mobile menu now closes after you select a page."]);
    expect(out.entries.improved).toEqual(["Move the mobile navigation CTA above the menu items"]);
    expect(out.testingInstructions).toContain("tap Catering");
  });

  it("filters secrets, raw commits, internal tickets, URLs, emails, and other client names", () => {
    const forbidden = ["Meridian Logistics"];
    expect(sanitizeClientText("chore: bump deps", forbidden)).toBeNull();
    expect(sanitizeClientText("INTERNAL: fix header", forbidden)).toBeNull();
    expect(sanitizeClientText("Fixed ENG-402 auth leak", forbidden)).toBeNull();
    expect(sanitizeClientText("Using key sk_live_1234567890abcdef", forbidden)).toBeNull();
    expect(sanitizeClientText("See https://github.com/pixfortech/private/pull/4", forbidden)).toBeNull();
    expect(sanitizeClientText("Copied config from Meridian Logistics portal", forbidden)).toBeNull();
    expect(sanitizeClientText("Contact dev@pixelforge.test for help", forbidden)).toBeNull();
    expect(sanitizeClientText("Added Catering to the main menu.", forbidden)).toBe("Added Catering to the main menu.");
  });

  it("publishes a truthful minimal entry and flags enrichment when safe details are absent", () => {
    const out = generateClientChangelog({
      structured: {
        summary: "chore: internal deploy 9f8e7d6c5b4a32109f8e7d6c5b4a3210",
        added: ["INTERNAL: secret token=ghp_12345678901234567890"],
      },
    });
    expect(out.needsEnrichment).toBe(true);
    expect(out.summary).toBe("A new preview is ready for testing");
    expect(out.entries.added).toEqual([]);
  });

  it("deduplicates overlapping PR summaries and structured notes", () => {
    const out = generateClientChangelog({
      structured: { added: ["Added Catering to the menu."] },
      publicPrSummaries: ["Added Catering to the menu"],
    });
    expect(out.entries.added).toHaveLength(1);
  });
});

describe("staging mapping and signature verification", () => {
  it("matches exact and glob branch rules", () => {
    expect(matchesBranchRule("staging", "staging")).toBe(true);
    expect(matchesBranchRule("refs/heads/staging", "staging")).toBe(true);
    expect(matchesBranchRule("release/2026-q1", "release/*")).toBe(true);
    expect(matchesBranchRule("main", "staging")).toBe(false);
    expect(matchesBranchRule("feature/x", "release/*")).toBe(false);
  });

  it("enforces exact allowed staging origin and rejects credentials or other schemes", () => {
    expect(matchesAllowedOrigin("https://staging.northbank.test/builds/b1", "https://staging.northbank.test")).toBe(true);
    expect(matchesAllowedOrigin("http://127.0.0.1:4101/builds/a", "http://127.0.0.1:4101")).toBe(true);
    expect(matchesAllowedOrigin("https://evil.example/builds/b1", "https://staging.northbank.test")).toBe(false);
    expect(matchesAllowedOrigin("https://user:pass@staging.northbank.test/b1", "https://staging.northbank.test")).toBe(false);
    expect(matchesAllowedOrigin("javascript:alert(1)", "https://staging.northbank.test")).toBe(false);
  });

  it("routes shared-repository changes only when project subdir or sharedDeps are affected", () => {
    expect(matchesSharedRepoPaths(["apps/northbank/header.tsx"], "apps/northbank", ["packages/ui"])).toBe(true);
    expect(matchesSharedRepoPaths(["packages/ui/menu.tsx"], "apps/northbank", ["packages/ui"])).toBe(true);
    expect(matchesSharedRepoPaths(["apps/meridian/index.tsx"], "apps/northbank", ["packages/ui"])).toBe(false);
    expect(matchesSharedRepoPaths([], "apps/northbank", ["packages/ui"])).toBe(false);
    expect(matchesSharedRepoPaths(undefined, null, [])).toBe(true);
  });

  it("verifies HMAC-SHA256 webhook signatures in constant time", () => {
    const body = JSON.stringify({ deploymentId: "dpl_1" });
    const secret = "test-webhook-secret-123";
    const hex = createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyWebhookSignature(body, `sha256=${hex}`, secret)).toBe(true);
    expect(verifyWebhookSignature(body, hex, secret)).toBe(true);
    expect(verifyWebhookSignature(body, `sha256=${hex}`, "wrong-secret")).toBe(false);
    expect(verifyWebhookSignature(body + " ", `sha256=${hex}`, secret)).toBe(false);
    expect(verifyWebhookSignature(body, null, secret)).toBe(false);
  });

  it("sanitizes reported page paths without keeping origins or credentials", () => {
    expect(sanitizePagePath("/catering?ref=menu")).toBe("/catering?ref=menu");
    expect(sanitizePagePath("https://user:pw@staging.example.com/menu/catering?tab=1")).toBe("/menu/catering?tab=1");
    expect(sanitizePagePath("   ")).toBeNull();
  });
});

describe("defect regressions", () => {
  it("DEF-003: every allowedRequestTransitions target exists in REQUEST_STATUSES and on_hold/blocked have exits", () => {
    const staff: Actor = { id: "u1", role: "project_manager", organisationId: "studio" };
    const statusSet = new Set<string>(REQUEST_STATUSES);
    for (const s of REQUEST_STATUSES) {
      for (const next of allowedRequestTransitions(staff, s)) {
        expect(statusSet.has(next)).toBe(true);
      }
    }
    expect(allowedRequestTransitions(staff, "on_hold")).toContain("in_progress");
    expect(allowedRequestTransitions(staff, "blocked")).toContain("in_progress");
  });
});
