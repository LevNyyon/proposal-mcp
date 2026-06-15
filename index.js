#!/usr/bin/env node
// proposal-mcp — render/edit clean, branded proposals via MCP.
// Tools: save_profile, get_profile, render_proposal, update_proposal, list_proposals.
// Profile (brand, contact, legal doc, theme) is stored once and reused on every proposal.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// --- paths (read env live so they're overridable / testable) ---
const home = () => process.env.PROPOSAL_HOME || join(homedir(), ".proposal-mcp");
const out = () => process.env.PROPOSAL_OUT || join(homedir(), "proposals");
const profilePath = () => join(home(), "profile.json");
const slug = (s) => String(s || "proposal").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "proposal";

// --- profile store (one JSON file, merged on save) ---
function loadProfile() { try { return JSON.parse(readFileSync(profilePath(), "utf8")); } catch { return {}; } }
function saveProfile(patch) {
  mkdirSync(home(), { recursive: true });
  const cur = loadProfile();
  const next = { ...cur, ...patch, colors: { ...(cur.colors || {}), ...(patch.colors || {}) } };
  writeFileSync(profilePath(), JSON.stringify(next, null, 2));
  return next;
}

const SETUP = "No profile yet. Ask the user for these, then call save_profile:\n" +
  "- brand (company name) and optional logoSvg (inline <svg>)\n" +
  "- contact: email, phone, website, address\n" +
  "- do they have a Terms / Service Provider Agreement? if so its URL (legalUrl) + label (legalLabel) — proposals will link to it\n" +
  "- design: a theme (paper | midnight | warm) and/or custom colors\n" +
  "Then proposals reuse all of it automatically.";

// --- design ---
const THEMES = {
  paper: { paper: "#FAFAF9", ink: "#0A0A0A", card: "#F4F3F1", line: "#E6E4E1", mute: "#6B6A67", frame: "#EDECEA" },
  midnight: { paper: "#0E0E11", ink: "#F5F5F7", card: "#17171C", line: "#26262E", mute: "#9A9AA6", frame: "#08080A" },
  warm: { paper: "#FBF7F0", ink: "#1A1410", card: "#F3EBDD", line: "#E6D9C5", mute: "#7A6F5F", frame: "#EFE7D8" },
};
const colorCss = (c) => {
  const decl = ["paper", "ink", "card", "line", "mute", "frame"].filter((k) => c && c[k]).map((k) => `--${k}:${c[k]}`).join(";");
  return decl ? `<style>:root{${decl}}</style>` : "";
};

