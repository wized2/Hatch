import { dashboardPage, loginPage } from "./admin";

export interface Env {
  STORE: KVNamespace;
  MCP_TOKEN: string;
  ADMIN_PASSWORD: string;
  [key: string]: unknown;
}

export interface Param {
  name: string;
  description: string;
  required: boolean;
}

export interface Tool {
  name: string;
  description: string;
  type: "text" | "http";
  params: Param[];
  // text tools
  text?: string;
  // http tools
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface Config {
  notes: boolean;
  tools: Tool[];
}

const NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const PARAM_RE = /^[a-zA-Z0-9_]{1,40}$/;
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_TOOLS = 50;
const MAX_RESPONSE_CHARS = 20000;
const SESSION_SECONDS = 8 * 60 * 60;
const BUILTIN_NOTE_TOOLS = ["save_note", "list_notes", "read_note", "delete_note"];

const encoder = new TextEncoder();

// ---------- crypto helpers ----------

async function hmacBytes(key: string, data: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, encoder.encode(data)));
}

function toHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison (compares HMACs so length does not leak). */
async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([hmacBytes("cmp", a), hmacBytes("cmp", b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// ---------- config ----------

async function loadConfig(env: Env): Promise<Config> {
  const raw = (await env.STORE.get("config", "json")) as Partial<Config> | null;
  return { notes: raw?.notes ?? true, tools: Array.isArray(raw?.tools) ? (raw!.tools as Tool[]) : [] };
}

function validateConfig(input: unknown): Config {
  if (typeof input !== "object" || input === null) throw new Error("Config must be an object");
  const c = input as Record<string, unknown>;
  if (!Array.isArray(c.tools)) throw new Error("tools must be an array");
  if (c.tools.length > MAX_TOOLS) throw new Error("Too many tools (max " + MAX_TOOLS + ")");
  const seen = new Set<string>(BUILTIN_NOTE_TOOLS);
  const tools: Tool[] = [];
  for (const t of c.tools as Record<string, unknown>[]) {
    const name = String(t?.name ?? "");
    if (!NAME_RE.test(name)) throw new Error("Invalid tool name '" + name + "' (letters, digits, _ and - only, max 64)");
    if (seen.has(name)) throw new Error("Duplicate or reserved tool name '" + name + "'");
    seen.add(name);
    const description = String(t.description ?? "").slice(0, 1000);
    if (!description) throw new Error("Tool '" + name + "' needs a description");
    if (t.type !== "text" && t.type !== "http") throw new Error("Tool '" + name + "' has an invalid type");
    const params: Param[] = [];
    const pseen = new Set<string>();
    for (const p of Array.isArray(t.params) ? (t.params as Record<string, unknown>[]) : []) {
      const pn = String(p?.name ?? "");
      if (!PARAM_RE.test(pn)) throw new Error("Invalid parameter name '" + pn + "' in tool '" + name + "'");
      if (pseen.has(pn)) throw new Error("Duplicate parameter '" + pn + "' in tool '" + name + "'");
      pseen.add(pn);
      params.push({ name: pn, description: String(p.description ?? "").slice(0, 300), required: p.required !== false });
    }
    const tool: Tool = { name, description, type: t.type, params };
    if (t.type === "text") {
      tool.text = String(t.text ?? "").slice(0, 20000);
    } else {
      const method = String(t.method ?? "GET").toUpperCase();
      if (!METHODS.includes(method)) throw new Error("Invalid method in tool '" + name + "'");
      const url = String(t.url ?? "");
      if (!/^https:\/\//i.test(url)) throw new Error("Tool '" + name + "' URL must start with https://");
      const headers: Record<string, string> = {};
      if (t.headers && typeof t.headers === "object") {
        for (const [k, v] of Object.entries(t.headers as Record<string, unknown>)) {
          if (!/^[A-Za-z0-9-]{1,64}$/.test(k)) throw new Error("Invalid header name '" + k + "'");
          headers[k] = String(v).slice(0, 2000);
        }
      }
      tool.method = method;
      tool.url = url.slice(0, 2000);
      tool.headers = headers;
      tool.body = String(t.body ?? "").slice(0, 20000);
    }
    tools.push(tool);
  }
  return { notes: c.notes !== false, tools };
}

// ---------- MCP ----------

function schemaFor(params: Param[]) {
  const properties: Record<string, unknown> = {};
  for (const p of params) properties[p.name] = { type: "string", description: p.description };
  return { type: "object", properties, required: params.filter((p) => p.required).map((p) => p.name) };
}

const NOTE_TOOLS = [
  {
    name: "save_note",
    description: "Save a note (creates or overwrites) under a title.",
    inputSchema: schemaFor([
      { name: "title", description: "Note title (max 100 chars)", required: true },
      { name: "content", description: "Note text", required: true },
    ]),
  },
  { name: "list_notes", description: "List the titles of all saved notes.", inputSchema: schemaFor([]) },
  {
    name: "read_note",
    description: "Read a saved note by title.",
    inputSchema: schemaFor([{ name: "title", description: "Note title", required: true }]),
  },
  {
    name: "delete_note",
    description: "Delete a saved note by title.",
    inputSchema: schemaFor([{ name: "title", description: "Note title", required: true }]),
  },
];

async function listTools(env: Env) {
  const cfg = await loadConfig(env);
  const custom = cfg.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: schemaFor(t.params) }));
  return cfg.notes ? [...NOTE_TOOLS, ...custom] : custom;
}

function fill(tpl: string, args: Record<string, unknown>, env: Env, encode: boolean): string {
  return tpl.replace(/\{\{\s*(secret\.)?([A-Za-z0-9_]+)\s*\}\}/g, (_m, isSecret: string | undefined, name: string) => {
    if (isSecret) {
      const v = env["SECRET_" + name];
      return typeof v === "string" ? v : "";
    }
    const v = args[name];
    const s = v === undefined || v === null ? "" : String(v);
    return encode ? encodeURIComponent(s) : s;
  });
}

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function textResult(text: string, isError = false): ToolResult {
  return isError ? { content: [{ type: "text", text }], isError: true } : { content: [{ type: "text", text }] };
}

async function callNoteTool(name: string, args: Record<string, unknown>, env: Env): Promise<ToolResult> {
  const title = String(args.title ?? "").trim().slice(0, 100);
  if (name === "list_notes") {
    const list = await env.STORE.list({ prefix: "note:" });
    const titles = list.keys.map((k) => k.name.slice(5));
    return textResult(titles.length ? titles.join("\n") : "(no notes yet)");
  }
  if (!title) return textResult("title is required", true);
  const key = "note:" + title;
  if (name === "save_note") {
    const content = String(args.content ?? "").slice(0, 20000);
    await env.STORE.put(key, content);
    return textResult("Saved note '" + title + "'.");
  }
  if (name === "read_note") {
    const v = await env.STORE.get(key);
    return v === null ? textResult("No note titled '" + title + "'.", true) : textResult(v);
  }
  await env.STORE.delete(key);
  return textResult("Deleted note '" + title + "' (if it existed).");
}

export async function runTool(name: string, args: Record<string, unknown>, env: Env): Promise<ToolResult> {
  const cfg = await loadConfig(env);
  if (cfg.notes && BUILTIN_NOTE_TOOLS.includes(name)) return callNoteTool(name, args, env);
  const tool = cfg.tools.find((t) => t.name === name);
  if (!tool) return textResult("Unknown tool: " + name, true);
  for (const p of tool.params) {
    if (p.required && (args[p.name] === undefined || args[p.name] === null || args[p.name] === "")) {
      return textResult("Missing required argument: " + p.name, true);
    }
  }
  if (tool.type === "text") return textResult(fill(tool.text ?? "", args, env, false));

  const url = fill(tool.url ?? "", args, env, true);
  if (!/^https:\/\//i.test(url)) return textResult("Tool URL must be https", true);
  const headers = new Headers();
  for (const [k, v] of Object.entries(tool.headers ?? {})) headers.set(k, fill(v, args, env, false));
  const method = tool.method ?? "GET";
  const init: RequestInit = { method, headers, signal: AbortSignal.timeout(15000) };
  if (method !== "GET" && tool.body) init.body = fill(tool.body, args, env, false);
  try {
    const res = await fetch(url, init);
    const text = (await res.text()).slice(0, MAX_RESPONSE_CHARS);
    return textResult("HTTP " + res.status + "\n" + text, !res.ok);
  } catch (e) {
    return textResult("Request failed: " + (e instanceof Error ? e.message : String(e)), true);
  }
}

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

async function handleRpc(msg: Rpc, env: Env): Promise<object | null> {
  const hasId = msg.id !== undefined && msg.id !== null;
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });

  if (typeof msg.method !== "string") return hasId ? fail(-32600, "Invalid request") : null;
  if (!hasId) return null; // notifications need no response

  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return reply({
        protocolVersion: SUPPORTED_PROTOCOLS.includes(asked) ? asked : SUPPORTED_PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "hatch-mcp", version: "0.1.0" },
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: await listTools(env) });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      return reply(await runTool(name, typeof args === "object" && args ? args : {}, env));
    }
    default:
      return fail(-32601, "Method not found: " + msg.method);
  }
}

