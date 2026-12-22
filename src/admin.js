const STYLE = `
:root{color-scheme:light;--bg:#f6f5f1;--surface:#ffffff;--soft:#f0eee8;--fg:#1d1c1a;--mut:#6a6862;--bd:#e4e1d9;--ac:#c4583a;--ac-fg:#ffffff;--ok:#1f7a3d;--bad:#b3261e;--warn:#9a6700;--shadow:0 1px 2px rgba(0,0,0,.05)}
:root[data-theme="dark"]{color-scheme:dark;--bg:#171615;--surface:#222120;--soft:#2b2a28;--fg:#f0eee6;--mut:#a3a098;--bd:#38362f;--ac:#e0795a;--ac-fg:#1a0f0b;--ok:#5cc07c;--bad:#f08a80;--warn:#e3b341;--shadow:none}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;--bg:#171615;--surface:#222120;--soft:#2b2a28;--fg:#f0eee6;--mut:#a3a098;--bd:#38362f;--ac:#e0795a;--ac-fg:#1a0f0b;--ok:#5cc07c;--bad:#f08a80;--warn:#e3b341;--shadow:none}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;padding-bottom:calc(76px + env(safe-area-inset-bottom))}
.wrap{max-width:820px;margin:0 auto;padding:0 16px}
h1,h2,h3{margin:0;line-height:1.25}
h2{font-size:18px}h3{font-size:15px}
p{margin:6px 0}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;word-break:break-all}
.mut{color:var(--mut);font-size:13px}
.hidden{display:none!important}
.easy{background:var(--soft);border:1px solid var(--bd);border-radius:12px;padding:14px;margin:12px 0 18px}
.linkbtn{border:0;background:none;color:var(--ac);text-decoration:underline;padding:0;min-height:0;font-size:13px}.linkbtn:hover{background:none}
.mt8{margin-top:8px}.mt10{margin-top:10px}.mt16{margin-top:16px}.mt18{margin-top:18px}
.grow{flex:1;min-width:0}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.top{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--bd)}
.topin{display:flex;align-items:center;gap:10px;height:56px}
.brand{display:flex;align-items:center;gap:10px;font-weight:650;font-size:17px}
.logo{width:30px;height:30px;border-radius:9px;background:var(--ac);color:var(--ac-fg);display:grid;place-items:center;font-weight:700}
svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.tabs{position:fixed;left:0;right:0;bottom:0;z-index:6;display:flex;background:var(--surface);border-top:1px solid var(--bd);padding-bottom:env(safe-area-inset-bottom)}
.tabs button{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:9px 4px 8px;border:0;border-radius:0;background:none;color:var(--mut);font-size:12px;min-height:56px}
.tabs button[aria-selected="true"]{color:var(--ac)}
main.wrap{padding-top:18px;padding-bottom:24px}
input[type=checkbox]{accent-color:var(--ac)}
.tabs button span{white-space:nowrap}
.card{background:var(--surface);border:1px solid var(--bd);border-radius:14px;padding:16px;margin:0 0 14px;box-shadow:var(--shadow)}
.card>h2,.card>h3{margin-bottom:4px}
.sec{display:flex;align-items:center;gap:10px;margin:4px 0 12px}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:14px}
.stat{background:var(--surface);border:1px solid var(--bd);border-radius:14px;padding:12px;box-shadow:var(--shadow)}
.stat b{display:block;font-size:26px;line-height:1.1}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.chip{font-size:12px;padding:3px 10px;border-radius:99px;border:1px solid var(--bd);background:var(--soft);color:var(--mut)}
.chip.ok{color:var(--ok);border-color:currentColor;background:none}
.chip.warn{color:var(--warn);border-color:currentColor;background:none}
.chip.bad{color:var(--bad);border-color:currentColor;background:none}
label.f{display:block;font-size:13px;color:var(--mut);margin:12px 0 4px}
input[type=text],input[type=search],input[type=password],select,textarea{width:100%;padding:10px 12px;border:1px solid var(--bd);border-radius:10px;background:var(--bg);color:var(--fg);font:inherit;font-size:16px;min-height:44px}
input:focus,select:focus,textarea:focus,button:focus-visible{outline:2px solid var(--ac);outline-offset:1px}
textarea{min-height:84px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;resize:vertical}
button{font:inherit;font-size:15px;min-height:44px;padding:8px 16px;border:1px solid var(--bd);border-radius:10px;background:var(--surface);color:var(--fg);cursor:pointer}
button:hover{background:var(--soft)}
button.primary{background:var(--ac);border-color:var(--ac);color:var(--ac-fg);font-weight:600}
button.primary:hover{filter:brightness(1.06);background:var(--ac)}
button.danger{color:var(--bad)}
button.small{min-height:36px;padding:4px 12px;font-size:14px}
.url{display:flex;gap:8px;align-items:center;background:var(--soft);border:1px solid var(--bd);border-radius:10px;padding:6px 6px 6px 12px;margin:6px 0 2px}
.url code{flex:1;min-width:0}
.seg{display:inline-flex;border:1px solid var(--bd);border-radius:10px;overflow:hidden}
.seg button{border:0;border-radius:0;min-height:40px}
.seg button[aria-pressed="true"]{background:var(--ac);color:var(--ac-fg);font-weight:600}
.item{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid var(--bd)}
.item:first-child{border-top:0}
.switch{appearance:none;-webkit-appearance:none;flex:none;width:46px;height:28px;border-radius:99px;background:var(--bd);position:relative;cursor:pointer;transition:background .15s;margin:2px 0 0;border:0}
.switch::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .15s;box-shadow:0 1px 2px rgba(0,0,0,.3)}
.switch:checked{background:var(--ac)}
.switch:checked::after{transform:translateX(18px)}
.tool{border:1px solid var(--bd);border-radius:12px;padding:12px;margin-bottom:10px;background:var(--surface)}
.tool .name{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:650;font-size:15px;word-break:break-all}
.prow{display:grid;grid-template-columns:1fr 1.6fr auto auto;gap:8px;align-items:center;margin-bottom:8px}
.prow label{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--mut);white-space:nowrap}
.prow input[type=checkbox]{width:20px;height:20px}
pre{white-space:pre-wrap;word-break:break-word;background:var(--soft);border:1px solid var(--bd);border-radius:10px;padding:10px;font-size:13px;max-height:320px;overflow:auto;margin:10px 0 0}
.empty{text-align:center;color:var(--mut);padding:26px 10px}
.steps{margin:8px 0 0;padding-left:20px}.steps li{margin:4px 0}
.err{color:var(--bad);margin:10px 0 0}
#toast{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);background:var(--fg);color:var(--bg);padding:9px 18px;border-radius:10px;font-size:14px;z-index:20;max-width:calc(100% - 32px)}
.login{max-width:380px;margin:12vh auto 0;padding:0 16px}
.login .card{padding:22px}
@media (max-width:560px){
.prow{grid-template-columns:1fr 1fr}
.prow .req{grid-column:1}.prow .rm{grid-column:2;justify-self:end}
.stats{gap:8px}.stat b{font-size:22px}
.btns>button{flex:1 1 auto}
}
@media (min-width:720px){
body{padding-bottom:24px}
.tabs{position:static;border:0;background:none;padding:0;gap:4px;flex:none}
.tabs button{flex-direction:row;gap:8px;padding:8px 14px;min-height:40px;font-size:14px;border-radius:10px}
.tabs button[aria-selected="true"]{background:var(--soft)}
.topin{height:64px}
.topin .tabs{margin-left:18px}
#toast{bottom:24px}
}
`;
function esc(s) {
    return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function themeBoot(nonce) {
    return `<script nonce="${nonce}">try{var t=localStorage.getItem("hatch-theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}</script>`;
}
export function loginPage(nonce, error = "") {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Hatch MCP login</title>${themeBoot(nonce)}<style nonce="${nonce}">${STYLE}</style></head><body><div class="login">
<div class="brand"><span class="logo">H</span> Hatch MCP</div>
<form class="card mt18" method="post" action="/admin/login">
<h2>Sign in</h2><p class="mut">Enter your admin password to manage your tools.</p>
<label class="f" for="pw">Admin password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
${error ? '<div class="err">' + esc(error) + "</div>" : ""}
<div class="row mt16"><button class="primary grow" type="submit">Sign in</button></div>
</form></div></body></html>`;
}
const SCRIPT = `
var NL = String.fromCharCode(10);
var HDR = { "Content-Type": "application/json", "X-Requested-With": "admin" };
var cfg = { notes: true, disabled: [], gateway: [], tools: [] };
var info = { githubToken: false, mcpTokenSet: true, secrets: [] };
var editing = -1;
var $ = function (s) { return document.querySelector(s); };

function h(tag, attrs, kids) {
  var n = document.createElement(tag);
  Object.keys(attrs || {}).forEach(function (k) {
    var v = attrs[k];
    if (k === "text") n.textContent = v;
    else if (k === "cls") n.className = v;
    else if (k.slice(0, 2) === "on") n[k] = v;
    else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v);
  });
  (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
  return n;
}
function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
function toast(msg) {
  var t = $("#toast"); t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.add("hidden"); }, 2200);
}
function api(path, method, body) {
  return fetch(path, { method: method || "GET", headers: HDR, credentials: "same-origin", body: body ? JSON.stringify(body) : undefined })
    .then(function (r) {
      if (r.status === 401) { location.href = "/admin"; throw new Error("Logged out"); }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.statusText); return j; });
    });
}
function body() { return { notes: cfg.notes, disabled: cfg.disabled, tools: cfg.tools }; }
function persist(msg) {
  persist.err = "";
  return api("/admin/api/config", "PUT", body()).then(function (c) { cfg = c; render(); toast(msg || "Saved"); return true; })
    .catch(function (e) { persist.err = e.message; toast(e.message); return load().then(function () { return false; }); });
}
function load() {
  return Promise.all([api("/admin/api/config"), api("/admin/api/status")]).then(function (r) { cfg = r[0]; info = r[1]; render(); });
}
function copy(text) {
  var done = function () { toast("Copied"); };
  if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, fallback); } else fallback();
  function fallback() {
    var t = h("textarea", {}); t.value = text; document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); done(); } catch (e) { toast("Copy failed"); }
    document.body.removeChild(t);
  }
}
function chip(kind, text) { return h("span", { cls: "chip " + kind, text: text }); }