const CSS = `
:root{--paper:#FAFAF9;--ink:#0A0A0A;--card:#F4F3F1;--line:#E6E4E1;--mute:#6B6A67;--frame:#EDECEA}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'Inter',-apple-system,sans-serif;background:var(--frame);color:var(--ink);line-height:1.5;font-size:14px}
.page{max-width:780px;margin:24px auto;background:var(--paper);padding:56px 60px 44px}
.mono{font-family:ui-monospace,monospace;text-transform:uppercase;letter-spacing:.22em;font-size:10px;color:var(--mute)}
.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid var(--line);padding-bottom:22px;margin-bottom:34px}
.brand{display:flex;align-items:center;gap:10px}.brand svg{width:22px;height:24px;display:block}.brand .wm{font-weight:600;font-size:18px;letter-spacing:-.02em}
.meta{text-align:right}.meta div{margin-bottom:3px}
h1{font-size:34px;font-weight:800;letter-spacing:-.02em;line-height:1.08;margin:14px 0}
.sub{font-size:16px;color:var(--mute);max-width:82%;margin-bottom:8px}
.opportunity{font-size:14px;margin-top:18px;max-width:92%;line-height:1.65}
.section-label{margin:40px 0 18px;padding-bottom:8px;border-bottom:1px solid var(--line)}
.proj{border:1px solid var(--line);border-radius:8px;padding:22px 24px;margin-bottom:14px;background:var(--paper)}
.proj-head{display:flex;align-items:baseline;gap:12px}.proj-n{font-family:ui-monospace,monospace;font-size:11px;color:var(--mute)}
.proj-title{font-size:19px;font-weight:800;letter-spacing:-.015em}
.proj-with{font-family:ui-monospace,monospace;font-size:10px;text-transform:uppercase;letter-spacing:.16em;color:var(--mute);margin:7px 0 13px 23px}
.proj ul{list-style:none}.proj li{font-size:13px;padding:5px 0 5px 18px;position:relative;line-height:1.5}
.proj li::before{content:"→";position:absolute;left:0;color:var(--ink);opacity:.4}
.timeline{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.phase{border:1px solid var(--line);border-radius:8px;padding:18px 20px;background:var(--paper)}
.phase-top{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px}
.phase-n{font-size:30px;font-weight:800;color:var(--line);line-height:1}
.phase-when{font-family:ui-monospace,monospace;font-size:9.5px;text-transform:uppercase;letter-spacing:.14em;color:var(--mute)}
.phase-title{font-size:14.5px;font-weight:700;margin-bottom:5px}.phase-body{font-size:12.5px;color:var(--mute);line-height:1.55}
.pricing{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.price{border:1px solid var(--line);border-radius:8px;padding:22px 24px;background:var(--paper)}
.price.dark{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.price .k{font-family:ui-monospace,monospace;font-size:10px;text-transform:uppercase;letter-spacing:.18em;opacity:.6;margin-bottom:12px}
.price .v{font-size:30px;font-weight:800;letter-spacing:-.02em}
.price .was{font-size:20px;font-weight:600;text-decoration:line-through;color:var(--mute);margin-right:8px}
.plist{list-style:none;margin-top:14px}.plist li{font-size:12.5px;padding:4px 0 4px 17px;position:relative}.plist li::before{content:"✓";position:absolute;left:0;font-size:11px;opacity:.65}
.orow{display:flex;align-items:baseline;gap:8px;padding:7px 0;border-bottom:1px solid rgba(125,125,125,.18)}.orow:last-child{border-bottom:none}
.ov{font-size:22px;font-weight:800;letter-spacing:-.02em}.ol{font-size:12.5px;opacity:.7}
.addcosts{margin-top:14px;border:1px dashed var(--line);border-radius:8px;padding:16px 20px;background:var(--card);display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.ac-items{display:flex;gap:8px;flex-wrap:wrap;flex:1}.ac-item{font-size:12.5px;font-weight:600;background:var(--paper);border:1px solid var(--line);border-radius:999px;padding:4px 13px}.ac-note{font-size:11.5px;color:var(--mute);font-style:italic}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.step{border:1px solid var(--line);border-radius:8px;padding:16px 18px;background:var(--paper);display:flex;align-items:center;gap:12px}.step .sn{font-size:18px;font-weight:800;color:var(--line)}.step .st{font-size:13.5px;font-weight:600}.step a{color:var(--ink)}
.foot{margin-top:38px;padding-top:18px;border-top:1px solid var(--line);text-align:right}
@media print{body{background:#fff}.page{margin:0;max-width:none;padding:38px 42px}.proj,.phase,.price,.step{break-inside:avoid}@page{margin:13mm}}
@media (max-width:640px){.page{padding:32px 22px}.timeline,.pricing,.steps{grid-template-columns:1fr}.sub,.opportunity{max-width:100%}}`;

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const label = (t) => `<div class="section-label mono">${esc(t)}</div>`;
const bullet = (b) => (b && typeof b === "object") ? `<li><b>${esc(b.lead)}.</b> ${esc(b.text)}</li>` : `<li>${esc(b)}</li>`;

// merge stored profile + per-proposal data into one render config
function configFor(data) {
  const p = loadProfile();
  const themeColors = THEMES[data.theme || p.theme] || THEMES.paper;
  const colors = { ...themeColors, ...(p.colors || {}), ...(data.colors || {}) };
  const m = { brand: p.brand, logoSvg: p.logoSvg, eyebrow: p.eyebrow, ...data, colors };
  if (!m.nextSteps && p.legalUrl) m.nextSteps = [{ label: `Sign ${p.legalLabel || "agreement"}`, href: p.legalUrl }];
  if (!m.footer) m.footer = data.footer || p.footer || [p.website, p.email].filter(Boolean).join(" · ") || undefined;
  return m;
}

