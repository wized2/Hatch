# Hatch MCP

[![CI](https://github.com/wized2/Hatch/actions/workflows/ci.yml/badge.svg)](https://github.com/wized2/Hatch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Your own remote MCP server for Claude, on Cloudflare Workers.** Add custom tools from a web page, with no code and no redeploy, then connect Claude with one URL.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/wized2/Hatch)

![Hatch admin dashboard](docs/admin-dashboard.png)

- **Self-hosted:** runs on your Cloudflare account; the free tier is enough
- **16 built-in tools:** notes, web fetching, GitHub, package lookups, Wikipedia
- **Custom tools:** turn any HTTPS API or prompt into a tool, or let Claude write the JSON for you
- **Small:** plain JavaScript, no build step, no runtime dependencies

## Endpoints

- `https://<name>.<you>.workers.dev/mcp` - the MCP endpoint (Streamable HTTP, stateless, JSON)
- `https://<name>.<you>.workers.dev/admin` - your admin page: Dashboard (status and connect URLs), Tools, Built-in tools, and Settings (light/dark theme, secrets, backup). Works on phones.

## What it does
- Built-in notes tools: `save_note`, `list_notes`, `read_note`, `delete_note` (stored in Workers KV, can be switched off)
- **Text tools**: return fixed text or a prompt, with `{{param}}` placeholders
- **HTTP tools**: call any HTTPS API; `{{param}}` is URL-encoded in the URL and raw in headers/body
- Secrets for HTTP tools live in Worker secrets named `SECRET_<NAME>` and are used as `{{secret.NAME}}`. They are never stored in KV or shown in the admin page. Only `SECRET_`-prefixed variables are readable by tools, so `MCP_TOKEN` and `ADMIN_PASSWORD` cannot be leaked through a template.

## Built-in web and GitHub tools
Ported from the author's `open-mcp-gateway`. Each one can be switched on or off in `/admin`:

`fetch_url`, `http_request`, `fetch_multi`, `extract_links`, `json_get`, `grep_url`, `fetch_bytes`, `pkg_info`, `github`, `github_repo`, `scratchpad`, `wikipedia`

- `github` and `github_repo` (and GitHub release lookups in `pkg_info`) need a **`GITHUB_TOKEN`** secret: `npx wrangler secret put GITHUB_TOKEN`. It is separate from `MCP_TOKEN`, so your connector URL never contains a GitHub token. Use a fine-grained token limited to the repos you want.
- `scratchpad` stores notes in KV under the `pad:` prefix, so it cannot touch Hatch's own settings.
- Anything these tools return is scrubbed of `MCP_TOKEN` and `GITHUB_TOKEN`.
- On the free plan a Worker gets 10 ms of CPU per request. Converting very large HTML pages to text or markdown may exceed that; if you see CPU errors, fetch smaller pages or use `mode: "raw"`.

## Add tools with Claude (`/llm.txt`)
Your Worker serves a public instructions page at `https://<your-worker>.workers.dev/llm.txt`. It contains no secrets or settings.

1. In `/admin`, open Tools, then Add tool.
2. Copy the `/llm.txt` link, paste it into any Claude chat, and describe the tool you want.
3. Copy the JSON Claude replies with, paste it into **Add from JSON** (or attach it as a file), and tap Add.

It accepts one tool, a list of tools, or a whole reply with text around a JSON code block. The Worker validates everything again before saving, and an existing tool with the same name is only replaced after you confirm. If Claude cannot open the link, use **Copy the instructions as text** and paste that instead.

![Adding a tool in the admin page](docs/admin-tools.png)

## Deploy
One click: use the button above. It asks you for `MCP_TOKEN` and `ADMIN_PASSWORD` (generate the token with `openssl rand -hex 32`). If the KV namespace is not created for you, use the manual steps below.

Manual:
```bash
npm install
npx wrangler login
npx wrangler kv namespace create STORE      # prints an id; put it in wrangler.jsonc as "id" on the STORE binding
openssl rand -hex 32                         # use the output as MCP_TOKEN
npx wrangler secret put MCP_TOKEN            # at least 16 characters
npx wrangler secret put ADMIN_PASSWORD       # at least 12 characters
npx wrangler deploy
```
Newer Wrangler versions may create the KV namespace automatically on deploy; if yours does not, use the `kv namespace create` step above.

## Connect to Claude
In Claude.ai: Settings -> Connectors -> Add custom connector, then use one of:

1. URL `https://<your-worker>.workers.dev/mcp` and send the header `Authorization: Bearer <MCP_TOKEN>` (only if your client lets you set headers)
2. URL `https://<your-worker>.workers.dev/mcp/<MCP_TOKEN>` (works anywhere a URL is all you can enter)

Custom connectors added on the website also appear in the mobile apps. Anthropic's cloud connects to your Worker, so it must be public, which `workers.dev` is. Do not use a custom port.

## Security notes
- `/mcp` rejects any request without the right token (constant-time comparison). The token in the URL form can show up in logs, so treat that URL like a password.
- `/admin` uses a password and an 8-hour signed cookie (HttpOnly, SameSite=Strict, Secure on HTTPS). State-changing calls also need a custom header and a same-origin check. After 10 wrong passwords an IP is locked out for 15 minutes.
- The admin page sets a strict Content-Security-Policy with per-request nonces.
- For extra protection, put `/admin*` behind Cloudflare Access.
- HTTP tools can only call `https://` URLs, with a 15 second timeout and 20,000 character response limit. An HTTP tool can send anything your secrets allow, so only add tools you understand.

## Local development
Create `.dev.vars` from `.dev.vars.example`, then run `npx wrangler dev`. For HTTP tool secrets add lines like `SECRET_WEATHER_KEY=abc123` to `.dev.vars` (or use `wrangler secret put` when deployed).

## Tests
```bash
npm install
npm test
```
The tests cover token auth, MCP initialize and tool listing, notes, `/llm.txt` and admin API protection. They do not call external APIs.

The included `deploy.yml` workflow deploys on pushes to `main` that change the Worker. It needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets (and optionally `KV_NAMESPACE_ID`), and skips the deploy when the token is not set.

## Contributing and security
See [CONTRIBUTING.md](CONTRIBUTING.md). Please report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).

## License
[MIT](LICENSE)
