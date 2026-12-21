const STYLE = `
:root{color-scheme:light dark;--bg:#faf9f5;--fg:#1f1e1d;--mut:#6b6a68;--card:#fff;--bd:#e3e0d8;--ac:#c96442;--ok:#2e7d32;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#1f1e1d;--fg:#f0eee6;--mut:#a09e98;--card:#2a2928;--bd:#3d3b39;--ac:#e08a6a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif}
main{max-width:760px;margin:0 auto;padding:16px}
h1{font-size:20px;margin:8px 0 4px}h2{font-size:16px;margin:0 0 8px}
.card{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:14px;margin:12px 0}
label{display:block;font-size:13px;color:var(--mut);margin:10px 0 3px}
input,select,textarea{width:100%;padding:9px;border:1px solid var(--bd);border-radius:8px;background:var(--bg);color:var(--fg);font:inherit}
textarea{min-height:70px;font-family:ui-monospace,monospace;font-size:13px}
button{padding:8px 14px;border:1px solid var(--bd);border-radius:8px;background:var(--card);color:var(--fg);font:inherit;cursor:pointer}
button.primary{background:var(--ac);border-color:var(--ac);color:#fff}button.danger{color:var(--bad)}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.grow{flex:1}
.badge{font-size:11px;padding:2px 8px;border-radius:99px;border:1px solid var(--bd);color:var(--mut)}
.mut{color:var(--mut);font-size:13px}code{font-family:ui-monospace,monospace;font-size:13px;word-break:break-all}
pre{white-space:pre-wrap;word-break:break-word;background:var(--bg);border:1px solid var(--bd);border-radius:8px;padding:10px;font-size:13px}
#toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);background:var(--fg);color:var(--bg);padding:8px 16px;border-radius:8px;display:none}
.err{color:var(--bad);margin:8px 0}

html{-webkit-text-size-adjust:100%}
input,select,textarea,button{font-size:16px;min-height:44px}
input[type=checkbox]{min-height:0;width:20px;height:20px}
main{padding:12px 16px calc(24px + env(safe-area-inset-bottom))}
@media (min-width:640px){main{padding-top:24px}input,select,textarea,button{font-size:15px;min-height:40px}}
@media (max-width:639px){
.row>button,.row>form{flex:1 1 auto}.row.stack>*{flex:1 1 100%}
.card{padding:12px;border-radius:10px}h1{font-size:18px}
#toast{width:calc(100% - 32px);text-align:center}
}
@media (max-width:420px){.row.btns button{flex:1 1 45%}}
.gwrow{align-items:flex-start;padding:8px 0;border-top:1px solid var(--bd)}.gwrow:first-child{border-top:0}.hidden{display:none}.mt8{margin-top:8px}.mt12{margin-top:12px}.mt14{margin-top:14px}.auto{width:auto}.plain{color:inherit;font-size:15px}
`;
function esc(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
export function loginPage(nonce, error = "") {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>hatch-mcp login</title><style nonce="${nonce}">${STYLE}</style></head><body><main>
<h1>Hatch MCP</h1><p class="mut">Admin login</p>
<form class="card" method="post" action="/admin/login">
<label for="pw">Admin password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
${error ? '<div class="err">' + esc(error) + "</div>" : ""}
<div class="mt12"><button class="primary" type="submit">Sign in</button></div>
</form></main></body></html>`;
}
const SCRIPT = `
var $ = function (s) { return document.querySelector(s); };
var cfg = { notes: true, disabled: [], gateway: [], tools: [] };
var editing = -1;
var HDR = { "Content-Type": "application/json", "X-Requested-With": "admin" };

function toast(msg) {
  var t = $("#toast"); t.textContent = msg; t.style.display = "block";
  setTimeout(function () { t.style.display = "none"; }, 2200);
}
function api(path, method, body) {
  return fetch(path, { method: method || "GET", headers: HDR, credentials: "same-origin", body: body ? JSON.stringify(body) : undefined })
    .then(function (r) {
      if (r.status === 401) { location.href = "/admin"; throw new Error("Logged out"); }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.statusText); return j; });
    });
}
function el(tag, props, kids) {
  var n = document.createElement(tag);
  Object.keys(props || {}).forEach(function (k) { if (k === "text") n.textContent = props[k]; else if (k === "cls") n.className = props[k]; else n.setAttribute(k, props[k]); });
  (kids || []).forEach(function (c) { n.appendChild(c); });
  return n;
}
function persist(msg) {
  return api("/admin/api/config", "PUT", cfg).then(function (c) { cfg = c; render(); toast(msg || "Saved"); }).catch(function (e) { alert(e.message); load(); });
}
function load() { return api("/admin/api/config").then(function (c) { cfg = c; render(); }); }

