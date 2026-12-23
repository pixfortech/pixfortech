import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { decryptChangelogPayload, encryptChangelogPayload, generateShareToken } from "../services/changelogs";

describe("encrypted project changelogs", () => {
  it("encrypts with AES-256-GCM and decrypts losslessly without exposing plaintext in ciphertext", () => {
    const payload = {
      summary: "Ameyyaa Women Kurti & Handbags catalog live in staging",
      added: ["Kurti size guide & fabric filters", "Handbags editorial lookbook"],
      improved: ["Mobile cart drawer speed"],
      fixed: ["Checkout pincode validation"],
      testingNotes: "Open Apparel -> Women -> Kurti & Handbags on mobile.",
    };
    const cipher = encryptChangelogPayload(payload);
    expect(cipher.startsWith("v1:")).toBe(true);
    expect(cipher).not.toContain("Ameyyaa");
    expect(cipher).not.toContain("Kurti");
    expect(decryptChangelogPayload(cipher)).toEqual(payload);
  });

  it("generates distinct high-entropy share tokens", () => {
    const a = generateShareToken();
    const b = generateShareToken();
    expect(a.length).toBeGreaterThanOrEqual(28);
    expect(a).not.toBe(b);
  });
});
