// Public policy pages QA: /workplace-policy and /vaccination-policy.
// Anonymous access, metadata, structure, anchors, keyboard, widths, reduced motion,
// print, and the footer / careers / sitemap links. Read-only; safe against any deployment.
//
//   node scripts/policy-qa.mjs http://localhost:3000 [--canonical-origin=https://pixfortech.com]
import { launchBrowser, qaOutput } from "./qa-runtime.mjs";

const base = process.argv[2] ?? "http://localhost:3000";
const canonicalOrigin = process.argv.find((a) => a.startsWith("--canonical-origin="))?.split("=")[1];
const out = qaOutput("policies");
const T = { timeout: 120000 };
const results = [];
const errors = [];
const ok = (name, pass, detail = "") => { results.push([name, pass]); console.log(`${pass ? "✓" : "✗"} ${name}${detail ? " — " + detail : ""}`); };
const watch = (page, tag) => { page.on("pageerror", (e) => errors.push(`[${tag}] ${e.message}`)); page.on("console", (m) => { if (m.type() === "error") errors.push(`[${tag}] ${m.text().slice(0, 160)}`); }); };

const PAGES = [
  {
    path: "/workplace-policy",
    title: "Remote Workplace Policy | Pixel Forge Technologies",
    description: "Learn how remote work operates at Pixel Forge Technologies, including communication, flexibility, security, collaboration and location-independent pay.",
    eyebrow: "WORKPLACE POLICY",
    h1: "Good work does not need a particular postcode.",
    sections: 16,
    summary: { "Workplace model": "Remote", "Primary location": "Kolkata, India", "Location-based pay": "Employee location does not impact pay", "Collaboration model": "Remote-first" },
    musts: ["Employee location does not impact pay.", "A material change in role, employment arrangement, jurisdiction or applicable law may still require the terms of employment to be reviewed.", "Remote does not mean relaxed security.", "office visibility is not used as a substitute for performance", "We prefer useful updates to green status dots.", "Use a meeting when a meeting helps. Use a message when a message is enough."],
    pip: "Pixels travel surprisingly well.",
  },
  {
    path: "/vaccination-policy",
    title: "Vaccination Policy | Pixel Forge Technologies",
    description: "Pixel Forge Technologies' workplace vaccination policy, including our current no-vaccine-requirement position and health and safety expectations.",
    eyebrow: "WORKPLACE HEALTH POLICY",
    h1: "Health decisions deserve clarity, not guesswork.",
    sections: 10,
    summary: { "General vaccination requirement": "None", "Applies to": "Pixel Forge Technologies workplace arrangements", "Exceptions": "Applicable law, travel, venue or client requirements", "Medical advice": "Not provided by the company" },
    musts: ["Pixel Forge Technologies currently has no general COVID-19 vaccination requirement for employees.", "Pixel Forge Technologies does not provide medical advice.", "does not override lawful requirements imposed by a third party", "Health and vaccination information is sensitive personal information."],
    pip: "Policy checked. Needle jokes declined.",
  },
];