/* ---------- tabs ---------- */
var TABS = ["dashboard", "tools", "builtin", "settings"];
function show(tab) {
  if (TABS.indexOf(tab) < 0) tab = "dashboard";
  TABS.forEach(function (t) {
    $("#p-" + t).classList.toggle("hidden", t !== tab);
    document.querySelectorAll('[data-tab="' + t + '"]').forEach(function (b) { b.setAttribute("aria-selected", t === tab ? "true" : "false"); });
  });
  if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
  window.scrollTo(0, 0);
}

/* ---------- theme ---------- */
function getTheme() { try { return localStorage.getItem("hatch-theme") || "auto"; } catch (e) { return "auto"; } }
function setTheme(t) {
  try { if (t === "auto") localStorage.removeItem("hatch-theme"); else localStorage.setItem("hatch-theme", t); } catch (e) {}
  if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t);
  renderSettings();
}
function isDark() {
  var t = document.documentElement.getAttribute("data-theme");
  return t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/* ---------- dashboard ---------- */
function enabledBuiltin() { return (cfg.gateway || []).filter(function (g) { return cfg.disabled.indexOf(g.name) < 0; }).length; }
function renderDashboard() {
  var on = enabledBuiltin(), custom = cfg.tools.length, notes = cfg.notes ? 4 : 0;
  var st = clear($("#stats"));
  [[on + notes + custom, "Tools Claude can use"], [custom, "Your custom tools"], [on + "/" + (cfg.gateway || []).length, "Built-in enabled"]].forEach(function (x) {
    st.appendChild(h("div", { cls: "stat" }, [h("b", { text: String(x[0]) }), h("span", { cls: "mut", text: x[1] })]));
  });
  var c = clear($("#health"));
  c.appendChild(chip(info.mcpTokenSet ? "ok" : "bad", info.mcpTokenSet ? "MCP token set" : "MCP token missing"));
  c.appendChild(chip(info.githubToken ? "ok" : "warn", info.githubToken ? "GitHub token set" : "GitHub token not set"));
  c.appendChild(chip(cfg.notes ? "ok" : "", cfg.notes ? "Notes tools on" : "Notes tools off"));
  var u = clear($("#urls"));
  [["Endpoint (send the token as a Bearer header)", location.origin + "/mcp"], ["Endpoint with the token in the path", location.origin + "/mcp/YOUR_MCP_TOKEN"]].forEach(function (x) {
    u.appendChild(h("div", { cls: "mut", text: x[0] }));
    u.appendChild(h("div", { cls: "url" }, [h("code", { text: x[1] }), h("button", { cls: "small", text: "Copy", onclick: function () { copy(x[1]); } })]));
  });
}

/* ---------- tools ---------- */
function renderTools() {
  var list = clear($("#toollist"));
  if (!cfg.tools.length) list.appendChild(h("div", { cls: "empty", text: "No custom tools yet. Tap Add tool to create your first one." }));
  cfg.tools.forEach(function (t, i) {
    var chips = h("div", { cls: "chips" });
    t.params.forEach(function (p) { chips.appendChild(chip("", p.name + (p.required ? "" : "?"))); });
    var test = h("div", { cls: "hidden" });
    var card = h("div", { cls: "tool" }, [
      h("div", { cls: "row" }, [h("span", { cls: "name grow", text: t.name }), chip("", t.type === "http" ? "HTTP" : "Text")]),
      h("div", { cls: "mut", text: t.description }),
      t.params.length ? chips : null,
      h("div", { cls: "row btns mt10" }, [
        h("button", { cls: "small", text: "Test", onclick: function () { toggleTest(test, t); } }),
        h("button", { cls: "small", text: "Edit", onclick: function () { openForm(i); } }),
        h("button", { cls: "small danger", text: "Delete", onclick: function () { if (confirm("Delete " + t.name + "?")) { cfg.tools.splice(i, 1); persist("Deleted"); } } })
      ]),
      test
    ]);
    list.appendChild(card);
  });
}
function toggleTest(box, t) {
  if (!box.classList.contains("hidden")) { box.classList.add("hidden"); return; }
  clear(box).classList.remove("hidden");
  var inputs = {};
  t.params.forEach(function (p) {
    var inp = h("input", { type: "text", placeholder: p.description || p.name });
    inputs[p.name] = inp;
    box.appendChild(h("label", { cls: "f", text: p.name + (p.required ? "" : " (optional)") })); box.appendChild(inp);
  });
  var out = h("pre", { cls: "hidden" });
  box.appendChild(h("div", { cls: "row" }, [h("button", { cls: "primary small", text: "Run test", onclick: function () {
    var args = {}; Object.keys(inputs).forEach(function (k) { if (inputs[k].value !== "") args[k] = inputs[k].value; });
    out.classList.remove("hidden"); out.textContent = "Running...";
    api("/admin/api/test", "POST", { name: t.name, args: args }).then(function (r) {
      out.textContent = r.content.map(function (c) { return c.text; }).join(NL);
    }).catch(function (e) { out.textContent = e.message; });
  } })]));
  box.appendChild(out);
}
function paramRow(p) {
  p = p || { name: "", description: "", required: true };
  var row = h("div", { cls: "prow" }, [
    h("input", { type: "text", placeholder: "name", value: p.name, "data-k": "name", maxlength: "40", autocapitalize: "off" }),
    h("input", { type: "text", placeholder: "description", value: p.description, "data-k": "description", maxlength: "300" }),
    h("label", { cls: "req" }, [h("input", { type: "checkbox", "data-k": "required", checked: p.required ? "checked" : null }), "Required"]),
    h("button", { cls: "small danger rm", text: "Remove", type: "button", onclick: function () { row.remove(); } })
  ]);
  row.querySelector('[data-k="required"]').checked = !!p.required;
  return row;
}
function readParams() {
  return Array.prototype.map.call(document.querySelectorAll("#paramrows .prow"), function (r) {
    return { name: r.querySelector('[data-k="name"]').value.trim(), description: r.querySelector('[data-k="description"]').value.trim(), required: r.querySelector('[data-k="required"]').checked };
  }).filter(function (p) { return p.name; });
}
function setType(t) {
  $("#type").value = t;
  document.querySelectorAll("#typeseg button").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === t ? "true" : "false"); });
  $("#textbox").classList.toggle("hidden", t !== "text");
  $("#httpbox").classList.toggle("hidden", t !== "http");
}
function openForm(i) {
  editing = i;
  var t = i >= 0 ? cfg.tools[i] : { name: "", description: "", type: "text", params: [], text: "", method: "GET", url: "", headers: {}, body: "" };
  $("#formtitle").textContent = i >= 0 ? "Edit " + t.name : "Add a tool";
  $("#name").value = t.name; $("#desc").value = t.description; $("#text").value = t.text || "";
  $("#method").value = t.method || "GET"; $("#url").value = t.url || ""; $("#body").value = t.body || "";
  $("#headers").value = Object.keys(t.headers || {}).map(function (k) { return k + ": " + t.headers[k]; }).join(NL);
  var rows = clear($("#paramrows")); t.params.forEach(function (p) { rows.appendChild(paramRow(p)); });
  setType(t.type);
  $("#easybox").classList.toggle("hidden", i >= 0);
  $("#jsonerr").classList.add("hidden");
  $("#formcard").classList.remove("hidden"); $("#addbtn").classList.add("hidden");
  $("#formcard").scrollIntoView({ behavior: "smooth", block: "start" });
}
function closeForm() { editing = -1; $("#formcard").classList.add("hidden"); $("#addbtn").classList.remove("hidden"); }
function saveTool() {
  var t = { name: $("#name").value.trim(), description: $("#desc").value.trim(), type: $("#type").value, params: readParams() };
  if (t.type === "text") t.text = $("#text").value;
  else {
    t.method = $("#method").value; t.url = $("#url").value.trim(); t.body = $("#body").value; t.headers = {};
    $("#headers").value.split(NL).forEach(function (l) { var i = l.indexOf(":"); if (i > 0) t.headers[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  }
  var prev = cfg.tools.slice();
  if (editing >= 0) cfg.tools[editing] = t; else cfg.tools.push(t);
  persist("Tool saved").then(function (ok) { if (ok) closeForm(); else cfg.tools = prev; });
}

/* ---------- add from JSON ---------- */
function extractJson(text) {
  var t = String(text || "").trim();
  if (!t) throw new Error("Paste the JSON first.");
  try { return JSON.parse(t); } catch (e) {}
  var f = String.fromCharCode(96, 96, 96), a = t.indexOf(f);
  if (a >= 0) {
    var s = t.indexOf(NL, a), b = t.indexOf(f, s + 1);
    if (s > 0 && b > s) { try { return JSON.parse(t.slice(s + 1, b).trim()); } catch (e) {} }
  }
  var o = t.indexOf("{"), c = t.indexOf("[");
  var st = o < 0 ? c : (c < 0 ? o : Math.min(o, c));
  var en = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
  if (st >= 0 && en > st) { try { return JSON.parse(t.slice(st, en + 1)); } catch (e) {} }
  throw new Error("Could not find valid JSON in that text.");
}
function jsonError(msg) { var e = $("#jsonerr"); e.textContent = msg; e.classList.toggle("hidden", !msg); }
function addFromJson(text) {
  jsonError("");
  var data;
  try { data = extractJson(text); } catch (e) { return jsonError(e.message); }
  var list = Array.isArray(data) ? data : (data && Array.isArray(data.tools) ? data.tools : [data]);
  if (!list.length || list.some(function (t) { return !t || typeof t !== "object" || Array.isArray(t); })) return jsonError("Expected a tool object (or a list of tool objects).");
  var prev = cfg.tools.slice(), replaced = [];
  list.forEach(function (t) {
    if (cfg.tools.some(function (x) { return x.name === t.name; })) replaced.push(t.name);
  });
  if (replaced.length && !confirm("Replace the existing tool(s): " + replaced.join(", ") + "?")) return;
  list.forEach(function (t) {
    var i = cfg.tools.findIndex(function (x) { return x.name === t.name; });
    if (i >= 0) cfg.tools[i] = t; else cfg.tools.push(t);
  });
  persist(list.length === 1 ? "Tool added" : list.length + " tools added").then(function (ok) {
    if (ok) { $("#json").value = ""; closeForm(); } else { cfg.tools = prev; jsonError(persist.err || "Could not add that tool."); }
  });
}

/* ---------- built-in ---------- */
var NEEDS_GH = ["github", "github_repo"];
function setAll(on) { cfg.disabled = on ? [] : (cfg.gateway || []).map(function (g) { return g.name; }); persist("Saved"); }
function renderBuiltin() {
  var q = ($("#q").value || "").toLowerCase();
  var box = clear($("#gwlist")), shown = 0;
  (cfg.gateway || []).forEach(function (g) {
    if (q && (g.name + " " + g.description).toLowerCase().indexOf(q) < 0) return;
    shown++;
    var cb = h("input", { type: "checkbox", cls: "switch", "aria-label": "Enable " + g.name });
    cb.checked = cfg.disabled.indexOf(g.name) < 0;
    cb.onchange = function () {
      var i = cfg.disabled.indexOf(g.name);
      if (cb.checked && i >= 0) cfg.disabled.splice(i, 1);
      if (!cb.checked && i < 0) cfg.disabled.push(g.name);
      persist("Saved");
    };
    var meta = h("div", { cls: "row" }, [h("strong", { text: g.name })]);
    if (NEEDS_GH.indexOf(g.name) >= 0) meta.appendChild(chip(info.githubToken ? "ok" : "warn", info.githubToken ? "token set" : "needs GITHUB_TOKEN"));
    box.appendChild(h("div", { cls: "item" }, [cb, h("div", { cls: "grow" }, [meta, h("div", { cls: "mut", text: g.description })])]));
  });
  if (!shown) box.appendChild(h("div", { cls: "empty", text: "No tools match your search." }));
}

/* ---------- settings ---------- */
function renderSettings() {
  var cur = getTheme();
  document.querySelectorAll("#themeseg button").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === cur ? "true" : "false"); });
  $("#notes").checked = cfg.notes;
  var s = clear($("#secrets"));
  if (!info.secrets.length) s.appendChild(h("p", { cls: "mut", text: "No SECRET_ values found yet." }));
  else {
    var c = h("div", { cls: "chips" }); info.secrets.forEach(function (n) { c.appendChild(chip("ok", "{{secret." + n + "}}")); }); s.appendChild(c);
  }
}
function exportCfg() {
  var blob = new Blob([JSON.stringify(body(), null, 2)], { type: "application/json" });
  var a = h("a", { href: URL.createObjectURL(blob), download: "hatch-config.json" });
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
}
function importCfg(file) {
  if (!file) return;
  var r = new FileReader();
  r.onload = function () {
    try {
      var j = JSON.parse(r.result);
      if (!confirm("Replace your current tools and settings with this file?")) return;
      cfg.notes = j.notes !== false; cfg.disabled = j.disabled || []; cfg.tools = j.tools || [];
      persist("Imported");
    } catch (e) { toast("That file is not valid JSON"); }
  };
  r.readAsText(file);
}

