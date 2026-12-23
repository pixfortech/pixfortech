import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { normalizeGithubRepo } from "../services/github-viewer";

describe("github viewer repository normalization", () => {
  it("normalizes owner/repo and full github.com URLs", () => {
    expect(normalizeGithubRepo("pixfortech/ganguram-shopify-theme")).toBe("pixfortech/ganguram-shopify-theme");
    expect(normalizeGithubRepo("https://github.com/pixfortech/pixfortech.git")).toBe("pixfortech/pixfortech");
    expect(normalizeGithubRepo("https://github.com/ameyyaa/storefront/")).toBe("ameyyaa/storefront");
  });

  it("rejects malformed repository strings", () => {
    expect(() => normalizeGithubRepo("not-a-repo")).toThrow();
    expect(() => normalizeGithubRepo("https://evil.example/foo/bar")).toThrow();
  });
});
