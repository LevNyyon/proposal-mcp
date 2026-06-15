# proposal-mcp

A local [MCP](https://modelcontextprotocol.io) server that turns a description of a deal into a clean, branded, print-ready **proposal** — one HTML file (and an optional PDF).

## What it is

One tool, `render_proposal`. You hand it structured fields — client, the work, a timeline, pricing, next steps — and it writes a polished proposal document to disk. The layout is fixed and tasteful (a paper/ink one-pager: hero, "what we build", "how it ships", investment, next steps); everything else, **including your branding**, comes from the input. There is no database, no account, no service to run — just a file you can open, send, or print to PDF.

## Why it's useful

Writing client proposals by hand is slow and the formatting drifts every time. Point any MCP client (Claude, etc.) at this server, talk through the deal in plain language, and get back a consistent, on-brand document in seconds. Because it's an MCP tool, the assistant fills the fields for you from the conversation — you review and send. The same layout, every time, with your name and logo on it.

## Setup

```bash
npm install
npm run selfcheck   # prints "selfcheck ok"
```

Register it with your MCP client:

```json
{
  "mcpServers": {
    "proposal-mcp": { "command": "node", "args": ["/absolute/path/to/proposal-mcp/index.js"] }
  }
}
```

## Tools

| Tool | Does |
|---|---|
| `save_profile` | Store reusable details once: brand, logo, contact, your **Terms / SPA link**, theme + colors. Merges on each call. |
| `get_profile` | Returns your profile — or, on first run, a checklist of what to ask for. |
| `render_proposal` | Render a proposal. Pulls brand/legal/theme from the profile, so you only describe the deal. |
| `update_proposal` | Edit a past proposal by `client` — loads its saved data, applies your changes, re-renders. |
| `list_proposals` | List what's saved on this machine. |

## First run

Call `get_profile`. With nothing stored it returns a short checklist — company name, contact, whether you have a Terms/Service-Provider agreement (and its link), and a design theme. Feed the answers to `save_profile` once; every proposal after that carries your brand and links to your agreement automatically. Profile lives in `~/.proposal-mcp/profile.json`.

## Design

Three built-in themes — `paper` (default), `midnight`, `warm` — set on the profile or per proposal. Override any color (`paper`, `ink`, `card`, `line`, `mute`, `frame`) via `colors`.

## `render_proposal` fields

All but `client` optional — sections are omitted if you skip them:

| Field | What it is |
|---|---|
| `client` | Who it's for (header + filename) |
| `brand`, `logoSvg` | Your company name and an optional inline `<svg>` mark |
| `headline`, `sub`, `opportunity` | Hero line(s), subtitle, intro paragraph |
| `projects[]` | The work — `{n, title, with?, bullets[]}`; a bullet is a string or `{lead, text}` for a bold lead-in |
| `ship[]` | Timeline phases — `{n, when, title, body}` |
| `pricing` | `{build:{was?,now,bullets[]}, ongoing:{rows:[{amount,note}]}}` |
| `additionalCosts[]`, `nextSteps[]` | Optional pill row and numbered closing steps |
| `pdf` | `true` to also render a PDF (needs a local Chrome) |

Output goes to `~/proposals/<client>.html` (override with `PROPOSAL_OUT`). PDF rendering shells out to Chrome — set `CHROME_PATH` if it isn't at the macOS default, or just open the HTML and print.

## License

MIT