function render() { renderDashboard(); renderTools(); renderBuiltin(); renderSettings(); }

document.querySelectorAll("[data-tab]").forEach(function (b) { b.onclick = function () { show(b.getAttribute("data-tab")); }; });
document.querySelectorAll("[data-go]").forEach(function (b) { b.onclick = function () { show(b.getAttribute("data-go")); }; });
$("#themebtn").onclick = function () { setTheme(isDark() ? "light" : "dark"); };
document.querySelectorAll("#themeseg button").forEach(function (b) { b.onclick = function () { setTheme(b.getAttribute("data-v")); }; });
document.querySelectorAll("#typeseg button").forEach(function (b) { b.onclick = function () { setType(b.getAttribute("data-v")); }; });
$("#addbtn").onclick = function () { openForm(-1); };
$("#addparam").onclick = function () { $("#paramrows").appendChild(paramRow()); };
$("#save").onclick = saveTool;
$("#llmurl").textContent = location.origin + "/llm.txt";
$("#copyllm").onclick = function () { copy(location.origin + "/llm.txt"); };
$("#copytext").onclick = function () { fetch("/llm.txt").then(function (r) { return r.text(); }).then(copy).catch(function () { toast("Could not load the instructions"); }); };
$("#addjson").onclick = function () { addFromJson($("#json").value); };
$("#attachbtn").onclick = function () { $("#attach").click(); };
$("#attach").onchange = function () {
  var f = this.files[0]; this.value = ""; if (!f) return;
  var r = new FileReader(); r.onload = function () { $("#json").value = r.result; addFromJson(r.result); }; r.readAsText(f);
};
$("#cancel").onclick = closeForm;
$("#q").oninput = renderBuiltin;
$("#allon").onclick = function () { setAll(true); };
$("#alloff").onclick = function () { setAll(false); };
$("#notes").onchange = function () { cfg.notes = $("#notes").checked; persist("Saved"); };
$("#export").onclick = exportCfg;
$("#importbtn").onclick = function () { $("#import").click(); };
$("#import").onchange = function () { importCfg(this.files[0]); this.value = ""; };
show((location.hash || "").slice(1));
load();
`;
const ICONS = {
    dashboard: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    tools: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>',
    builtin: '<svg viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>',
    settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>',
};
function tabButtons() {
    return [["dashboard", "Dashboard"], ["tools", "Tools"], ["builtin", "Built-in"], ["settings", "Settings"]]
        .map(([id, label]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="false">${ICONS[id]}<span>${label}</span></button>`)
        .join("");
}
export function dashboardPage(nonce) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex">
<title>Hatch MCP admin</title>${themeBoot(nonce)}<style nonce="${nonce}">${STYLE}</style></head><body>
<header class="top"><div class="wrap topin">
<div class="brand"><span class="logo">H</span><span>Hatch</span></div>
<nav class="tabs" role="tablist" aria-label="Sections">${tabButtons()}</nav>
<span class="grow"></span>
<button type="button" id="themebtn" class="small" aria-label="Toggle light and dark mode">${ICONS.moon}</button>
</div></header>