function renderProposal(d) {
  const year = new Date().getFullYear();
  const brand = d.brand || "Your Company";
  const headline = Array.isArray(d.headline) ? d.headline.map(esc).join("<br>") : esc(d.headline);
  const projects = (d.projects || []).map((p) => `
    <div class="proj"><div class="proj-head"><span class="proj-n">${esc(p.n)}</span><span class="proj-title">${esc(p.title)}</span></div>
    ${p.with ? `<div class="proj-with">${esc(p.with)}</div>` : ""}
    <ul>${(p.bullets || []).map(bullet).join("")}</ul></div>`).join("");
  const ship = (d.ship || []).map((s) => `
    <div class="phase"><div class="phase-top"><span class="phase-n">${esc(s.n)}</span><span class="phase-when">${esc(s.when)}</span></div>
    <div class="phase-title">${esc(s.title)}</div><div class="phase-body">${esc(s.body)}</div></div>`).join("");
  const pr = d.pricing || {}, build = pr.build, ongoing = pr.ongoing;
  const pricing = (build || ongoing) ? `<div class="pricing">
    ${build ? `<div class="price"><div class="k">${esc(build.label || "Build · one-time")}</div>
      <div class="v">${build.was ? `<span class="was">${esc(build.was)}</span>` : ""}${esc(build.now)}</div>
      <ul class="plist">${(build.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("")}</ul></div>` : ""}
    ${ongoing ? `<div class="price dark"><div class="k">${esc(ongoing.label || "Ongoing · monthly")}</div>
      ${(ongoing.rows || []).map((r) => `<div class="orow"><span class="ov">${esc(r.amount)}</span><span class="ol">${esc(r.note)}</span></div>`).join("")}</div>` : ""}
    </div>` : "";
  const costs = (d.additionalCosts && d.additionalCosts.length) ? `<div class="addcosts">
    <div class="mono">Additional costs</div>
    <div class="ac-items">${d.additionalCosts.map((c) => `<span class="ac-item">${esc(c)}</span>`).join("")}</div>
    ${d.additionalCostsNote ? `<div class="ac-note">${esc(d.additionalCostsNote)}</div>` : ""}</div>` : "";
  const steps = (d.nextSteps && d.nextSteps.length) ? `<div class="steps">${d.nextSteps.map((s, i) =>
    `<div class="step"><span class="sn">${i + 1}</span><span class="st">${s.href ? `<a href="${esc(s.href)}">${esc(s.label)}</a>` : esc(s.label)}</span></div>`).join("")}</div>` : "";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${esc(d.client || "Proposal")} — ${esc(brand)}</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');${CSS}</style>${colorCss(d.colors)}</head>
<body><div class="page">
<div class="top"><div class="brand">${d.logoSvg || ""}<span class="wm">${esc(brand)}</span></div>
<div class="meta"><div class="mono">Proposal</div>${d.client ? `<div class="mono">Prepared for ${esc(d.client)}</div>` : ""}<div class="mono">${esc(d.date || year)}</div></div></div>
${d.eyebrow ? `<div class="mono">${esc(d.eyebrow)}</div>` : ""}
${headline ? `<h1>${headline}</h1>` : ""}
${d.sub ? `<div class="sub">${esc(d.sub)}</div>` : ""}
${d.opportunity ? `<p class="opportunity">${esc(d.opportunity)}</p>` : ""}
${projects ? label(d.projectsLabel || "What we build") + projects : ""}
${ship ? label(d.shipLabel || "How it ships") + `<div class="timeline">${ship}</div>` : ""}
${pricing ? label(d.pricingLabel || "Investment") + pricing + costs : ""}
${steps ? label(d.nextStepsLabel || "Next steps") + steps : ""}
<div class="foot mono">${esc(d.footer || `© ${year} ${brand}`)}</div>
</div></body></html>`;
}

const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; // ponytail: override via CHROME_PATH or skip pdf
function toPdf(htmlPath, pdfPath) {
  try {
    execFileSync(CHROME, ["--headless", "--disable-gpu", "--no-pdf-header-footer", "--virtual-time-budget=9000",
      `--user-data-dir=/tmp/proposal-pdf-${process.pid}`, `--print-to-pdf=${pdfPath}`, `file://${htmlPath}`], { stdio: "ignore" });
    return existsSync(pdfPath) ? pdfPath : null;
  } catch { return null; } // ponytail: pdf is best-effort; HTML is the real output
}