async function handleMcp(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") {
    return new Response("Use POST", { status: 405, headers: { Allow: "POST" } });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleRpc(m as Rpc, env)))).filter((x) => x !== null);
    return out.length ? Response.json(out) : new Response(null, { status: 202 });
  }
  const out = await handleRpc(body as Rpc, env);
  return out ? Response.json(out) : new Response(null, { status: 202 });
}

async function mcpAuthorized(req: Request, pathToken: string, env: Env): Promise<boolean> {
  const h = req.headers.get("authorization") ?? "";
  const bearer = /^bearer /i.test(h) ? h.slice(7).trim() : "";
  if (bearer && (await safeEqual(bearer, env.MCP_TOKEN))) return true;
  if (pathToken && (await safeEqual(pathToken, env.MCP_TOKEN))) return true;
  return false;
}

// ---------- admin ----------

function randomNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

function htmlResponse(html: string, nonce: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'nonce-" + nonce + "'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

function jsonResponse(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function makeSession(env: Env): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const sig = toHex(await hmacBytes(env.ADMIN_PASSWORD, "admin-session|" + exp));
  return exp + "." + sig;
}

async function hasSession(req: Request, env: Env): Promise<boolean> {
  const cookie = req.headers.get("cookie") ?? "";
  const m = /(?:^|;\s*)sid=(\d+)\.([0-9a-f]{64})/.exec(cookie);
  if (!m) return false;
  if (Number(m[1]) < Math.floor(Date.now() / 1000)) return false;
  const expected = toHex(await hmacBytes(env.ADMIN_PASSWORD, "admin-session|" + m[1]));
  return safeEqual(m[2], expected);
}

function sameOrigin(req: Request, url: URL): boolean {
  const origin = req.headers.get("origin");
  return origin === null || origin === url.origin;
}

async function handleAdmin(req: Request, url: URL, env: Env): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "");
  const nonce = randomNonce();

  if (path === "/admin" && req.method === "GET") {
    return (await hasSession(req, env)) ? htmlResponse(dashboardPage(nonce), nonce) : htmlResponse(loginPage(nonce), nonce);
  }

  if (path === "/admin/login" && req.method === "POST") {
    if (!sameOrigin(req, url)) return new Response("Forbidden", { status: 403 });
    const ip = req.headers.get("cf-connecting-ip") ?? "local";
    const failKey = "fail:" + ip;
    const fails = Number((await env.STORE.get(failKey)) ?? "0");
    if (fails >= 10) return htmlResponse(loginPage(nonce, "Too many attempts. Try again in 15 minutes."), nonce, 429);
    const form = await req.formData();
    const pw = String(form.get("password") ?? "");
    if (!(await safeEqual(pw, env.ADMIN_PASSWORD))) {
      await env.STORE.put(failKey, String(fails + 1), { expirationTtl: 900 });
      return htmlResponse(loginPage(nonce, "Wrong password."), nonce, 401);
    }
    await env.STORE.delete(failKey);
    const secure = url.protocol === "https:" ? "; Secure" : "";
    return new Response(null, {
      status: 303,
      headers: {
        Location: "/admin",
        "Set-Cookie": "sid=" + (await makeSession(env)) + "; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=" + SESSION_SECONDS + secure,
      },
    });
  }

  if (path === "/admin/logout" && req.method === "POST") {
    return new Response(null, {
      status: 303,
      headers: { Location: "/admin", "Set-Cookie": "sid=; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=0" },
    });
  }

  if (path.startsWith("/admin/api/")) {
    if (!(await hasSession(req, env))) return jsonResponse({ error: "Not logged in" }, 401);
    if (req.method !== "GET") {
      if (!sameOrigin(req, url) || req.headers.get("x-requested-with") !== "admin") {
        return jsonResponse({ error: "Forbidden" }, 403);
      }
    }
    if (path === "/admin/api/config" && req.method === "GET") return jsonResponse(await loadConfig(env));
    if (path === "/admin/api/config" && req.method === "PUT") {
      try {
        const cfg = validateConfig(await req.json());
        await env.STORE.put("config", JSON.stringify(cfg));
        return jsonResponse(cfg);
      } catch (e) {
        return jsonResponse({ error: e instanceof Error ? e.message : "Invalid config" }, 400);
      }
    }
    if (path === "/admin/api/test" && req.method === "POST") {
      try {
        const b = (await req.json()) as { name?: string; args?: Record<string, unknown> };
        return jsonResponse(await runTool(String(b.name ?? ""), b.args ?? {}, env));
      } catch {
        return jsonResponse({ error: "Bad request" }, 400);
      }
    }
  }
  return new Response("Not found", { status: 404 });
}

// ---------- router ----------

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === "/mcp" || path.startsWith("/mcp/")) {
      if (typeof env.MCP_TOKEN !== "string" || env.MCP_TOKEN.length < 16) {
        return new Response("MCP_TOKEN secret is missing or shorter than 16 characters", { status: 503 });
      }
      const pathToken = path.length > 5 ? decodeURIComponent(path.slice(5)) : "";
      if (!(await mcpAuthorized(req, pathToken, env))) {
        return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
      }
      return handleMcp(req, env);
    }

    if (path === "/admin" || path.startsWith("/admin/")) {
      if (typeof env.ADMIN_PASSWORD !== "string" || env.ADMIN_PASSWORD.length < 12) {
        return new Response("ADMIN_PASSWORD secret is missing or shorter than 12 characters", { status: 503 });
      }
      return handleAdmin(req, url, env);
    }

    if (path === "/") return new Response("hatch-mcp is running. Admin: /admin\n", { headers: { "Content-Type": "text/plain" } });
    return new Response("Not found", { status: 404 });
  },
};