<main class="wrap">

<section id="p-dashboard">
<div class="card"><h2>Your Hatch is running</h2>
<p class="mut">A private MCP server on your own Cloudflare Worker.</p>
<div class="chips" id="health"></div></div>
<div class="stats" id="stats"></div>
<div class="card"><h2>Connect to Claude</h2>
<ol class="steps">
<li>In Claude.ai open Settings, then Connectors, then Add custom connector.</li>
<li>Paste one of the URLs below. Replace YOUR_MCP_TOKEN with your real token.</li>
<li>If the form has a header field, use the first URL with <code>Authorization: Bearer your-token</code>.</li>
</ol>
<div id="urls"></div></div>
<div class="card"><h3>Quick actions</h3>
<div class="row btns mt10">
<button type="button" class="primary" data-go="tools">Add a tool</button>
<button type="button" data-go="builtin">Manage built-in tools</button>
</div></div>
</section>

<section id="p-tools" class="hidden">
<div class="sec"><h2 class="grow">Your tools</h2><button type="button" id="addbtn" class="primary">Add tool</button></div>
<div class="card hidden" id="formcard"><h2 id="formtitle">Add a tool</h2>
<div id="easybox" class="easy">
<h3>Easy way: let Claude write it</h3>
<ol class="steps">
<li>Copy this link, paste it into any Claude chat, and tell Claude what tool you want.</li>
<li>Copy the JSON Claude gives you.</li>
<li>Paste it below (or attach the file) and tap Add.</li>
</ol>
<div class="url"><code id="llmurl"></code><button type="button" class="small" id="copyllm">Copy link</button></div>
<div class="mut">Claude can't open the link? <button type="button" class="linkbtn" id="copytext">Copy the instructions as text</button> and paste that instead.</div>
<label class="f" for="json">Paste the JSON from Claude</label>
<textarea id="json" placeholder='{"name": "my_tool", "description": "...", "type": "http", ...}'></textarea>
<div class="err hidden" id="jsonerr"></div>
<div class="row btns mt10"><button type="button" class="primary" id="addjson">Add from JSON</button><button type="button" id="attachbtn">Attach file</button><input type="file" id="attach" accept=".json,.txt,application/json,text/plain" class="hidden"></div>
<div class="mut mt10">Or fill in the form by hand below.</div>
</div>
<label class="f" for="name">Name (letters, digits, _ and -)</label>
<input id="name" type="text" maxlength="64" placeholder="get_weather" autocapitalize="off" autocomplete="off">
<label class="f" for="desc">Description (Claude reads this to decide when to use it)</label>
<input id="desc" type="text" maxlength="1000" placeholder="Gets the current weather for a city">
<label class="f">Type</label>
<div class="seg" id="typeseg"><button type="button" data-v="text" aria-pressed="true">Text</button><button type="button" data-v="http" aria-pressed="false">HTTP request</button></div>
<input type="hidden" id="type" value="text">
<label class="f">Parameters Claude can fill in</label>
<div id="paramrows"></div>
<button type="button" id="addparam" class="small">Add parameter</button>
<div id="textbox"><label class="f" for="text">Text to return (use {{name}} to insert a parameter)</label><textarea id="text"></textarea></div>
<div id="httpbox" class="hidden">
<label class="f" for="method">Method</label><select id="method"><option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option><option>DELETE</option></select>
<label class="f" for="url">URL (https only, parameters are URL-encoded)</label><input id="url" type="text" placeholder="https://api.example.com/weather?q={{city}}" autocapitalize="off">
<label class="f" for="headers">Headers, one per line as Name: value. Use {{secret.NAME}} for a Worker secret called SECRET_NAME.</label><textarea id="headers" placeholder="Authorization: Bearer {{secret.WEATHER_KEY}}"></textarea>
<label class="f" for="body">Body (not used for GET)</label><textarea id="body"></textarea>
</div>
<div class="row btns mt16"><button type="button" class="primary" id="save">Save tool</button><button type="button" id="cancel">Cancel</button></div>
</div>
<div id="toollist"></div>
</section>

