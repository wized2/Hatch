import { dashboardPage, loginPage } from "./admin.js";
import { GATEWAY_TOOLS, GATEWAY_NAMES } from "./gateway.js";
import { llmText } from "./llm.js";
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
async function hmacBytes(key, data) {
    const k = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", k, encoder.encode(data)));
}
function toHex(b) {
    return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
/** Constant-time string comparison (compares HMACs so length does not leak). */
async function safeEqual(a, b) {
    const [x, y] = await Promise.all([hmacBytes("cmp", a), hmacBytes("cmp", b)]);
    let diff = 0;
    for (let i = 0; i < x.length; i++)
        diff |= x[i] ^ y[i];
    return diff === 0;
}
// ---------- config ----------
async function loadConfig(env) {
    const raw = (await env.STORE.get("config", "json"));
    return {
        notes: raw?.notes ?? true,
        disabled: Array.isArray(raw?.disabled) ? raw.disabled.filter((n) => GATEWAY_NAMES.includes(n)) : [],
        tools: Array.isArray(raw?.tools) ? raw.tools : [],
    };
}
function validateConfig(input) {
    if (typeof input !== "object" || input === null)
        throw new Error("Config must be an object");
    const c = input;
    if (!Array.isArray(c.tools))
        throw new Error("tools must be an array");
    if (c.tools.length > MAX_TOOLS)
        throw new Error("Too many tools (max " + MAX_TOOLS + ")");
    const seen = new Set([...BUILTIN_NOTE_TOOLS, ...GATEWAY_NAMES]);
    const tools = [];
    for (const t of c.tools) {
        const name = String(t?.name ?? "");
        if (!NAME_RE.test(name))
            throw new Error("Invalid tool name '" + name + "' (letters, digits, _ and - only, max 64)");
        if (seen.has(name))
            throw new Error("Duplicate or reserved tool name '" + name + "'");
        seen.add(name);
        const description = String(t.description ?? "").slice(0, 1000);
        if (!description)
            throw new Error("Tool '" + name + "' needs a description");
        if (t.type !== "text" && t.type !== "http")
            throw new Error("Tool '" + name + "' has an invalid type");
        const params = [];
        const pseen = new Set();
        for (const p of Array.isArray(t.params) ? t.params : []) {
            const pn = String(p?.name ?? "");
            if (!PARAM_RE.test(pn))
                throw new Error("Invalid parameter name '" + pn + "' in tool '" + name + "'");
            if (pseen.has(pn))
                throw new Error("Duplicate parameter '" + pn + "' in tool '" + name + "'");
            pseen.add(pn);
            params.push({ name: pn, description: String(p.description ?? "").slice(0, 300), required: p.required !== false });
        }
        const tool = { name, description, type: t.type, params };
        if (t.type === "text") {
            tool.text = String(t.text ?? "").slice(0, 20000);
        }
        else {
            const method = String(t.method ?? "GET").toUpperCase();
            if (!METHODS.includes(method))
                throw new Error("Invalid method in tool '" + name + "'");
            const url = String(t.url ?? "");
            if (!/^https:\/\//i.test(url))
                throw new Error("Tool '" + name + "' URL must start with https://");
            const headers = {};
            if (t.headers && typeof t.headers === "object") {
                for (const [k, v] of Object.entries(t.headers)) {
                    if (!/^[A-Za-z0-9-]{1,64}$/.test(k))
                        throw new Error("Invalid header name '" + k + "'");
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
    const disabled = Array.isArray(c.disabled) ? [...new Set(c.disabled.map(String))].filter((n) => GATEWAY_NAMES.includes(n)) : [];
    return { notes: c.notes !== false, disabled, tools };
}
// ---------- MCP ----------
function schemaFor(params) {
    const properties = {};
    for (const p of params)
        properties[p.name] = { type: "string", description: p.description };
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
async function listTools(env) {
    const cfg = await loadConfig(env);
    const custom = cfg.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: schemaFor(t.params) }));
    const gateway = GATEWAY_TOOLS.filter((t) => !cfg.disabled.includes(t.name)).map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
    return [...(cfg.notes ? NOTE_TOOLS : []), ...gateway, ...custom];
}
function fill(tpl, args, env, encode) {
    return tpl.replace(/\{\{\s*(secret\.)?([A-Za-z0-9_]+)\s*\}\}/g, (_m, isSecret, name) => {
        if (isSecret) {
            const v = env["SECRET_" + name];
            return typeof v === "string" ? v : "";
        }
        const v = args[name];
        const s = v === undefined || v === null ? "" : String(v);
        return encode ? encodeURIComponent(s) : s;
    });
}
/** Remove the MCP token and GitHub token from anything a built-in tool returns. */
function redactResult(result, env) {
    const secrets = [env.MCP_TOKEN, env.GITHUB_TOKEN].filter((x) => typeof x === "string" && x.length >= 8);
    if (!secrets.length || !result || !Array.isArray(result.content))
        return result;
    for (const c of result.content) {
        if (typeof c.text === "string")
            for (const sec of secrets)
                c.text = c.text.split(sec).join("[REDACTED]");
    }
    return result;
}
function textResult(text, isError = false) {
    return isError ? { content: [{ type: "text", text }], isError: true } : { content: [{ type: "text", text }] };
}
async function callNoteTool(name, args, env) {
    const title = String(args.title ?? "").trim().slice(0, 100);
    if (name === "list_notes") {
        const list = await env.STORE.list({ prefix: "note:" });
        const titles = list.keys.map((k) => k.name.slice(5));
        return textResult(titles.length ? titles.join("\n") : "(no notes yet)");
    }
    if (!title)
        return textResult("title is required", true);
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
export async function runTool(name, args, env) {
    const cfg = await loadConfig(env);
    if (cfg.notes && BUILTIN_NOTE_TOOLS.includes(name))
        return callNoteTool(name, args, env);
    const gw = GATEWAY_TOOLS.find((t) => t.name === name);
    if (gw) {
        if (cfg.disabled.includes(name))
            return textResult("Tool is disabled: " + name, true);
        return redactResult(await gw.run(args, env), env);
    }
    const tool = cfg.tools.find((t) => t.name === name);
    if (!tool)
        return textResult("Unknown tool: " + name, true);
    for (const p of tool.params) {
        if (p.required && (args[p.name] === undefined || args[p.name] === null || args[p.name] === "")) {
            return textResult("Missing required argument: " + p.name, true);
        }
    }
    if (tool.type === "text")
        return textResult(fill(tool.text ?? "", args, env, false));
    const url = fill(tool.url ?? "", args, env, true);
    if (!/^https:\/\//i.test(url))
        return textResult("Tool URL must be https", true);
    const headers = new Headers();
    for (const [k, v] of Object.entries(tool.headers ?? {}))
        headers.set(k, fill(v, args, env, false));
    const method = tool.method ?? "GET";
    const init = { method, headers, signal: AbortSignal.timeout(15000) };
    if (method !== "GET" && tool.body)
        init.body = fill(tool.body, args, env, false);
    try {
        const res = await fetch(url, init);
        const text = (await res.text()).slice(0, MAX_RESPONSE_CHARS);
        return textResult("HTTP " + res.status + "\n" + text, !res.ok);
    }
    catch (e) {
        return textResult("Request failed: " + (e instanceof Error ? e.message : String(e)), true);
    }
}
async function handleRpc(msg, env) {
    const hasId = msg.id !== undefined && msg.id !== null;
    const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
    const fail = (code, message) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
    if (typeof msg.method !== "string")
        return hasId ? fail(-32600, "Invalid request") : null;
    if (!hasId)
        return null; // notifications need no response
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
            const args = (msg.params?.arguments ?? {});
            return reply(await runTool(name, typeof args === "object" && args ? args : {}, env));
        }
        default:
            return fail(-32601, "Method not found: " + msg.method);
    }
}
async function handleMcp(req, env) {
    if (req.method !== "POST") {
        return new Response("Use POST", { status: 405, headers: { Allow: "POST" } });
    }
    let body;
    try {
        body = await req.json();
    }
    catch {
        return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
    }
    if (Array.isArray(body)) {
        const out = (await Promise.all(body.map((m) => handleRpc(m, env)))).filter((x) => x !== null);
        return out.length ? Response.json(out) : new Response(null, { status: 202 });
    }
    const out = await handleRpc(body, env);
    return out ? Response.json(out) : new Response(null, { status: 202 });
}
async function mcpAuthorized(req, pathToken, env) {
    const h = req.headers.get("authorization") ?? "";
    const bearer = /^bearer /i.test(h) ? h.slice(7).trim() : "";
    if (bearer && (await safeEqual(bearer, env.MCP_TOKEN)))
        return true;
    if (pathToken && (await safeEqual(pathToken, env.MCP_TOKEN)))
        return true;
    return false;
}
// ---------- admin ----------
function randomNonce() {
    return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}
function htmlResponse(html, nonce, status = 200) {
    return new Response(html, {
        status,
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Frame-Options": "DENY",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "same-origin",
            "Content-Security-Policy": "default-src 'none'; script-src 'nonce-" + nonce + "'; style-src 'nonce-" + nonce + "'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        },
    });
}
function jsonResponse(data, status = 200) {
    return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
async function makeSession(env) {
    const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
    const sig = toHex(await hmacBytes(env.ADMIN_PASSWORD, "admin-session|" + exp));
    return exp + "." + sig;
}
async function hasSession(req, env) {
    const cookie = req.headers.get("cookie") ?? "";
    const m = /(?:^|;\s*)sid=(\d+)\.([0-9a-f]{64})/.exec(cookie);
    if (!m)
        return false;
    if (Number(m[1]) < Math.floor(Date.now() / 1000))
        return false;
    const expected = toHex(await hmacBytes(env.ADMIN_PASSWORD, "admin-session|" + m[1]));
    return safeEqual(m[2], expected);
}
function sameOrigin(req, url) {
    const origin = req.headers.get("origin");
    return origin === null || origin === url.origin;
}
async function handleAdmin(req, url, env) {
    const path = url.pathname.replace(/\/+$/, "");
    const nonce = randomNonce();
    if (path === "/admin" && req.method === "GET") {
        return (await hasSession(req, env)) ? htmlResponse(dashboardPage(nonce), nonce) : htmlResponse(loginPage(nonce), nonce);
    }
    if (path === "/admin/login" && req.method === "POST") {
        if (!sameOrigin(req, url))
            return new Response("Forbidden", { status: 403 });
        const ip = req.headers.get("cf-connecting-ip") ?? "local";
        const failKey = "fail:" + ip;
        const fails = Number((await env.STORE.get(failKey)) ?? "0");
        if (fails >= 10)
            return htmlResponse(loginPage(nonce, "Too many attempts. Try again in 15 minutes."), nonce, 429);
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
        if (!(await hasSession(req, env)))
            return jsonResponse({ error: "Not logged in" }, 401);
        if (req.method !== "GET") {
            if (!sameOrigin(req, url) || req.headers.get("x-requested-with") !== "admin") {
                return jsonResponse({ error: "Forbidden" }, 403);
            }
        }
        if (path === "/admin/api/status" && req.method === "GET") {
            return jsonResponse({
                mcpTokenSet: typeof env.MCP_TOKEN === "string" && env.MCP_TOKEN.length >= 16,
                githubToken: typeof env.GITHUB_TOKEN === "string" && env.GITHUB_TOKEN.length > 0,
                secrets: Object.keys(env).filter((k) => k.startsWith("SECRET_") && typeof env[k] === "string").map((k) => k.slice(7)),
            });
        }
        if (path === "/admin/api/config" && req.method === "GET")
            return jsonResponse({ ...(await loadConfig(env)), gateway: GATEWAY_TOOLS.map((t) => ({ name: t.name, description: t.description })) });
        if (path === "/admin/api/config" && req.method === "PUT") {
            try {
                const cfg = validateConfig(await req.json());
                await env.STORE.put("config", JSON.stringify(cfg));
                return jsonResponse({ ...cfg, gateway: GATEWAY_TOOLS.map((t) => ({ name: t.name, description: t.description })) });
            }
            catch (e) {
                return jsonResponse({ error: e instanceof Error ? e.message : "Invalid config" }, 400);
            }
        }
        if (path === "/admin/api/test" && req.method === "POST") {
            try {
                const b = (await req.json());
                return jsonResponse(await runTool(String(b.name ?? ""), b.args ?? {}, env));
            }
            catch {
                return jsonResponse({ error: "Bad request" }, 400);
            }
        }
    }
    return new Response("Not found", { status: 404 });
}
// ---------- router ----------
export default {
    async fetch(req, env) {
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
        if (path === "/llm.txt" && (req.method === "GET" || req.method === "HEAD")) {
            return new Response(req.method === "HEAD" ? null : llmText(url.origin, [...BUILTIN_NOTE_TOOLS, ...GATEWAY_NAMES]), {
                headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" },
            });
        }
        if (path === "/")
            return new Response("hatch-mcp is running. Admin: /admin\n", { headers: { "Content-Type": "text/plain" } });
        return new Response("Not found", { status: 404 });
    },
};