const browser = await launchBrowser();
try {
  for (const spec of PAGES) {
    const tag = spec.path.slice(1);
    // 1. Anonymous HTTP: 200, no redirect, no login.
    const res = await fetch(base + spec.path, { redirect: "manual" });
    ok(`${tag}: anonymous request answers 200 with no redirect`, res.status === 200, `HTTP ${res.status}`);

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage(); watch(page, tag);
    await page.goto(base + spec.path, { waitUntil: "load", ...T }); await page.waitForTimeout(500);
    ok(`${tag}: stays on the page (not sent to sign-in)`, new URL(page.url()).pathname === spec.path, page.url());

    // 2. Metadata.
    const meta = await page.evaluate(() => ({
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.content,
      canonical: document.querySelector('link[rel="canonical"]')?.href,
      ogUrl: document.querySelector('meta[property="og:url"]')?.content,
      robots: document.querySelector('meta[name="robots"]')?.content ?? "",
      lang: document.documentElement.lang,
    }));
    ok(`${tag}: exact SEO title`, meta.title === spec.title, meta.title);
    ok(`${tag}: meta description`, meta.description === spec.description);
    const canonPath = meta.canonical ? new URL(meta.canonical).pathname : "";
    ok(`${tag}: canonical points at the policy path${canonicalOrigin ? ` on ${canonicalOrigin}` : ""}`, canonPath === spec.path && meta.ogUrl === meta.canonical && (!canonicalOrigin || meta.canonical === canonicalOrigin + spec.path), meta.canonical);
    ok(`${tag}: indexable`, !/noindex/i.test(meta.robots));

    // 3. Structure and content.
    const doc = await page.evaluate(() => {
      const art = document.querySelector(".policy-doc");
      const heads = [...document.querySelectorAll("main h1, main h2, main h3")].map((h) => h.tagName);
      return {
        h1s: [...document.querySelectorAll("h1")].map((h) => h.textContent.trim()),
        eyebrow: art.querySelector("header .eyebrow")?.innerText.trim(),
        heads,
        sections: [...art.querySelectorAll("section.policy-section")].map((s) => ({ id: s.id, label: document.getElementById(s.getAttribute("aria-labelledby"))?.textContent })),
        summary: Object.fromEntries([...art.querySelectorAll('[data-testid="policy-summary"] dl > div')].map((d) => [d.querySelector("dt").textContent.trim(), d.querySelector("dd").textContent.trim()])),
        updated: art.querySelector('[data-testid="policy-updated"] time')?.getAttribute("datetime"),
        updatedText: art.querySelector('[data-testid="policy-updated"]')?.textContent.trim(),
        text: art.innerText,
        pip: art.querySelector('[data-testid="policy-pip"]')?.innerText ?? "",
        canvasInside: art.querySelectorAll("canvas").length,
      };
    });
    ok(`${tag}: one h1 with the approved heading`, doc.h1s.length === 1 && doc.h1s[0] === spec.h1, doc.h1s.join(" | "));
    ok(`${tag}: eyebrow`, doc.eyebrow === spec.eyebrow, doc.eyebrow);
    ok(`${tag}: heading levels never skip (h1 → h2)`, doc.heads[0] === "H1" && !doc.heads.includes("H3") && doc.heads.slice(1).every((h) => h === "H2"));
    ok(`${tag}: ${spec.sections} numbered, labelled sections`, doc.sections.length === spec.sections && doc.sections.every((s) => s.id && s.label));
    ok(`${tag}: summary box matches the approved values`, JSON.stringify(doc.summary) === JSON.stringify(spec.summary), JSON.stringify(doc.summary));
    ok(`${tag}: maintained "Last updated" date`, /^\d{4}-\d{2}-\d{2}$/.test(doc.updated ?? "") && /^Last updated \d{1,2} [A-Z][a-z]+ \d{4}$/.test(doc.updatedText), doc.updatedText);
    const missing = spec.musts.filter((m) => !doc.text.includes(m));
    ok(`${tag}: required statements present`, missing.length === 0, missing.join(" | "));
    ok(`${tag}: PiP line present, restrained (no canvas in the document)`, doc.pip.includes(spec.pip) && doc.canvasInside === 0);
    const american = (doc.text.match(/\b(organiz\w*|prioritiz\w*|behavior\w*|color\w*|center\w*|program\b|analyz\w*|favor\w*)\b/gi) ?? []);
    ok(`${tag}: British English spelling`, american.length === 0, american.join(","));
    await page.screenshot({ path: `${out}/${tag}-1440.png` });

    // 4. Contents links: every entry targets a real section and lands it below the fixed header.
    const toc = await page.$$eval('nav[aria-label="On this page"] a', (as) => as.filter((a) => a.offsetParent !== null).map((a) => a.getAttribute("href")));
    ok(`${tag}: desktop contents lists every section`, toc.length === spec.sections && toc.every((h, i) => h === `#${doc.sections[i].id}`));
    let landed = 0;
    for (const href of [toc[0], toc[Math.floor(toc.length / 2)], toc.at(-1)]) {
      await page.click(`nav[aria-label="On this page"] a[href="${href}"]`); await page.waitForTimeout(700);
      const pos = await page.evaluate((id) => { const h = document.getElementById(`${id}-title`).getBoundingClientRect(); const bar = document.querySelector("body > header").getBoundingClientRect(); return { top: h.top, barBottom: bar.bottom, hash: location.hash }; }, href.slice(1));
      if (pos.hash === href && (pos.top >= pos.barBottom - 2 || href === toc.at(-1))) landed++;
    }
    ok(`${tag}: contents links scroll to their sections clear of the fixed header`, landed === 3);
    const anchors = await page.$$eval("section.policy-section a[href^='#']", (as) => as.map((a) => [a.getAttribute("href"), a.closest("section").id, a.getAttribute("aria-label")]));
    ok(`${tag}: every section has a labelled self-link`, anchors.length === spec.sections && anchors.every(([h, id, label]) => h === `#${id}` && /^Link to this section: /.test(label)));

    // 5. Keyboard: tab from the top reaches the contents, Enter follows the link and keeps focus visible.
    await page.goto(base + spec.path, { waitUntil: "load", ...T }); await page.waitForTimeout(300);
    let reached = null;
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const f = await page.evaluate(() => { const a = document.activeElement; return a?.closest('nav[aria-label="On this page"]') ? { href: a.getAttribute("href"), outline: getComputedStyle(a).outlineStyle } : null; });
      if (f) { reached = f; break; }
    }
    ok(`${tag}: contents reachable by keyboard with a visible focus outline`, Boolean(reached) && reached.outline !== "none", JSON.stringify(reached));
    if (reached) { await page.keyboard.press("Enter"); await page.waitForTimeout(500); ok(`${tag}: Enter on a contents link jumps to it`, (await page.evaluate(() => location.hash)) === reached.href); }

    // 6. Footer cross-links.
    const related = await page.locator(".policy-doc > div a", { hasText: "→" }).first().getAttribute("href");
    ok(`${tag}: links to the other policy`, related === (spec.path === "/workplace-policy" ? "/vaccination-policy" : "/workplace-policy"));
    await ctx.close();

    // 7. Widths: no horizontal overflow, summary readable, mobile contents collapsible.
    for (const w of [1920, 1366, 1024, 768, 430, 390, 375, 320]) {
      const c = await browser.newContext({ viewport: { width: w, height: 900 } }); const p = await c.newPage(); watch(p, `${tag}-${w}`);
      await p.goto(base + spec.path, { waitUntil: "load", ...T }); await p.waitForTimeout(300);
      const m = await p.evaluate(() => {
        const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        const wide = [...document.querySelectorAll(".policy-doc *")].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).map((el) => el.tagName + "." + [...el.classList].slice(0, 2).join(".")).slice(0, 3);
        const mobileToc = document.querySelector('[data-testid="policy-contents-mobile"]');
        return { over, wide, mobileToc: mobileToc ? getComputedStyle(mobileToc).display !== "none" : false };
      });
      ok(`${tag} ${w}px: no horizontal overflow${w < 1024 ? ", collapsible contents shown" : ""}`, m.over <= 0 && m.wide.length === 0 && (w >= 1024 ? !m.mobileToc : m.mobileToc), JSON.stringify(m));
      if (w === 320) {
        await p.locator('[data-testid="policy-contents-mobile"] summary').click(); await p.waitForTimeout(200);
        const links = await p.locator('[data-testid="policy-contents-mobile"] a').count();
        await p.locator('[data-testid="policy-contents-mobile"] a').nth(2).click(); await p.waitForTimeout(600);
        ok(`${tag} 320px: mobile contents opens and its links work`, links === spec.sections && (await p.evaluate(() => location.hash)) === `#${doc.sections[2].id}`);
        await p.screenshot({ path: `${out}/${tag}-320.png`, fullPage: false });
      }
      if (w === 768) await p.screenshot({ path: `${out}/${tag}-768.png` });
      await c.close();
    }

    // 8. Reduced motion: everything readable immediately, nothing waiting on an animation.
    const r = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: "reduce" }); const rp = await r.newPage(); watch(rp, `${tag}-reduced`);
    await rp.goto(base + spec.path, { waitUntil: "load", ...T });
    const hidden = await rp.evaluate(() => [...document.querySelectorAll(".policy-doc h1, .policy-doc h2, .policy-doc p, .policy-doc li, .policy-doc dd")].filter((el) => { const s = getComputedStyle(el); return s.visibility === "hidden" || Number(s.opacity) < 0.99 || s.display === "none" && !el.closest(".hidden,[class*='print:block'],details:not([open])"); }).length);
    const animated = await rp.evaluate(() => [...document.querySelectorAll(".policy-doc *")].filter((el) => getComputedStyle(el).animationName !== "none").length);
    ok(`${tag}: reduced motion — all text visible at once, no animations in the document`, hidden === 0 && animated === 0, `hidden=${hidden} animated=${animated}`);
    await r.close();

    // 9. Print: chrome and PiP gone, dark text on white, PDF renders.
    const pc = await browser.newContext({ viewport: { width: 1024, height: 900 } }); const pp = await pc.newPage(); watch(pp, `${tag}-print`);
    await pp.goto(base + spec.path, { waitUntil: "load", ...T });
    await pp.emulateMedia({ media: "print" });
    const pr = await pp.evaluate(() => {
      const vis = (sel) => { const el = document.querySelector(sel); return el ? el.getClientRects().length > 0 : false; };
      const rgb = (c) => c.match(/\d+/g).slice(0, 3).map(Number);
      const lum = (c) => rgb(c).reduce((a, v) => a + v, 0) / 3;
      return {
        siteHeader: vis("body > header"), siteFooter: vis("body > footer"), pip: vis('[data-testid="policy-pip"]'), toc: vis("aside nav") || vis('[data-testid="policy-contents-mobile"]'),
        h1: lum(getComputedStyle(document.querySelector(".policy-doc h1")).color), body: lum(getComputedStyle(document.querySelector(".policy-doc .prose-pf p:not(.policy-note)")).color),
        // The printed copy names where it came from: the site's own address plus this path.
        address: [...document.querySelectorAll(".policy-doc header p")].some((p) => getComputedStyle(p).display !== "none" && /\S+\.\S+\/(workplace|vaccination)-policy$|localhost:\d+\/(workplace|vaccination)-policy$/.test(p.textContent.trim())),
      };
    });
    ok(`${tag}: print hides site chrome, PiP and contents, prints dark text and the page address`, !pr.siteHeader && !pr.siteFooter && !pr.pip && !pr.toc && pr.h1 < 80 && pr.body < 80 && pr.address, JSON.stringify(pr));
    const pdf = await pp.pdf({ format: "A4", path: `${out}/${tag}.pdf` });
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    ok(`${tag}: prints to a ${pages}-page A4 PDF`, pages >= 1 && pages <= 12, `${pages} pages`);
    await pc.close();
  }

  // 10. Discovery: footer links on another page, careers link, sitemap.
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } }); const page = await ctx.newPage(); watch(page, "discovery");
  await page.goto(base + "/", { waitUntil: "load", ...T });
  const studio = page.locator("footer").locator("h2", { hasText: "Studio" }).locator("xpath=following-sibling::ul");
  const footerLinks = await studio.locator("a").evaluateAll((as) => as.map((a) => [a.textContent.trim(), a.getAttribute("href")]));
  ok("footer Studio list links both policies", footerLinks.some(([t, h]) => t === "Workplace Policy" && h === "/workplace-policy") && footerLinks.some(([t, h]) => t === "Vaccination Policy" && h === "/vaccination-policy"), JSON.stringify(footerLinks));
  const primary = await page.locator("header nav a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  ok("policies are not in the primary navigation", !primary.some((h) => /policy/.test(h ?? "")));
  await studio.getByRole("link", { name: "Workplace Policy" }).click();
  await page.waitForURL(/\/workplace-policy$/, T);
  ok("footer link opens the workplace policy", (await page.locator("h1").textContent())?.trim() === PAGES[0].h1);
  await page.goto(base + "/careers", { waitUntil: "load", ...T });
  const careers = page.getByTestId("careers-workplace-policy");
  ok("careers links the workplace policy", (await careers.count()) === 1 && (await careers.textContent()).trim() === "Read our Remote Workplace Policy →" && (await careers.getAttribute("href")) === "/workplace-policy");
  await careers.click(); await page.waitForURL(/\/workplace-policy$/, T);
  ok("careers link opens the policy", true);
  await ctx.close();

  const sitemap = await (await fetch(base + "/sitemap.xml")).text();
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map((m) => [new URL(m[1]).pathname, m[2]]);
  const w = locs.find(([p]) => p === "/workplace-policy"), v = locs.find(([p]) => p === "/vaccination-policy");
  ok("sitemap lists both policies dated by their own last-updated value", Boolean(w && v) && w[1].startsWith("2026-10-23") && v[1].startsWith("2026-10-23"), JSON.stringify([w, v]));
} finally {
  await browser.close();
}

if (errors.length) console.log("Console errors:\n  " + errors.join("\n  "));
const failed = results.filter(([, p]) => !p).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed || errors.length ? 1 : 0);