// pick a filename that won't silently overwrite a DIFFERENT client with the same slug
function targetSlug(data) {
  let s = slug(data.client), p = join(out(), s + ".json"), i = 2;
  while (existsSync(p)) {
    try { if (JSON.parse(readFileSync(p, "utf8")).client === data.client) break; } catch { break; }
    s = slug(data.client) + "-" + i++; p = join(out(), s + ".json");
  }
  return s;
}
// render + persist input data (so update_proposal can reload and edit it)
function doRender(data) {
  mkdirSync(out(), { recursive: true });
  const base = join(out(), targetSlug(data));
  writeFileSync(base + ".json", JSON.stringify(data, null, 2));
  writeFileSync(base + ".html", renderProposal(configFor(data)));
  const pdf = data.pdf ? toPdf(base + ".html", base + ".pdf") : null;
  return { htmlPath: base + ".html", pdfPath: pdf };
}
function doUpdate(client, patch) {
  const dp = join(out(), slug(client) + ".json"); // ponytail: keyed on the slug; keep near-identical client names distinct
  const saved = JSON.parse(readFileSync(dp, "utf8")); // throws if not found
  const merged = { ...saved, ...patch, client: saved.client || client }; // ponytail: arrays replace wholesale — resend the full list to edit one
  if (patch.pricing) merged.pricing = { ...saved.pricing, ...patch.pricing }; // keep sibling (build/ongoing) on a partial price edit
  if (patch.colors) merged.colors = { ...saved.colors, ...patch.colors };
  return doRender(merged);
}

// --- schemas ---
const colorsSchema = z.object({ paper: z.string(), ink: z.string(), card: z.string(), line: z.string(), mute: z.string(), frame: z.string() }).partial();
const bulletSchema = z.union([z.string(), z.object({ lead: z.string(), text: z.string() })]);
const proposalShape = {
  client: z.string().describe("Client name (header + filename key)"),
  brand: z.string().optional().describe("Override the profile brand for this one"),
  logoSvg: z.string().optional(),
  theme: z.enum(["paper", "midnight", "warm"]).optional().describe("Design preset"),
  colors: colorsSchema.optional().describe("Custom color overrides"),
  date: z.string().optional(),
  eyebrow: z.string().optional(),
  headline: z.union([z.string(), z.array(z.string())]).optional().describe("array = multi-line"),
  sub: z.string().optional(),
  opportunity: z.string().optional(),
  projects: z.array(z.object({ n: z.string(), title: z.string(), with: z.string().optional(), bullets: z.array(bulletSchema).optional() })).optional()
    .describe("bullet = string or {lead,text} for a bold lead-in"),
  ship: z.array(z.object({ n: z.string(), when: z.string(), title: z.string(), body: z.string() })).optional(),
  pricing: z.object({
    build: z.object({ label: z.string().optional(), was: z.string().optional(), now: z.string(), bullets: z.array(z.string()).optional() }).optional(),
    ongoing: z.object({ label: z.string().optional(), rows: z.array(z.object({ amount: z.string(), note: z.string() })) }).optional(),
  }).optional(),
  additionalCosts: z.array(z.string()).optional(),
  additionalCostsNote: z.string().optional(),
  nextSteps: z.array(z.object({ label: z.string(), href: z.string().optional() })).optional(),
  footer: z.string().optional(),
  pdf: z.boolean().optional().describe("Also render a PDF (needs local Chrome)"),
};

// --- server ---
const server = new McpServer({ name: "proposal-mcp", version: "0.2.0" });

server.tool("save_profile", "Store reusable business details (brand, logo, contact, legal-doc link, theme/colors). Merges with existing.", {
  brand: z.string().optional(), logoSvg: z.string().optional(),
  email: z.string().optional(), phone: z.string().optional(), website: z.string().optional(), address: z.string().optional(),
  legalUrl: z.string().optional().describe("Link to your Terms / Service Provider Agreement"),
  legalLabel: z.string().optional().describe("e.g. 'SPA' or 'Terms' — used as the 'Sign ___' step"),
  eyebrow: z.string().optional(), footer: z.string().optional(),
  theme: z.enum(["paper", "midnight", "warm"]).optional(), colors: colorsSchema.optional(),
}, async (patch) => {
  const p = saveProfile(patch);
  return { content: [{ type: "text", text: "Profile saved.\n" + JSON.stringify(p, null, 2) }] };
});