function renderGateway() {
  var box = $("#gw"); box.textContent = "";
  (cfg.gateway || []).forEach(function (g) {
    var cb = el("input", { type: "checkbox", class: "auto" });
    cb.checked = cfg.disabled.indexOf(g.name) < 0;
    cb.onchange = function () {
      var i = cfg.disabled.indexOf(g.name);
      if (cb.checked && i >= 0) cfg.disabled.splice(i, 1);
      if (!cb.checked && i < 0) cfg.disabled.push(g.name);
      persist("Saved");
    };
    var label = el("label", { cls: "row plain gwrow" }, [cb, el("span", { cls: "grow" }, [el("strong", { text: g.name }), el("div", { cls: "mut", text: g.description })])]);
    box.appendChild(label);
  });
}
function render() {
  $("#notes").checked = cfg.notes;
  renderGateway();
  var list = $("#list"); list.textContent = "";
  if (!cfg.tools.length) list.appendChild(el("p", { cls: "mut", text: "No custom tools yet. Add one below." }));
  cfg.tools.forEach(function (t, i) {
    var head = el("div", { cls: "row" }, [el("strong", { cls: "grow", text: t.name }), el("span", { cls: "badge", text: t.type })]);
    var btns = el("div", { cls: "row btns mt8" });
    var b1 = el("button", { text: "Edit" }); b1.onclick = function () { edit(i); };
    var b2 = el("button", { text: "Test" }); b2.onclick = function () { test(t); };
    var b3 = el("button", { cls: "danger", text: "Delete" }); b3.onclick = function () { if (confirm("Delete " + t.name + "?")) { cfg.tools.splice(i, 1); persist("Deleted"); } };
    [b1, b2, b3].forEach(function (b) { btns.appendChild(b); });
    list.appendChild(el("div", { cls: "card" }, [head, el("div", { cls: "mut", text: t.description }), btns]));
  });
}