<section id="p-builtin" class="hidden">
<div class="sec"><h2 class="grow">Built-in tools</h2></div>
<div class="card">
<p class="mut">Web, GitHub and scratchpad tools ported from your open-mcp-gateway. Switch off anything Claude should not use.</p>
<input id="q" type="search" placeholder="Search built-in tools" aria-label="Search built-in tools" class="mt10">
<div class="row btns mt10"><button type="button" class="small" id="allon">Enable all</button><button type="button" class="small" id="alloff">Disable all</button></div>
<div id="gwlist" class="mt8"></div></div>
</section>

<section id="p-settings" class="hidden">
<div class="sec"><h2 class="grow">Settings</h2></div>
<div class="card"><h3>Appearance</h3>
<p class="mut">Auto follows your device.</p>
<div class="seg mt8" id="themeseg"><button type="button" data-v="auto">Auto</button><button type="button" data-v="light">Light</button><button type="button" data-v="dark">Dark</button></div></div>
<div class="card"><h3>Notes tools</h3>
<div class="item"><input id="notes" type="checkbox" class="switch" aria-label="Enable notes tools"><div class="grow"><strong>save_note, list_notes, read_note, delete_note</strong><div class="mut">A tiny notebook Claude can use, stored in your KV.</div></div></div></div>
<div class="card"><h3>Secrets</h3>
<p class="mut">Secrets for HTTP tools are never typed here. Add them with <code>npx wrangler secret put SECRET_NAME</code> and use <code>{{secret.NAME}}</code> in a tool. Found on this Worker:</p>
<div id="secrets"></div></div>
<div class="card"><h3>Backup</h3>
<p class="mut">Export your tools and settings, or restore them from a file. Secrets are not included.</p>
<div class="row btns mt10"><button type="button" id="export">Export</button><button type="button" id="importbtn">Import</button><input type="file" id="import" accept="application/json" class="hidden"></div></div>
<div class="card"><h3>Security</h3>
<p class="mut">Sessions last 8 hours. For extra protection, put <code>/admin*</code> behind Cloudflare Access.</p>
<form method="post" action="/admin/logout" class="mt10"><button type="submit">Log out</button></form></div>
</section>

</main>
<div id="toast" class="hidden" role="status"></div>
<script nonce="${nonce}">${SCRIPT}</script></body></html>`;
}