server.tool("get_profile", "Return the stored profile, or a setup checklist if none exists yet.", {}, async () => {
  const p = loadProfile();
  return { content: [{ type: "text", text: Object.keys(p).length ? JSON.stringify(p, null, 2) : SETUP }] };
});

server.tool("render_proposal", "Render a proposal to HTML (+ optional PDF). Reuses the saved profile for brand/legal/theme.", proposalShape, async (data) => {
  const r = doRender(data);
  const hint = Object.keys(loadProfile()).length ? "" : "\n\n(" + SETUP.split("\n")[0] + " Run save_profile so future proposals carry your brand + legal link.)";
  return { content: [{ type: "text", text: `HTML: ${r.htmlPath}` + (data.pdf ? `\nPDF: ${r.pdfPath || "failed (Chrome not found) — open the HTML and print"}` : "") + hint }] };
});

server.tool("update_proposal", "Edit a previously rendered proposal: loads its saved data, applies your changes, re-renders. Pass `client` plus only the fields to change.", proposalShape, async (data) => {
  const { client, ...patch } = data;
  try {
    const r = doUpdate(client, patch);
    return { content: [{ type: "text", text: `Updated.\nHTML: ${r.htmlPath}` + (data.pdf ? `\nPDF: ${r.pdfPath || "failed"}` : "") }] };
  } catch {
    return { content: [{ type: "text", text: `No saved proposal for "${client}". Use render_proposal first, or list_proposals to see what exists.` }], isError: true };
  }
});

server.tool("list_proposals", "List proposals saved on this machine (client name + file paths).", {}, async () => {
  let files = [];
  try { files = readdirSync(out()).filter((f) => f.endsWith(".json") && f !== "profile.json"); } catch {}
  if (!files.length) return { content: [{ type: "text", text: "No proposals yet." }] };
  const rows = files.map((f) => {
    const base = f.replace(/\.json$/, "");
    let name = base; try { name = JSON.parse(readFileSync(join(out(), f), "utf8")).client || base; } catch {}
    return `- ${name}  →  ${join(out(), base)}.html`;
  });
  return { content: [{ type: "text", text: rows.join("\n") }] };
});

export { server, loadProfile, saveProfile, configFor, renderProposal, doRender, doUpdate, SETUP, THEMES };

if (process.argv.includes("--demo")) {
  const tmp = join(homedir(), ".cache", "proposal-mcp-demo-" + process.pid);
  process.env.PROPOSAL_HOME = tmp; process.env.PROPOSAL_OUT = tmp;
  if (Object.keys(loadProfile()).length) throw new Error("expected empty profile");
  saveProfile({ brand: "Studio North", legalUrl: "https://example.com/spa", legalLabel: "SPA", website: "studionorth.example", theme: "midnight" });
  const { htmlPath } = doRender({ client: "Acme", headline: ["Ship faster.", "Spend less."], projects: [{ n: "01", title: "Do the thing", bullets: [{ lead: "Capture", text: "broad coverage" }] }] });
  const html = readFileSync(htmlPath, "utf8");
  if (!html.includes("Studio North")) throw new Error("profile brand not applied");
  if (!html.includes("Sign SPA") || !html.includes("example.com/spa")) throw new Error("legal link not applied");
  if (!html.includes("#0E0E11")) throw new Error("theme not applied");
  if (html.toLowerCase().includes("nyyon")) throw new Error("brand leaked into defaults");
  const up = doUpdate("Acme", { sub: "edited subtitle" });
  if (!readFileSync(up.htmlPath, "utf8").includes("edited subtitle")) throw new Error("update did not apply");
  doRender({ client: "Mergeguard", pricing: { build: { now: "$1" }, ongoing: { rows: [{ amount: "$9", note: "/mo" }] } } });
  doUpdate("Mergeguard", { pricing: { build: { now: "$2" } } });
  const mg = readFileSync(join(out(), "mergeguard.html"), "utf8");
  if (!mg.includes("$9") || !mg.includes("$2")) throw new Error("partial price edit lost a sibling");
  console.log("selfcheck ok");
  process.exit(0);
}

else if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await server.connect(new StdioServerTransport());
}