function parseParams(s) {
  return s.split("\\n").map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
    var p = l.split("|").map(function (x) { return x.trim(); });
    return { name: p[0], description: p[1] || "", required: (p[2] || "required").toLowerCase() !== "optional" };
  });
}
function parseHeaders(s) {
  var h = {};
  s.split("\\n").forEach(function (l) { var i = l.indexOf(":"); if (i > 0) h[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  return h;
}
function showType() { var http = $("#type").value === "http"; $("#httpbox").style.display = http ? "block" : "none"; $("#textbox").style.display = http ? "none" : "block"; }
function clearForm() {
  editing = -1; $("#formtitle").textContent = "Add a tool";
  ["name", "desc", "text", "url", "headers", "body", "params"].forEach(function (id) { $("#" + id).value = ""; });
  $("#type").value = "text"; $("#method").value = "GET"; showType();
}
function edit(i) {
  var t = cfg.tools[i]; editing = i; $("#formtitle").textContent = "Edit " + t.name;
  $("#name").value = t.name; $("#desc").value = t.description; $("#type").value = t.type;
  $("#params").value = t.params.map(function (p) { return p.name + " | " + p.description + " | " + (p.required ? "required" : "optional"); }).join("\\n");
  $("#text").value = t.text || ""; $("#method").value = t.method || "GET"; $("#url").value = t.url || "";
  $("#headers").value = Object.keys(t.headers || {}).map(function (k) { return k + ": " + t.headers[k]; }).join("\\n");
  $("#body").value = t.body || ""; showType(); window.scrollTo(0, document.body.scrollHeight);
}
function saveTool() {
  var t = { name: $("#name").value.trim(), description: $("#desc").value.trim(), type: $("#type").value, params: parseParams($("#params").value) };
  if (t.type === "text") t.text = $("#text").value;
  else { t.method = $("#method").value; t.url = $("#url").value.trim(); t.headers = parseHeaders($("#headers").value); t.body = $("#body").value; }
  if (editing >= 0) cfg.tools[editing] = t; else cfg.tools.push(t);
  persist("Tool saved").then(clearForm);
}
function test(t) {
  var args = {};
  t.params.forEach(function (p) { var v = prompt("Value for " + p.name + (p.description ? " (" + p.description + ")" : "") + ":", ""); if (v === null) return; args[p.name] = v; });
  api("/admin/api/test", "POST", { name: t.name, args: args }).then(function (r) {
    $("#result").textContent = r.content.map(function (c) { return c.text; }).join("\\n"); $("#resultcard").style.display = "block";
  }).catch(function (e) { alert(e.message); });
}

$("#type").onchange = showType;
$("#save").onclick = saveTool;
$("#clear").onclick = clearForm;
$("#notes").onchange = function () { cfg.notes = $("#notes").checked; persist("Saved"); };
$("#url0").textContent = location.origin + "/mcp";
$("#url1").textContent = location.origin + "/mcp/YOUR_MCP_TOKEN";
showType(); load();
`;
export function dashboardPage(nonce) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>hatch-mcp admin</title><style nonce="${nonce}">${STYLE}</style></head><body><main>
<div class="row"><h1 class="grow">Hatch MCP</h1>
<form method="post" action="/admin/logout"><button type="submit">Log out</button></form></div>

<div class="card"><h2>Connect to Claude</h2>
<p class="mut">Add a custom connector in Claude.ai (Settings &rarr; Connectors). Use either URL:</p>
<p><code id="url0"></code><br><span class="mut">Send your MCP_TOKEN as header <code>Authorization: Bearer &lt;token&gt;</code>, or</span></p>
<p><code id="url1"></code><br><span class="mut">put the token in the path (works anywhere that only takes a URL).</span></p></div>

<div class="card"><h2>Built-in notes tools</h2>
<label class="row plain"><input id="notes" type="checkbox" class="auto"> save_note, list_notes, read_note, delete_note</label></div>

<div class="card"><h2>Built-in web and GitHub tools</h2>
<p class="mut">Tick the ones Claude may use. GitHub tools also need a <code>GITHUB_TOKEN</code> Worker secret.</p><div id="gw"></div></div>

<h2>Your tools</h2><div id="list"></div>
<div class="card hidden" id="resultcard"><h2>Test result</h2><pre id="result"></pre></div>

<div class="card"><h2 id="formtitle">Add a tool</h2>
<label>Name (letters, digits, _ -)</label><input id="name" maxlength="64" placeholder="get_weather">
<label>Description (what Claude reads to decide when to use it)</label><input id="desc" maxlength="1000">
<label>Type</label><select id="type"><option value="text">Text / prompt (returns fixed text)</option><option value="http">HTTP request (calls an API)</option></select>
<label>Parameters, one per line: name | description | required or optional</label>
<textarea id="params" placeholder="city | City name | required"></textarea>
<div id="textbox"><label>Text to return (use {{param}} placeholders)</label><textarea id="text"></textarea></div>
<div id="httpbox">
<label>Method</label><select id="method"><option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option><option>DELETE</option></select>
<label>URL (https only; {{param}} is URL-encoded)</label><input id="url" placeholder="https://api.example.com/weather?q={{city}}">
<label>Headers, one per line: Name: value (use {{secret.NAME}} for a Worker secret named SECRET_NAME)</label>
<textarea id="headers" placeholder="Authorization: Bearer {{secret.WEATHER_KEY}}"></textarea>
<label>Body (non-GET only)</label><textarea id="body"></textarea></div>
<div class="row btns mt14"><button class="primary" id="save">Save tool</button><button id="clear">Clear</button></div></div>
<p class="mut">Secrets for HTTP tools are set with <code>npx wrangler secret put SECRET_NAME</code>, never typed here.</p>
</main><div id="toast"></div><script nonce="${nonce}">${SCRIPT}</script></body></html>`;
}
