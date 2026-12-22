// Smoke tests that call the Worker directly with an in-memory KV. No network needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

function fakeKv() {
    const m = new Map();
    return {
        get: async (k, type) => (m.has(k) ? (type === "json" ? JSON.parse(m.get(k)) : m.get(k)) : null),
        put: async (k, v) => void m.set(k, v),
        delete: async (k) => void m.delete(k),
        list: async ({ prefix = "" } = {}) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
    };
}

const TOKEN = "test-token-0123456789";
const env = { STORE: fakeKv(), MCP_TOKEN: TOKEN, ADMIN_PASSWORD: "test-password-123" };
const call = (path, init) => worker.fetch(new Request("https://hatch.test" + path, init), env);
const rpc = async (method, params, path = "/mcp/" + TOKEN) => {
    const res = await call(path, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    return (await res.json()).result;
};

test("rejects MCP requests without the right token", async () => {
    assert.equal((await call("/mcp", { method: "POST", body: "{}" })).status, 401);
    assert.equal((await call("/mcp/wrong-token-0123456789", { method: "POST", body: "{}" })).status, 401);
});

test("initializes and lists the built-in tools", async () => {
    assert.equal((await rpc("initialize", { protocolVersion: "2025-06-18" })).serverInfo.name, "hatch-mcp");
    const names = (await rpc("tools/list")).tools.map((t) => t.name);
    assert.equal(names.length, 16);
    assert.ok(names.includes("save_note") && names.includes("fetch_url"));
});

test("saves and reads a note", async () => {
    await rpc("tools/call", { name: "save_note", arguments: { title: "a", content: "hello" } });
    const out = await rpc("tools/call", { name: "read_note", arguments: { title: "a" } });
    assert.equal(out.content[0].text, "hello");
});

test("serves /llm.txt without leaking secrets", async () => {
    const text = await (await call("/llm.txt")).text();
    assert.match(text, /Hatch MCP/);
    assert.ok(!text.includes(TOKEN) && !text.includes(env.ADMIN_PASSWORD));
});

test("protects the admin API", async () => {
    assert.equal((await call("/admin/api/config")).status, 401);
});
