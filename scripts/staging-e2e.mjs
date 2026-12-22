// End-to-end verification of private interactive staging previews, automatic
// client changelogs, phone & desktop layouts, tenant isolation, and defect fixes.
import { chromium } from "playwright";
import { createHmac } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const base = process.argv[2] ?? "http://localhost:3020";
const outDir = process.env.QA_OUT_DIR ?? path.join(os.tmpdir(), "pixelforge-qa", "staging-e2e");
mkdirSync(outDir, { recursive: true });

const PASSWORD = "forge-demo-2026!";
const WEBHOOK_SECRET = process.env.STAGING_WEBHOOK_SECRET ?? "test-e2e-webhook-secret-32-bytes";
const UPSTREAM_SECRET = process.env.STAGING_PREVIEW_UPSTREAM_SECRET ?? "test-e2e-upstream-preview-secret";
const STAGING_PORT = Number(process.env.STAGING_ORIGIN_PORT ?? 4101);
const STAGING_ORIGIN = `http://127.0.0.1:${STAGING_PORT}`;

const executablePath = [
  process.env.PLAYWRIGHT_EXECUTABLE_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((p) => p && existsSync(p));

// ---------------------------------------------------------------------------
// Isolated local staging origin serving immutable Build A and Build B
// Requires server-to-server `x-pixelforge-preview-secret` (rejects direct hits)
// ---------------------------------------------------------------------------
function renderBuildHtml(buildId, pageName, formSubmitted = false) {
  const isBuildB = buildId === "dpl-b";
  const closeOnNav = isBuildB ? "menu.dataset.open = 'false'; menu.style.display = 'none';" : "";
  const title = pageName === "catering" ? "Catering — Northbank Ceramics" : "Home — Northbank Ceramics";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #faf8f5; color: #1a1816; }
    header { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; background: #1a1816; color: #faf8f5; }
    nav { background: #2c2824; padding: 12px 18px; }
    nav a { color: #ffe9d6; margin-right: 16px; text-decoration: none; font-weight: 600; }
    main { padding: 20px 18px; max-width: 640px; }
    button, input { font: inherit; padding: 8px 12px; border-radius: 6px; border: 1px solid #ccc; }
    button { background: #ff5a2c; color: #101013; border: 0; font-weight: 600; cursor: pointer; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 99px; background: #ffe9d6; font-size: 12px; }
  </style>
</head>
<body data-build="${buildId}">
  <header>
    <strong>Northbank Staging</strong>
    <span class="badge">${isBuildB ? "Build B (v1.5)" : "Build A (v1.4)"}</span>
    <button id="menu-toggle" type="button" onclick="const m=document.getElementById('mobile-menu');const open=m.dataset.open==='true';m.dataset.open=open?'false':'true';m.style.display=open?'none':'block';">Menu</button>
  </header>
  <nav id="mobile-menu" data-open="${!isBuildB && pageName === "catering" ? "true" : "false"}" style="display:${!isBuildB && pageName === "catering" ? "block" : "none"}">
    <a id="nav-home" href="/builds/${buildId}/" onclick="const menu=document.getElementById('mobile-menu');${closeOnNav}">Home</a>
    <a id="nav-catering" href="/builds/${buildId}/catering" onclick="const menu=document.getElementById('mobile-menu');${closeOnNav}">Catering</a>
  </nav>
  <main>
    ${pageName === "catering" ? `
      <h1>Catering</h1>
      <p id="build-note">${isBuildB ? "Mobile menu closes automatically after selecting a page." : "Explore our bespoke ceramic tableware for catering events."}</p>
      ${formSubmitted
        ? `<p id="form-result" role="status">Safe test enquiry received for Catering.</p>`
        : `<form method="POST" action="/builds/${buildId}/catering">
             <label for="guests">Estimated guests</label><br />
             <input id="guests" name="guests" type="number" value="40" required />
             <button id="submit-catering" type="submit">Request sample quote</button>
           </form>`}
    ` : `
      <h1>Northbank Ceramics</h1>
      <p>Handcrafted tableware. Open the menu to visit our new Catering section.</p>
    `}
  </main>
</body>
</html>`;
}

const stagingServer = http.createServer((req, res) => {
  // Enforce private staging host authentication
  if (req.headers["x-pixelforge-preview-secret"] !== UPSTREAM_SECRET) {
    res.writeHead(401, { "content-type": "text/plain" });
    res.end("Unauthorized: direct access to private staging origin is blocked.");
    return;
  }
  // Confirm portal cookies were stripped by the gateway!
  if (req.headers.cookie) {
    res.writeHead(400, { "content-type": "text/plain" });
    res.end("Security violation: portal cookie leaked to staging origin.");
    return;
  }

  const url = new URL(req.url ?? "/", STAGING_ORIGIN);
  const m = url.pathname.match(/^\/builds\/(dpl-[ab])\/?(catering)?$/);
  if (!m) {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
    return;
  }
  const [, buildId, page] = m;
  if (req.method === "POST" && page === "catering") {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(renderBuildHtml(buildId, "catering", true));
    });
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(renderBuildHtml(buildId, page === "catering" ? "catering" : "home", false));
});

await new Promise((resolve) => stagingServer.listen(STAGING_PORT, "127.0.0.1", resolve));
console.log(`Isolated staging origin listening on ${STAGING_ORIGIN}`);

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function postWebhook(payload, secret = WEBHOOK_SECRET) {
  const body = JSON.stringify(payload);
  const sig = createHmac("sha256", secret).update(body).digest("hex");
  const r = await fetch(`${base}/api/integrations/deployments`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-pixelforge-signature": `sha256=${sig}` },
    body,
  });
  return { status: r.status, json: await r.json() };
}

const report = { checks: [] };
const pass = (name, detail) => { report.checks.push({ name, status: "Passed", detail }); console.log(`✓ ${name}: ${detail}`); };

const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ["--no-sandbox"] });
try {
  // 1. Direct unauthenticated hit to isolated staging origin MUST be 401
  const direct = await fetch(`${STAGING_ORIGIN}/builds/dpl-a/`);
  assert(direct.status === 401, `Expected direct staging hit 401, got ${direct.status}`);
  pass("private_staging_origin_gate", "Direct unauthenticated request rejected with 401");

  // 2. Verify DEF-001 (malformed login error param) & DEF-007 (robots.txt)
  const badErrRes = await fetch(`${base}/login?error=%E0%A4%A`);
  assert(badErrRes.status === 200, `Expected /login?error=%E0%A4%A -> 200, got ${badErrRes.status}`);
  const robotsTxt = await (await fetch(`${base}/robots.txt`)).text();
  assert(robotsTxt.includes("/portal/") && robotsTxt.includes("/admin/"), "robots.txt must disallow /portal/ and /admin/");
  pass("defect_fixes_login_and_robots", "DEF-001 (200 on malformed error) & DEF-007 (robots.txt disallows private areas)");

  // Helper to sign in
  async function login(email, vw = 1440, mobile = false) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: mobile ? 844 : 900 }, hasTouch: mobile });
    const page = await ctx.newPage();
    await page.goto(`${base}/login`, { waitUntil: "load", timeout: 30000 });
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((u) => /\/(portal|admin)/.test(u.pathname), { timeout: 20000 });
    await page.waitForLoadState("load");
    return { ctx, page };
  }

  // 3. Admin configures Northbank project once (and verifies DEF-002 assignee dropdown)
  const pm = await login("pm@pixelforge.test", 1440, false);
  await pm.page.goto(`${base}/admin/projects`, { waitUntil: "load" });
  const northbankHref = await pm.page.locator("a", { hasText: "Northbank storefront rebuild" }).first().getAttribute("href");
  assert(northbankHref, "Northbank project not found in admin");
  const northbankId = northbankHref.split("/")[3];

  // Check DEF-002: staff assignees populated on request detail
  await pm.page.goto(`${base}/admin/projects/${northbankId}/requests`, { waitUntil: "load" });
  const reqHref = await pm.page.locator("a[href^='/admin/requests/']:not([href*='/new'])").first().getAttribute("href");
  assert(reqHref, "No request detail link found");
  await pm.page.goto(`${base}${reqHref}`, { waitUntil: "load" });
  const assigneeOpts = await pm.page.locator("#assigneeId option").allTextContents();
  assert(assigneeOpts.length >= 4, `Expected staff assignees in dropdown, got: ${JSON.stringify(assigneeOpts)}`);
  pass("defect_fix_request_assignees", `DEF-002 verified (${assigneeOpts.length - 1} staff assignees listed)`);

  // Configure staging on Northbank project settings
  await pm.page.goto(`${base}/admin/projects/${northbankId}/settings`, { waitUntil: "load" });
  await pm.page.getByLabel(/Enable client staging preview/).check();
  await pm.page.getByLabel("Hosting / CI provider").selectOption("custom");
  await pm.page.getByLabel("Hosting project / site ID").fill("prj_northbank_e2e");
  await pm.page.getByLabel("Review environment").fill("staging");
  await pm.page.getByLabel("Allowed branch rule").fill("staging");
  await pm.page.getByLabel("Approved staging origin").fill(STAGING_ORIGIN);
  await pm.page.getByRole("button", { name: "Save staging settings" }).click();
  await pm.page.waitForTimeout(800);
  await pm.ctx.close();
  pass("admin_staging_config", `Enabled staging preview for project ${northbankId} -> ${STAGING_ORIGIN}`);

  // 4. Spoofed webhook rejected with 401
  const spoofed = await postWebhook({
    provider: "custom", hostingProjectId: "prj_northbank_e2e", branch: "staging", environment: "staging",
    deploymentId: "dpl-spoof", status: "ready", previewUrl: `${STAGING_ORIGIN}/builds/dpl-a/`,
  }, "wrong-secret");
  assert(spoofed.status === 401, `Expected 401 for spoofed webhook, got ${spoofed.status}`);
  pass("spoofed_webhook_rejected", "Invalid HMAC signature returned 401");

  // 5. AUTOMATIC Release A (v1.4) via webhook — NO admin opens dashboard!
  const relA = await postWebhook({
    provider: "custom",
    hostingProjectId: "prj_northbank_e2e",
    branch: "staging",
    environment: "staging",
    deploymentId: "dpl-a",
    version: "1.4",
    status: "ready",
    previewUrl: `${STAGING_ORIGIN}/builds/dpl-a/`,
    deployedAt: "2026-12-22T08:00:00Z",
    changelog: {
      summary: "Added Catering to the menu",
      added: ["You can now open Catering from the main menu."],
      testingInstructions: "On your phone, open the menu, tap Catering, and submit the test enquiry form.",
    },
  });
  assert(relA.status === 200 && relA.json.ok, `Release A webhook failed: ${JSON.stringify(relA)}`);
  pass("release_a_published_automatically", `Version 1.4 published (id=${relA.json.releaseId}, notifications=${relA.json.notificationsSent})`);

  // 6. DECISIVE PHONE TEST (390x844 touch): Maya signs in on phone
  const maya = await login("maya@northbank.test", 390, true);
  // Verify DEF-007 & DEF-012 on phone
  const portalMeta = await maya.page.evaluate(() => ({
    robots: document.querySelector('meta[name="robots"]')?.getAttribute("content"),
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
  }));
  assert(portalMeta.robots?.includes("noindex"), `Portal must be noindex, got ${portalMeta.robots}`);
  assert(!portalMeta.overflowX, "Portal at 390px must not horizontally overflow (DEF-012)");
  pass("portal_mobile_meta_and_layout", "390px has no horizontal overflow and carries noindex, nofollow");

  // Dashboard shows Version 1.4, "Added Catering to the menu", and "Test website"
  await maya.page.waitForSelector(`text=Added Catering to the menu`, { timeout: 10000 });
  await maya.page.screenshot({ path: path.join(outDir, "phone-dashboard-v1.4.png") });
  await maya.page.getByTestId(`card-test-website-${northbankId}`).click();
  await maya.page.waitForURL(new RegExp(`/portal/projects/${northbankId}`), { timeout: 15000 });
  await maya.page.waitForSelector('[data-testid="live-preview-iframe"]', { timeout: 15000 });
  await maya.page.screenshot({ path: path.join(outDir, "phone-preview-v1.4.png") });

  // Interact with Build A inside the embedded sandboxed iframe!
  const frameA = maya.page.frameLocator('[data-testid="live-preview-iframe"]');
  await frameA.locator("#menu-toggle").click();
  await frameA.locator("#nav-catering").click();
  await frameA.locator("h1:has-text('Catering')").waitFor({ timeout: 10000 });
  // Submit safe test form inside Build A!
  await frameA.locator("#guests").fill("65");
  await frameA.locator("#submit-catering").click();
  await frameA.locator("#form-result").waitFor({ timeout: 10000 });
  pass("phone_build_a_interactive", "Client opened menu, navigated to Catering, and submitted safe form inside live embedded Build A");

  // Report an issue from Build A
  await maya.page.getByTestId("report-issue-btn").click();
  await maya.page.getByLabel("Short title").fill("Mobile menu stays open after tapping Catering");
  await maya.page.getByLabel("Page path").fill("/catering");
  await maya.page.getByLabel("What happened?").fill("After tapping Catering on my phone, the mobile menu drawer stayed open over the page.");
  await maya.page.getByRole("button", { name: "Submit issue" }).click();
  await maya.page.waitForSelector("[role=status]:has-text('reported on Version 1.4')", { timeout: 15000 });

  // Extract reported request id via /api/search
  const reportedReqId = await maya.page.evaluate(async () => {
    const r = await fetch("/api/search?q=Mobile%20menu%20stays%20open");
    const j = await r.json();
    return j.requests?.[0]?.id ?? null;
  });
  assert(reportedReqId, "Could not find reported issue in search");
  pass("issue_reported_against_build_a", `Issue ${reportedReqId} linked to Version 1.4`);

  // Approve Version 1.4 (must NOT approve Version 1.5!)
  await maya.page.getByTestId("approve-build-btn").click();
  await maya.page.getByRole("button", { name: "Confirm approval" }).click();
  await maya.page.waitForSelector("text=Build approved", { timeout: 10000 });
  pass("build_a_approved", "Version 1.4 approved by client");

  // 7. AUTOMATIC Release B (v1.5) via webhook — NO admin opens dashboard!
  const relB = await postWebhook({
    provider: "custom",
    hostingProjectId: "prj_northbank_e2e",
    branch: "staging",
    environment: "staging",
    deploymentId: "dpl-b",
    version: "1.5",
    status: "ready",
    previewUrl: `${STAGING_ORIGIN}/builds/dpl-b/`,
    deployedAt: "2026-12-22T08:05:00Z",
    resolvedRequestIds: [reportedReqId],
    changelog: {
      summary: "Fixed mobile menu closing after navigation",
      fixed: ["The mobile menu now closes after you select a page."],
      testingInstructions: "On your phone, open the menu, tap Catering, and confirm the page opens with the menu closed.",
    },
  });
  assert(relB.status === 200 && relB.json.ok, `Release B webhook failed: ${JSON.stringify(relB)}`);

  // Maya's open phone dashboard updates automatically via SSE!
  await maya.page.waitForSelector("text=The mobile menu now closes after you select a page.", { timeout: 15000 });
  const bodyAfterB = await maya.page.textContent("body");
  assert(bodyAfterB.includes("Version 1.5"), "Version 1.5 must appear automatically");
  assert(bodyAfterB.includes("Version 1.4") && bodyAfterB.includes("Added Catering to the menu"), "Version 1.4 history must remain intact");
  assert(!bodyAfterB.includes("Approved v1.5"), "Approval of Version 1.4 must NEVER approve Version 1.5");
  await maya.page.screenshot({ path: path.join(outDir, "phone-preview-v1.5.png") });

  // Verify Build B inside iframe has the fix (menu closes on Catering)!
  const frameB = maya.page.frameLocator('[data-testid="live-preview-iframe"]');
  await frameB.locator("#menu-toggle").click();
  await frameB.locator("#nav-catering").click();
  await frameB.locator("text=Mobile menu closes automatically").waitFor({ timeout: 10000 });
  const menuOpenAfterFix = await frameB.locator("#mobile-menu").getAttribute("data-open");
  assert(menuOpenAfterFix === "false", `Expected menu closed on Build B, got data-open=${menuOpenAfterFix}`);
  pass("release_b_automatic_update_and_retest", "Version 1.5 appeared automatically via SSE, menu fix verified inside live Build B, Version 1.4 history intact, approval isolated");

  // 8. Copied URL isolation: Daniel (Meridian) cannot access Maya's preview URL
  const copiedPreviewUrl = `${base}/api/preview/${relB.json.releaseId}`;
  await new Promise((r) => setTimeout(r, 11000)); // respect better-auth 3/10s login burst window
  const daniel = await login("daniel@meridian.test", 1440, false);
  const danielRes = await daniel.page.goto(copiedPreviewUrl, { waitUntil: "load" });
  assert(danielRes?.status() === 404, `Expected 404 for cross-org copied preview URL, got ${danielRes?.status()}`);
  await daniel.ctx.close();
  pass("cross_org_copied_url_blocked", "Meridian user received 404 on Northbank copied preview URL");

  // 9. Logout revokes preview access immediately
  await maya.page.goto(`${base}/portal`, { waitUntil: "load" });
  await maya.page.getByLabel("Open menu").click();
  await maya.page.getByRole("button", { name: "Sign out" }).click();
  await maya.page.waitForURL(/\/login/, { timeout: 15000 });
  const loggedOutRes = await maya.page.goto(copiedPreviewUrl, { waitUntil: "load" });
  assert(loggedOutRes?.status() === 401, `Expected 401 after logout, got ${loggedOutRes?.status()}`);
  await maya.ctx.close();
  pass("logout_revokes_preview_access", "Signed-out user received 401 on copied preview URL");

  writeFileSync(path.join(outDir, "staging-e2e-report.json"), JSON.stringify(report, null, 2));
  console.log(`\nALL ${report.checks.length} STAGING E2E CHECKS PASSED!`);
} finally {
  await browser.close();
  stagingServer.close();
}
