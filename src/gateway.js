/**
 * Gateway tools ported from wized2/open-mcp-gateway.
 * fetch_url, http_request, fetch_multi, extract_links, json_get, grep_url, fetch_bytes,
 * pkg_info, github, github_repo, scratchpad, wikipedia.
 * Differences from the original: GitHub uses its own GITHUB_TOKEN secret (never the MCP token),
 * and the scratchpad lives under the "pad:" KV prefix so it cannot touch Hatch's own keys.
 */

const PAD_PREFIX = "pad:";

/** Wraps a KV namespace so every key is stored under PAD_PREFIX. */
function padKv(kv) {
	return {
		get: (k, t) => kv.get(PAD_PREFIX + k, t),
		getWithMetadata: (k, t) => kv.getWithMetadata(PAD_PREFIX + k, t),
		put: (k, v, o) => kv.put(PAD_PREFIX + k, v, o),
		delete: (k) => kv.delete(PAD_PREFIX + k),
		async list(opts = {}) {
			const res = await kv.list({ ...opts, prefix: PAD_PREFIX + (opts.prefix || "") });
			return { ...res, keys: (res.keys || []).map((k) => ({ ...k, name: k.name.slice(PAD_PREFIX.length) })) };
		},
	};
}

const DEFAULT_MAX_CHARS = 200_000;
const FETCH_CAP_CHARS = 2_000_000; // cap raw fetch in memory so grep/offset work on large pages

const LIMIT_SCHEMA_PROPS = {
	max_chars: {
		type: "integer",
		minimum: 100,
		maximum: 200000,
		description: "Optional max characters to return (default 200000). Sets truncated: true when exceeded.",
	},
	offset: {
		type: "integer",
		minimum: 0,
		default: 0,
		description: "Optional character offset into the result for reading large outputs in pieces.",
	},
};

function redact(text, secret) {
	if (!secret || typeof text !== "string") return text;
	return text.split(secret).join("[REDACTED]");
}

function assertValidUrl(raw) {
	const u = new URL(raw);
	if (u.protocol !== "http:" && u.protocol !== "https:") {
		throw new Error("URL must use http:// or https://");
	}
	return u.toString();
}

function resolveGitHubUrl(pathOrUrl) {
	const raw = String(pathOrUrl ?? "").trim();
	if (!raw) throw new Error("path is required");
	if (raw.startsWith("http://") || raw.startsWith("https://")) {
		const u = new URL(raw);
		if (u.origin !== "https://api.github.com") {
			throw new Error("Only https://api.github.com URLs are allowed");
		}
		return u.toString();
	}
	const normalized = raw.startsWith("/") ? raw : `/${raw}`;
	return `https://api.github.com${normalized}`;
}

function sliceText(str, maxChars = DEFAULT_MAX_CHARS, offset = 0) {
	const start = Math.max(0, Number(offset) || 0);
	const limit = Math.min(DEFAULT_MAX_CHARS, Math.max(100, Number(maxChars) || DEFAULT_MAX_CHARS));
	const total = str.length;
	const chunk = str.slice(start, start + limit);
	const truncated = start + limit < total;
	return {
		text: chunk,
		truncated,
		total_chars: total,
		offset: start,
		next_offset: truncated ? start + limit : null,
	};
}

function formatPagedJson(obj, maxChars, offset, secret) {
	const raw = redact(JSON.stringify(obj, null, 2), secret);
	const win = sliceText(raw, maxChars, offset);
	if (!win.truncated && win.offset === 0) {
		return win.text;
	}
	return JSON.stringify(
		{
			truncated: win.truncated,
			total_chars: win.total_chars,
			offset: win.offset,
			next_offset: win.next_offset,
			chunk: win.text,
		},
		null,
		2,
	);
}

function decodeHtmlEntities(str) {
	if (!str) return "";
	const named = {
		amp: "&",
		lt: "<",
		gt: ">",
		quot: '"',
		apos: "'",
		nbsp: " ",
		ndash: "–",
		mdash: "—",
		hellip: "…",
		laquo: "«",
		raquo: "»",
	};
	return str
		.replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
			const code = parseInt(hex, 16);
			return Number.isFinite(code) ? String.fromCodePoint(code) : _;
		})
		.replace(/&#(\d+);/g, (_, dec) => {
			const code = parseInt(dec, 10);
			return Number.isFinite(code) ? String.fromCodePoint(code) : _;
		})
		.replace(/&([a-z]+);/gi, (m, name) => named[name.toLowerCase()] ?? m);
}

function extractHtmlTitle(html) {
	const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
	return m ? decodeHtmlEntities(m[1].replace(/\s+/g, " ").trim()) : null;
}

function stripNonContentHtml(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<script[\s\S]*?<\/script>/gi, "")
		.replace(/<style[\s\S]*?<\/style>/gi, "")
		.replace(/<noscript[\s\S]*?<\/noscript>/gi, "")
		.replace(/<svg[\s\S]*?<\/svg>/gi, "")
		.replace(/<nav[\s\S]*?<\/nav>/gi, "")
		.replace(/<footer[\s\S]*?<\/footer>/gi, "");
}

function htmlToText(html) {
	const cleaned = stripNonContentHtml(html)
		.replace(/<\/(p|div|section|article|main|h[1-6]|li|tr|blockquote|pre)>/gi, "\n")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<[^>]+>/g, " ");
	return decodeHtmlEntities(cleaned)
		.replace(/[ \t\f\v]+/g, " ")
		.replace(/ *\n */g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function htmlToMarkdown(html) {
	let s = stripNonContentHtml(html);
	for (let lvl = 1; lvl <= 6; lvl++) {
		const re = new RegExp(`<h${lvl}[^>]*>([\\s\\S]*?)<\\/h${lvl}>`, "gi");
		const hashes = "#".repeat(lvl);
		s = s.replace(re, (_, inner) => `\n\n${hashes} ${inner.replace(/<[^>]+>/g, "").trim()}\n\n`);
	}
	s = s.replace(/<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
		const label = text.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
		const cleanHref = decodeHtmlEntities(href.trim());
		return label ? `[${label}](${cleanHref})` : cleanHref;
	});
	s = s
		.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${inner.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()}`)
		.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner) => `\n\n\`\`\`\n${inner.replace(/<[^>]+>/g, "")}\n\`\`\`\n\n`)
		.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${inner.replace(/<[^>]+>/g, "")}\``)
		.replace(/<\/(p|div|section|article|main|blockquote|tr)>/gi, "\n\n")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<[^>]+>/g, "");
	return decodeHtmlEntities(s)
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function pickFields(data, fields) {
	if (!Array.isArray(fields) || fields.length === 0) return data;
	const pickOne = (obj) => {
		if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
		const out = {};
		for (const field of fields) {
			const parts = String(field).split(".");
			let cur = obj;
			for (const p of parts) {
				if (cur && typeof cur === "object" && p in cur) {
					cur = cur[p];
				} else {
					cur = undefined;
					break;
				}
			}
			if (cur !== undefined) {
				out[field] = cur;
			}
		}
		return out;
	};
	return Array.isArray(data) ? data.map(pickOne) : pickOne(data);
}

const SKIP_LINK_EXT_RE =
	/\.(js|mjs|cjs|css|ico|png|jpe?g|gif|webp|svg|avif|bmp|tiff?|woff2?|ttf|eot|otf|map)$/i;

async function fetchText(url, init = {}, secret = "") {
	const res = await fetch(url, {
		...init,
		headers: {
			"User-Agent":
				"HatchMCP/1.0",
			Accept: "*/*",
			...(init.headers || {}),
		},
		redirect: "follow",
	});
	const headers = {};
	res.headers.forEach((v, k) => {
		headers[k.toLowerCase()] = redact(v, secret);
	});
	const rawText = await res.text();
	const body = redact(
		rawText.length <= FETCH_CAP_CHARS ? rawText : rawText.slice(0, FETCH_CAP_CHARS),
		secret,
	);
	return {
		ok: res.ok,
		status: res.status,
		statusText: res.statusText || "",
		finalUrl: res.url || url,
		headers,
		body,
	};
}

const TOOLS = [
	{
		name: "fetch_url",
		description:
			"Fetch a URL (GET) and return status, content-type, and body. Supports mode='text' (clean readable text, default for HTML), 'markdown', or 'raw' (default for non-HTML). Supports max_chars and offset.",
		inputSchema: {
			type: "object",
			properties: {
				url: {
					type: "string",
					format: "uri",
					description: "Full https:// or http:// URL",
				},
				mode: {
					type: "string",
					enum: ["raw", "text", "markdown"],
					description: "Output mode: 'text' (default for HTML), 'markdown', or 'raw' (default for non-HTML)",
				},
				headers_json: {
					type: "string",
					description:
						'Optional JSON object of extra request headers, e.g. {"Accept":"application/json"}',
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["url"],
		},
		async run({ url, mode, headers_json, max_chars, offset }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const validUrl = assertValidUrl(url);
				let extra = {};
				if (headers_json) {
					extra = JSON.parse(headers_json);
				}
				const r = await fetchText(validUrl, { method: "GET", headers: extra }, secret);
				const ct = r.headers["content-type"] ?? null;
				const isHtml = Boolean(ct && /(text\/html|application\/xhtml\+xml)/i.test(ct));
				const usedMode = mode || (isHtml ? "text" : "raw");

				let title = null;
				let processed = r.body;
				if (usedMode === "text") {
					title = isHtml ? extractHtmlTitle(r.body) : null;
					processed = isHtml ? htmlToText(r.body) : r.body;
				} else if (usedMode === "markdown") {
					title = isHtml ? extractHtmlTitle(r.body) : null;
					processed = isHtml ? htmlToMarkdown(r.body) : r.body;
				}

				const win = sliceText(processed, max_chars, offset);
				const payload = {
					url: validUrl,
					final_url: r.finalUrl,
					status: r.status,
					ok: r.ok,
					...(r.ok ? {} : { reason: `${r.status} ${r.statusText}`.trim() }),
					mode: usedMode,
					...(title ? { title } : {}),
					content_type: ct,
					truncated: win.truncated,
					...(win.truncated || win.offset > 0
						? { total_chars: win.total_chars, offset: win.offset, next_offset: win.next_offset }
						: {}),
					body: win.text,
				};
				return { content: [{ type: "text", text: redact(JSON.stringify(payload, null, 2), secret) }] };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`fetch_url error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "http_request",
		description:
			"Make an HTTP request (GET, POST, PUT, PATCH, DELETE, HEAD) to any URL. Returns status, ok, reason on non-2xx, final_url, response headers, and body. Supports max_chars and offset.",
		inputSchema: {
			type: "object",
			properties: {
				url: { type: "string", format: "uri" },
				method: {
					type: "string",
					enum: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"],
					default: "GET",
				},
				headers_json: {
					type: "string",
					description:
						'JSON object of headers, e.g. {"Authorization":"Bearer …","Content-Type":"application/json"}',
				},
				response_headers: {
					type: "array",
					items: { type: "string" },
					description: "Optional list of response header names to return (returns all headers if omitted)",
				},
				body: {
					type: "string",
					description: "Request body string (for POST/PUT/PATCH)",
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["url"],
		},
		async run({ url, method = "GET", headers_json, response_headers, body, max_chars, offset }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const validUrl = assertValidUrl(url);
				const upperMethod = String(method).toUpperCase();
				const allowed = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"];
				if (!allowed.includes(upperMethod)) {
					throw new Error(`Unsupported HTTP method: ${method}`);
				}
				let headers = {};
				if (headers_json) {
					headers = JSON.parse(headers_json);
				}
				const init = { method: upperMethod, headers };
				if (body != null && upperMethod !== "GET" && upperMethod !== "HEAD") {
					init.body = body;
					if (!headers["Content-Type"] && !headers["content-type"]) {
						headers["Content-Type"] = "application/json";
					}
				}
				const r = await fetchText(validUrl, init, secret);
				let selectedHeaders = r.headers;
				if (Array.isArray(response_headers) && response_headers.length > 0) {
					selectedHeaders = {};
					for (const name of response_headers) {
						const key = String(name).toLowerCase();
						if (key in r.headers) {
							selectedHeaders[key] = r.headers[key];
						}
					}
				}
				const win = sliceText(r.body, max_chars, offset);
				const payload = {
					url: validUrl,
					final_url: r.finalUrl,
					method: upperMethod,
					status: r.status,
					ok: r.ok,
					...(r.ok ? {} : { reason: `${r.status} ${r.statusText}`.trim() }),
					content_type: r.headers["content-type"] ?? null,
					headers: selectedHeaders,
					truncated: win.truncated,
					...(win.truncated || win.offset > 0
						? { total_chars: win.total_chars, offset: win.offset, next_offset: win.next_offset }
						: {}),
					body: win.text,
				};
				return { content: [{ type: "text", text: redact(JSON.stringify(payload, null, 2), secret) }] };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`http_request error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "extract_links",
		description:
			"Fetch a page and extract deduplicated http(s) body links with anchor text. Skips <head>, .js, .css, .ico, and image/font assets.",
		inputSchema: {
			type: "object",
			properties: {
				url: { type: "string", format: "uri" },
				max_links: {
					type: "integer",
					minimum: 1,
					maximum: 200,
					default: 50,
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["url"],
		},
		async run({ url, max_links = 50, max_chars, offset }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const validUrl = assertValidUrl(url);
				const limit = Math.min(200, Math.max(1, Number(max_links) || 50));
				const r = await fetchText(validUrl, {}, secret);
				const bodyOnly = r.body.replace(/<head[\s\S]*?<\/head>/gi, "");
				const seen = new Set();
				const links = [];
				const anchorRe = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
				let m;
				while ((m = anchorRe.exec(bodyOnly)) !== null && links.length < limit) {
					try {
						const rawHref = decodeHtmlEntities(m[1].trim());
						if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("javascript:") || rawHref.startsWith("mailto:")) {
							continue;
						}
						const absUrl = new URL(rawHref, r.finalUrl);
						if (absUrl.protocol !== "http:" && absUrl.protocol !== "https:") continue;
						if (SKIP_LINK_EXT_RE.test(absUrl.pathname)) continue;
						const normalized = absUrl.href;
						if (seen.has(normalized)) continue;
						seen.add(normalized);
						const anchorText = decodeHtmlEntities(
							m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
						);
						links.push({ url: normalized, text: anchorText });
					} catch {
						/* skip invalid URLs */
					}
				}
				const text = formatPagedJson(
					{
						url: validUrl,
						final_url: r.finalUrl,
						status: r.status,
						count: links.length,
						links,
					},
					max_chars,
					offset,
					secret,
				);
				return { content: [{ type: "text", text }] };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`extract_links error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "json_get",
		description:
			"GET a URL expected to return JSON and return pretty-printed JSON. Supports optional 'fields' filtering (including dot-paths) and max_chars/offset.",
		inputSchema: {
			type: "object",
			properties: {
				url: { type: "string", format: "uri" },
				headers_json: { type: "string" },
				fields: {
					type: "array",
					items: { type: "string" },
					description: 'Optional keys to keep from response object or array items, e.g. ["number","title","state"]',
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["url"],
		},
		async run({ url, headers_json, fields, max_chars, offset }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const validUrl = assertValidUrl(url);
				let extra = { Accept: "application/json" };
				if (headers_json) {
					Object.assign(extra, JSON.parse(headers_json));
				}
				const r = await fetchText(validUrl, { headers: extra }, secret);
				try {
					const parsed = pickFields(JSON.parse(r.body), fields);
					const text = formatPagedJson(
						{
							url: validUrl,
							final_url: r.finalUrl,
							status: r.status,
							ok: r.ok,
							...(r.ok ? {} : { reason: `${r.status} ${r.statusText}`.trim() }),
							json: parsed,
						},
						max_chars,
						offset,
						secret,
					);
					return { content: [{ type: "text", text }] };
				} catch {
					const win = sliceText(r.body, max_chars, offset);
					return {
						content: [
							{
								type: "text",
								text: redact(
									JSON.stringify(
										{
											url: validUrl,
											final_url: r.finalUrl,
											status: r.status,
											ok: r.ok,
											note: "Response was not valid JSON",
											truncated: win.truncated,
											body: win.text,
										},
										null,
										2,
									),
									secret,
								),
							},
						],
					};
				}
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`json_get error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "grep_url",
		description:
			"Fetch a URL and return only lines matching a pattern with context lines. Ideal for large pages like checksums, logs, or specs.",
		inputSchema: {
			type: "object",
			properties: {
				url: { type: "string", format: "uri" },
				pattern: {
					type: "string",
					minLength: 1,
					description: "Substring (default) or regex pattern to match",
				},
				regex: {
					type: "boolean",
					default: false,
					description: "Treat pattern as a regular expression (default false)",
				},
				case_sensitive: {
					type: "boolean",
					default: false,
					description: "Case-sensitive matching (default false)",
				},
				context_lines: {
					type: "integer",
					minimum: 0,
					maximum: 10,
					default: 2,
					description: "Number of context lines before and after each match (default 2)",
				},
				max_matches: {
					type: "integer",
					minimum: 1,
					maximum: 100,
					default: 30,
					description: "Max matching lines to include (default 30)",
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["url", "pattern"],
		},
		async run(
			{
				url,
				pattern,
				regex = false,
				case_sensitive = false,
				context_lines = 2,
				max_matches = 30,
				max_chars,
				offset,
			},
			env,
		) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const validUrl = assertValidUrl(url);
				const pat = String(pattern ?? "");
				if (!pat) throw new Error("pattern is required");
				const ctx = Math.min(10, Math.max(0, Number(context_lines) ?? 2));
				const limit = Math.min(100, Math.max(1, Number(max_matches) || 30));

				let matcher;
				if (regex) {
					const re = new RegExp(pat, case_sensitive ? "" : "i");
					matcher = (line) => re.test(line);
				} else {
					const needle = case_sensitive ? pat : pat.toLowerCase();
					matcher = (line) => (case_sensitive ? line : line.toLowerCase()).includes(needle);
				}

				const r = await fetchText(validUrl, {}, secret);
				const lines = r.body.split(/\r?\n/);
				const matchIndices = [];
				for (let i = 0; i < lines.length; i++) {
					if (matcher(lines[i])) {
						matchIndices.push(i);
					}
				}

				const selected = matchIndices.slice(0, limit);
				const hunks = [];
				for (const idx of selected) {
					const start = Math.max(0, idx - ctx);
					const end = Math.min(lines.length - 1, idx + ctx);
					if (hunks.length > 0 && start <= hunks[hunks.length - 1].end + 1) {
						hunks[hunks.length - 1].end = Math.max(hunks[hunks.length - 1].end, end);
					} else {
						hunks.push({ start, end });
					}
				}

				const matchSet = new Set(selected);
				const formattedHunks = hunks.map((h) => {
					const out = [];
					for (let i = h.start; i <= h.end; i++) {
						const marker = matchSet.has(i) ? ">" : " ";
						out.push(`${marker}${i + 1}: ${lines[i]}`);
					}
					return out.join("\n");
				});
				const joined = formattedHunks.join("\n---\n");
				const win = sliceText(joined, max_chars, offset);

				const payload = {
					url: validUrl,
					final_url: r.finalUrl,
					status: r.status,
					pattern: pat,
					total_lines: lines.length,
					total_matches: matchIndices.length,
					matches_shown: selected.length,
					truncated: win.truncated || matchIndices.length > selected.length,
					...(win.truncated || win.offset > 0
						? { total_chars: win.total_chars, offset: win.offset, next_offset: win.next_offset }
						: {}),
					output: win.text,
				};
				return { content: [{ type: "text", text: redact(JSON.stringify(payload, null, 2), secret) }] };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`grep_url error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "github",
		description:
			"Call the GitHub REST API (https://api.github.com) using the server's configured GitHub token automatically. Never exposes the token. Supports max_chars and offset.",
		inputSchema: {
			type: "object",
			properties: {
				path: {
					type: "string",
					description:
						'GitHub API path (e.g. "/user", "/user/repos?per_page=10", "/repos/owner/repo/issues") or full https://api.github.com/... URL',
				},
				method: {
					type: "string",
					enum: ["GET", "POST", "PUT", "PATCH", "DELETE"],
					default: "GET",
				},
				body: {
					type: "string",
					description: "Optional JSON request body string (for POST/PUT/PATCH)",
				},
				headers_json: {
					type: "string",
					description: "Optional JSON object of extra headers (Authorization cannot be overridden)",
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["path"],
		},
		async run({ path, method = "GET", body, headers_json, max_chars, offset }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				if (!secret) {
					throw new Error("GitHub token is not configured (set the GITHUB_TOKEN secret on the Worker)");
				}
				const targetUrl = resolveGitHubUrl(path);
				const upperMethod = String(method).toUpperCase();
				const allowed = ["GET", "POST", "PUT", "PATCH", "DELETE"];
				if (!allowed.includes(upperMethod)) {
					throw new Error(`Unsupported HTTP method: ${method}`);
				}
				let extra = {};
				if (headers_json) {
					extra = JSON.parse(headers_json);
					delete extra.Authorization;
					delete extra.authorization;
				}
				const headers = {
					Accept: "application/vnd.github+json",
					"X-GitHub-Api-Version": "2022-11-28",
					...extra,
					Authorization: `Bearer ${secret}`,
				};
				const init = { method: upperMethod, headers };
				if (body != null && upperMethod !== "GET") {
					init.body = body;
					if (!headers["Content-Type"] && !headers["content-type"]) {
						headers["Content-Type"] = "application/json";
					}
				}
				const r = await fetchText(targetUrl, init, secret);
				let parsedBody = r.body;
				try {
					parsedBody = JSON.parse(r.body);
				} catch {
					/* keep raw text */
				}
				const text = formatPagedJson(
					{
						url: targetUrl,
						method: upperMethod,
						status: r.status,
						ok: r.ok,
						...(r.ok ? {} : { reason: `${r.status} ${r.statusText}`.trim() }),
						data: parsedBody,
					},
					max_chars,
					offset,
					secret,
				);
				return { content: [{ type: "text", text }], isError: !r.ok };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`github error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "wikipedia",
		description:
			"Search Wikipedia or fetch a Wikipedia article summary/full text. Modes: 'search', 'summary', 'full'. Supports max_chars and offset.",
		inputSchema: {
			type: "object",
			properties: {
				query: {
					type: "string",
					description: "Search query (for mode='search') or article title (for 'summary'/'full')",
				},
				mode: {
					type: "string",
					enum: ["search", "summary", "full"],
					default: "search",
				},
				lang: {
					type: "string",
					default: "en",
					description: "Wikipedia language code, e.g. 'en', 'es', 'fr', 'de'",
				},
				max_results: {
					type: "integer",
					minimum: 1,
					maximum: 10,
					default: 5,
					description: "Number of search results (only for mode='search')",
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["query"],
		},
		async run({ query, mode = "search", lang = "en", max_results = 5, max_chars, offset }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const qStr = String(query ?? "").trim();
				if (!qStr) throw new Error("query is required");
				const langCode = String(lang || "en").trim().toLowerCase();
				if (!/^[a-z-]{2,12}$/.test(langCode)) {
					throw new Error("Invalid Wikipedia language code");
				}
				const base = `https://${langCode}.wikipedia.org`;

				if (mode === "summary") {
					const titleSlug = encodeURIComponent(qStr.replace(/\s+/g, "_"));
					const r = await fetchText(
						`${base}/api/rest_v1/page/summary/${titleSlug}`,
						{ headers: { Accept: "application/json" } },
						secret,
					);
					const data = JSON.parse(r.body);
					if (!r.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify(data, null, 2), secret) }],
							isError: true,
						};
					}
					const text = formatPagedJson(
						{
							title: data.title,
							description: data.description ?? null,
							extract: data.extract ?? null,
							url: data.content_urls?.desktop?.page ?? null,
						},
						max_chars,
						offset,
						secret,
					);
					return { content: [{ type: "text", text }] };
				}

				if (mode === "full") {
					const apiUrl = `${base}/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&titles=${encodeURIComponent(qStr)}&format=json&origin=*`;
					const r = await fetchText(apiUrl, { headers: { Accept: "application/json" } }, secret);
					const data = JSON.parse(r.body);
					const pages = data?.query?.pages || {};
					const page = Object.values(pages)[0];
					if (!page || page.missing !== undefined) {
						return {
							content: [{ type: "text", text: `Wikipedia article not found: ${qStr}` }],
							isError: true,
						};
					}
					const win = sliceText(page.extract || "", max_chars, offset);
					const text = redact(
						JSON.stringify(
							{
								title: page.title,
								pageid: page.pageid,
								url: `${base}/wiki/${encodeURIComponent(String(page.title).replace(/\s+/g, "_"))}`,
								truncated: win.truncated,
								...(win.truncated || win.offset > 0
									? { total_chars: win.total_chars, offset: win.offset, next_offset: win.next_offset }
									: {}),
								extract: win.text,
							},
							null,
							2,
						),
						secret,
					);
					return { content: [{ type: "text", text }] };
				}

				const limit = Math.min(10, Math.max(1, Number(max_results) || 5));
				const searchUrl = `${base}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(qStr)}&srlimit=${limit}&format=json&origin=*`;
				const r = await fetchText(searchUrl, { headers: { Accept: "application/json" } }, secret);
				const data = JSON.parse(r.body);
				const items = (data?.query?.search || []).map((item) => ({
					title: item.title,
					pageid: item.pageid,
					snippet: decodeHtmlEntities(String(item.snippet || "").replace(/<[^>]+>/g, "")),
					url: `${base}/wiki/${encodeURIComponent(String(item.title).replace(/\s+/g, "_"))}`,
				}));
				const text = formatPagedJson(
					{ query: qStr, lang: langCode, results: items },
					max_chars,
					offset,
					secret,
				);
				return { content: [{ type: "text", text }] };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`wikipedia error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "fetch_bytes",
		description:
			"Download binary or raw bytes from a URL in chunks as base64 with SHA-256 checksum. Uses HTTP Range when supported. Ideal for .zip, .jar, .tar.gz, .pdf, images, or large files.",
		inputSchema: {
			type: "object",
			properties: {
				url: { type: "string", format: "uri", description: "Full https:// or http:// URL" },
				offset: {
					type: "integer",
					minimum: 0,
					default: 0,
					description: "Byte offset to start reading from (default 0)",
				},
				max_bytes: {
					type: "integer",
					minimum: 1,
					maximum: 131072,
					default: 65536,
					description: "Max bytes to return in this chunk (default 65536, max 131072)",
				},
				headers_json: {
					type: "string",
					description: "Optional JSON object of extra request headers",
				},
				include_sha256: {
					type: "boolean",
					default: true,
					description: "Include SHA-256 hex digest of the returned chunk (default true)",
				},
			},
			required: ["url"],
		},
		async run({ url, offset = 0, max_bytes = 65536, headers_json, include_sha256 = true }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const validUrl = assertValidUrl(url);
				const start = Math.max(0, Number(offset) || 0);
				const limit = Math.min(131072, Math.max(1, Number(max_bytes) || 65536));
				const end = start + limit - 1;

				let extra = {};
				if (headers_json) {
					extra = JSON.parse(headers_json);
				}

				const res = await fetch(validUrl, {
					method: "GET",
					headers: {
						"User-Agent":
							"HatchMCP/1.0",
						Accept: "*/*",
						...extra,
						Range: `bytes=${start}-${end}`,
					},
					redirect: "follow",
				});

				if (!res.ok && res.status !== 206) {
					return {
						content: [
							{
								type: "text",
								text: redact(
									JSON.stringify(
										{
											url: validUrl,
											final_url: res.url || validUrl,
											status: res.status,
											ok: false,
											reason: `${res.status} ${res.statusText}`.trim(),
										},
										null,
										2,
									),
									secret,
								),
							},
						],
						isError: true,
					};
				}

				const buf = await res.arrayBuffer();
				let chunkBytes;
				let totalBytes = null;

				if (res.status === 206) {
					chunkBytes = new Uint8Array(buf);
					const cr = res.headers.get("content-range") || "";
					const m = cr.match(/\/(\d+)\s*$/);
					if (m) totalBytes = Number(m[1]);
				} else {
					const full = new Uint8Array(buf);
					totalBytes = full.byteLength;
					chunkBytes = full.slice(start, start + limit);
				}

				let binary = "";
				for (let i = 0; i < chunkBytes.length; i += 0x8000) {
					binary += String.fromCharCode(...chunkBytes.subarray(i, i + 0x8000));
				}
				const base64 = btoa(binary);

				let chunkSha256 = undefined;
				if (include_sha256) {
					const digest = await crypto.subtle.digest("SHA-256", chunkBytes);
					chunkSha256 = Array.from(new Uint8Array(digest))
						.map((b) => b.toString(16).padStart(2, "0"))
						.join("");
				}

				const bytesReturned = chunkBytes.byteLength;
				const truncated =
					totalBytes !== null
						? start + bytesReturned < totalBytes
						: bytesReturned === limit;

				const payload = {
					url: validUrl,
					final_url: res.url || validUrl,
					status: res.status,
					ok: true,
					content_type: res.headers.get("content-type") ?? null,
					offset: start,
					bytes_returned: bytesReturned,
					total_bytes: totalBytes,
					truncated,
					next_offset: truncated ? start + bytesReturned : null,
					...(chunkSha256 ? { chunk_sha256: chunkSha256 } : {}),
					base64,
				};
				return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`fetch_bytes error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "pkg_info",
		description:
			"Look up latest/specific package version, dependencies, checksums, and download/tarball URLs from npm, PyPI, crates.io, or GitHub Releases.",
		inputSchema: {
			type: "object",
			properties: {
				registry: {
					type: "string",
					enum: ["npm", "pypi", "crates", "github_releases"],
					description: "Package registry or source",
				},
				name: {
					type: "string",
					description: 'Package name (e.g. "zod", "@modelcontextprotocol/sdk", "requests", "serde") or "owner/repo" for github_releases',
				},
				version: {
					type: "string",
					description: "Optional version or tag (defaults to latest)",
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["registry", "name"],
		},
		async run({ registry, name, version, max_chars, offset }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const pkgName = String(name ?? "").trim();
				if (!pkgName) throw new Error("name is required");
				const ver = version ? String(version).trim() : "";
				let out;

				if (registry === "npm") {
					const target = `https://registry.npmjs.org/${encodeURIComponent(pkgName)}/${encodeURIComponent(ver || "latest")}`;
					const r = await fetchText(target, { headers: { Accept: "application/json" } }, secret);
					const data = JSON.parse(r.body);
					if (!r.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ registry, name: pkgName, status: r.status, error: data }, null, 2), secret) }],
							isError: true,
						};
					}
					out = {
						registry: "npm",
						name: data.name,
						version: data.version,
						description: data.description ?? null,
						license: data.license ?? null,
						homepage: data.homepage ?? null,
						repository: data.repository?.url ?? data.repository ?? null,
						tarball_url: data.dist?.tarball ?? null,
						shasum: data.dist?.shasum ?? null,
						integrity: data.dist?.integrity ?? null,
						dependencies: data.dependencies ?? {},
						peerDependencies: data.peerDependencies ?? {},
					};
				} else if (registry === "pypi") {
					const target = ver
						? `https://pypi.org/pypi/${encodeURIComponent(pkgName)}/${encodeURIComponent(ver)}/json`
						: `https://pypi.org/pypi/${encodeURIComponent(pkgName)}/json`;
					const r = await fetchText(target, { headers: { Accept: "application/json" } }, secret);
					const data = JSON.parse(r.body);
					if (!r.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ registry, name: pkgName, status: r.status, error: data }, null, 2), secret) }],
							isError: true,
						};
					}
					const info = data.info || {};
					out = {
						registry: "pypi",
						name: info.name,
						version: info.version,
						summary: info.summary ?? null,
						license: info.license ?? null,
						requires_python: info.requires_python ?? null,
						homepage: info.home_page || info.project_urls?.Homepage || info.project_url || null,
						requires_dist: info.requires_dist ?? [],
						files: (data.urls || []).map((u) => ({
							filename: u.filename,
							packagetype: u.packagetype,
							size: u.size,
							url: u.url,
							sha256: u.digests?.sha256 ?? null,
						})),
					};
				} else if (registry === "crates") {
					const target = `https://crates.io/api/v1/crates/${encodeURIComponent(pkgName)}`;
					const r = await fetchText(target, { headers: { Accept: "application/json" } }, secret);
					const data = JSON.parse(r.body);
					if (!r.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ registry, name: pkgName, status: r.status, error: data }, null, 2), secret) }],
							isError: true,
						};
					}
					const crate = data.crate || {};
					const versions = data.versions || [];
					const targetVer = ver
						? versions.find((v) => v.num === ver)
						: versions.find((v) => v.num === (crate.max_stable_version || crate.newest_version)) || versions[0];
					if (ver && !targetVer) {
						throw new Error(`Version ${ver} not found for crate ${pkgName}`);
					}
					out = {
						registry: "crates",
						name: crate.id,
						latest_version: crate.max_stable_version || crate.newest_version || null,
						version: targetVer?.num ?? null,
						description: crate.description ?? null,
						license: targetVer?.license ?? null,
						repository: crate.repository ?? null,
						homepage: crate.homepage ?? null,
						download_url: targetVer?.dl_path ? `https://crates.io${targetVer.dl_path}` : null,
						checksum: targetVer?.checksum ?? null,
					};
				} else if (registry === "github_releases") {
					if (!/^[^/\s]+\/[^/\s]+$/.test(pkgName)) {
						throw new Error('For github_releases, name must be "owner/repo"');
					}
					const target = ver
						? `https://api.github.com/repos/${pkgName}/releases/tags/${encodeURIComponent(ver)}`
						: `https://api.github.com/repos/${pkgName}/releases/latest`;
					const headers = {
						Accept: "application/vnd.github+json",
						"X-GitHub-Api-Version": "2022-11-28",
					};
					if (secret) headers.Authorization = `Bearer ${secret}`;
					const r = await fetchText(target, { headers }, secret);
					const data = JSON.parse(r.body);
					if (!r.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ registry, name: pkgName, status: r.status, error: data }, null, 2), secret) }],
							isError: true,
						};
					}
					out = {
						registry: "github_releases",
						repo: pkgName,
						tag_name: data.tag_name,
						name: data.name ?? null,
						prerelease: Boolean(data.prerelease),
						published_at: data.published_at ?? null,
						html_url: data.html_url ?? null,
						tarball_url: data.tarball_url ?? null,
						zipball_url: data.zipball_url ?? null,
						assets: (data.assets || []).map((a) => ({
							name: a.name,
							size: a.size,
							content_type: a.content_type,
							download_url: a.browser_download_url,
						})),
						body: data.body ?? null,
					};
				} else {
					throw new Error(`Unsupported registry: ${registry}`);
				}

				const text = formatPagedJson(out, max_chars, offset, secret);
				return { content: [{ type: "text", text }] };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`pkg_info error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "github_repo",
		description:
			"High-level GitHub repository tool using the server's configured token. Actions: 'tree' (list repo files), 'read' (fetch & decode UTF-8 file), 'write' (auto-fetch sha & commit file), 'search' (search code or repositories).",
		inputSchema: {
			type: "object",
			properties: {
				action: {
					type: "string",
					enum: ["tree", "read", "write", "search"],
					description: "Operation to perform",
				},
				repo: {
					type: "string",
					description: 'Repository in "owner/repo" format (required for tree, read, write; optional scope for search)',
				},
				path: {
					type: "string",
					description: "File path in repo (for read/write) or optional path prefix filter (for tree)",
				},
				ref: {
					type: "string",
					description: "Optional branch, tag, or commit SHA (for tree/read)",
				},
				content: {
					type: "string",
					description: "UTF-8 file content to commit (required for write)",
				},
				message: {
					type: "string",
					description: "Commit message (optional for write)",
				},
				branch: {
					type: "string",
					description: "Target branch (optional for write)",
				},
				query: {
					type: "string",
					description: "Search query (required for search)",
				},
				search_type: {
					type: "string",
					enum: ["code", "repositories"],
					default: "code",
					description: "Search target for action='search' (default 'code')",
				},
				max_results: {
					type: "integer",
					minimum: 1,
					maximum: 500,
					default: 100,
					description: "Max items to return for tree (1-500, default 100) or search (1-100)",
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["action"],
		},
		async run(
			{
				action,
				repo,
				path,
				ref,
				content,
				message,
				branch,
				query,
				search_type = "code",
				max_results = 100,
				max_chars,
				offset,
			},
			env,
		) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				if (!secret) {
					throw new Error("GitHub token is not configured (set the GITHUB_TOKEN secret on the Worker)");
				}
				const ghHeaders = {
					Accept: "application/vnd.github+json",
					"X-GitHub-Api-Version": "2022-11-28",
					Authorization: `Bearer ${secret}`,
				};
				const assertRepo = (r) => {
					const clean = String(r ?? "").trim();
					if (!/^[^/\s]+\/[^/\s]+$/.test(clean)) {
						throw new Error('repo must be in "owner/repo" format');
					}
					return clean;
				};
				const encodeRepoPath = (p) =>
					String(p ?? "")
						.replace(/^\/+|\/+$/g, "")
						.split("/")
						.filter(Boolean)
						.map((seg) => encodeURIComponent(seg))
						.join("/");

				if (action === "tree") {
					const cleanRepo = assertRepo(repo);
					const treeRef = ref ? encodeURIComponent(String(ref).trim()) : "HEAD";
					const url = `https://api.github.com/repos/${cleanRepo}/git/trees/${treeRef}?recursive=1`;
					const r = await fetchText(url, { headers: ghHeaders }, secret);
					const data = JSON.parse(r.body);
					if (!r.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ action, repo: cleanRepo, status: r.status, error: data }, null, 2), secret) }],
							isError: true,
						};
					}
					let items = Array.isArray(data.tree) ? data.tree : [];
					if (path) {
						const prefix = String(path).replace(/^\/+|\/+$/g, "");
						items = items.filter((i) => i.path === prefix || i.path.startsWith(`${prefix}/`));
					}
					const limit = Math.min(500, Math.max(1, Number(max_results) || 100));
					const out = {
						repo: cleanRepo,
						ref: ref || "HEAD",
						truncated_by_github: Boolean(data.truncated),
						total_items: items.length,
						items: items.slice(0, limit).map((i) => ({
							path: i.path,
							type: i.type,
							...(i.size != null ? { size: i.size } : {}),
						})),
					};
					return { content: [{ type: "text", text: formatPagedJson(out, max_chars, offset, secret) }] };
				}

				if (action === "read") {
					const cleanRepo = assertRepo(repo);
					const cleanPath = encodeRepoPath(path);
					if (!cleanPath) throw new Error("path is required for action='read'");
					const qRef = ref ? `?ref=${encodeURIComponent(String(ref).trim())}` : "";
					const url = `https://api.github.com/repos/${cleanRepo}/contents/${cleanPath}${qRef}`;
					const r = await fetchText(url, { headers: ghHeaders }, secret);
					const data = JSON.parse(r.body);
					if (!r.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ action, repo: cleanRepo, path, status: r.status, error: data }, null, 2), secret) }],
							isError: true,
						};
					}
					if (Array.isArray(data)) {
						const out = {
							repo: cleanRepo,
							path: String(path).replace(/^\/+/, ""),
							type: "dir",
							entries: data.map((e) => ({ name: e.name, path: e.path, type: e.type, size: e.size })),
						};
						return { content: [{ type: "text", text: formatPagedJson(out, max_chars, offset, secret) }] };
					}
					let decoded = "";
					if (data.encoding === "base64" && data.content) {
						const bin = atob(String(data.content).replace(/\s+/g, ""));
						const bytes = new Uint8Array(bin.length);
						for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
						decoded = new TextDecoder().decode(bytes);
					} else {
						const rawRes = await fetchText(
							url,
							{ headers: { ...ghHeaders, Accept: "application/vnd.github.raw+json" } },
							secret,
						);
						decoded = rawRes.body;
					}
					const win = sliceText(decoded, max_chars, offset);
					const out = {
						repo: cleanRepo,
						path: data.path,
						sha: data.sha,
						size: data.size,
						html_url: data.html_url,
						truncated: win.truncated,
						...(win.truncated || win.offset > 0
							? { total_chars: win.total_chars, offset: win.offset, next_offset: win.next_offset }
							: {}),
						content: win.text,
					};
					return { content: [{ type: "text", text: redact(JSON.stringify(out, null, 2), secret) }] };
				}

				if (action === "write") {
					const cleanRepo = assertRepo(repo);
					const cleanPath = encodeRepoPath(path);
					if (!cleanPath) throw new Error("path is required for action='write'");
					if (content == null) throw new Error("content is required for action='write'");

					const qBranch = branch ? `?ref=${encodeURIComponent(String(branch).trim())}` : "";
					const url = `https://api.github.com/repos/${cleanRepo}/contents/${cleanPath}`;
					let existingSha;
					const check = await fetchText(`${url}${qBranch}`, { headers: ghHeaders }, secret);
					if (check.ok) {
						try {
							const existing = JSON.parse(check.body);
							if (!Array.isArray(existing) && existing.sha) {
								existingSha = existing.sha;
							}
						} catch {
							/* ignore */
						}
					} else if (check.status !== 404) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ action, repo: cleanRepo, path, status: check.status, error: check.body }, null, 2), secret) }],
							isError: true,
						};
					}

					const bytes = new TextEncoder().encode(String(content));
					let bin = "";
					for (let i = 0; i < bytes.length; i += 0x8000) {
						bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
					}
					const b64 = btoa(bin);
					const displayPath = String(path).replace(/^\/+/, "");
					const payload = {
						message: message ? String(message) : `${existingSha ? "Update" : "Create"} ${displayPath}`,
						content: b64,
						...(existingSha ? { sha: existingSha } : {}),
						...(branch ? { branch: String(branch).trim() } : {}),
					};

					const putRes = await fetchText(
						url,
						{
							method: "PUT",
							headers: { ...ghHeaders, "Content-Type": "application/json" },
							body: JSON.stringify(payload),
						},
						secret,
					);
					const putData = JSON.parse(putRes.body);
					if (!putRes.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ action, repo: cleanRepo, path: displayPath, status: putRes.status, error: putData }, null, 2), secret) }],
							isError: true,
						};
					}
					const out = {
						repo: cleanRepo,
						path: putData.content?.path ?? displayPath,
						action: existingSha ? "updated" : "created",
						sha: putData.content?.sha ?? null,
						commit_sha: putData.commit?.sha ?? null,
						html_url: putData.content?.html_url ?? null,
					};
					return { content: [{ type: "text", text: redact(JSON.stringify(out, null, 2), secret) }] };
				}

				if (action === "search") {
					let qStr = String(query ?? "").trim();
					if (!qStr) throw new Error("query is required for action='search'");
					const kind = search_type === "repositories" ? "repositories" : "code";
					if (kind === "code" && repo && !qStr.includes("repo:")) {
						qStr = `${qStr} repo:${assertRepo(repo)}`;
					}
					const perPage = Math.min(100, Math.max(1, Number(max_results) || 20));
					const url = `https://api.github.com/search/${kind}?q=${encodeURIComponent(qStr)}&per_page=${perPage}`;
					const r = await fetchText(url, { headers: ghHeaders }, secret);
					const data = JSON.parse(r.body);
					if (!r.ok) {
						return {
							content: [{ type: "text", text: redact(JSON.stringify({ action, status: r.status, error: data }, null, 2), secret) }],
							isError: true,
						};
					}
					const items = (data.items || []).map((i) =>
						kind === "code"
							? {
									repo: i.repository?.full_name ?? null,
									path: i.path,
									sha: i.sha,
									html_url: i.html_url,
								}
							: {
									full_name: i.full_name,
									description: i.description ?? null,
									stars: i.stargazers_count,
									language: i.language ?? null,
									default_branch: i.default_branch ?? null,
									html_url: i.html_url,
								},
					);
					const out = { search_type: kind, query: qStr, total_count: data.total_count ?? items.length, items };
					return { content: [{ type: "text", text: formatPagedJson(out, max_chars, offset, secret) }] };
				}

				throw new Error(`Unsupported action: ${action}`);
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`github_repo error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "fetch_multi",
		description:
			"Fetch 1 to 10 URLs in parallel in one tool call. Supports mode ('text', 'markdown', 'raw') and per-URL max_chars_per_url. Failed URLs do not abort the batch.",
		inputSchema: {
			type: "object",
			properties: {
				urls: {
					type: "array",
					items: { type: "string", format: "uri" },
					minItems: 1,
					maxItems: 10,
					description: "List of 1-10 http(s) URLs to fetch in parallel",
				},
				mode: {
					type: "string",
					enum: ["raw", "text", "markdown"],
					description: "Output mode: 'text' (default for HTML), 'markdown', or 'raw' (default for non-HTML)",
				},
				max_chars_per_url: {
					type: "integer",
					minimum: 100,
					maximum: 50000,
					default: 8000,
					description: "Max body characters per URL (default 8000)",
				},
				headers_json: {
					type: "string",
					description: "Optional JSON object of extra request headers applied to all URLs",
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["urls"],
		},
		async run({ urls, mode, max_chars_per_url = 8000, headers_json, max_chars, offset }, env) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				if (!Array.isArray(urls) || urls.length === 0) {
					throw new Error("urls must be a non-empty array");
				}
				if (urls.length > 10) {
					throw new Error("Maximum 10 URLs per fetch_multi call");
				}
				let extra = {};
				if (headers_json) {
					extra = JSON.parse(headers_json);
				}
				const perUrlLimit = Math.min(50000, Math.max(100, Number(max_chars_per_url) || 8000));

				const settled = await Promise.allSettled(
					urls.map(async (rawUrl) => {
						const validUrl = assertValidUrl(rawUrl);
						const r = await fetchText(validUrl, { method: "GET", headers: extra }, secret);
						const ct = r.headers["content-type"] ?? null;
						const isHtml = Boolean(ct && /(text\/html|application\/xhtml\+xml)/i.test(ct));
						const usedMode = mode || (isHtml ? "text" : "raw");
						let title = null;
						let processed = r.body;
						if (usedMode === "text") {
							title = isHtml ? extractHtmlTitle(r.body) : null;
							processed = isHtml ? htmlToText(r.body) : r.body;
						} else if (usedMode === "markdown") {
							title = isHtml ? extractHtmlTitle(r.body) : null;
							processed = isHtml ? htmlToMarkdown(r.body) : r.body;
						}
						const win = sliceText(processed, perUrlLimit, 0);
						return {
							url: validUrl,
							final_url: r.finalUrl,
							status: r.status,
							ok: r.ok,
							...(r.ok ? {} : { reason: `${r.status} ${r.statusText}`.trim() }),
							mode: usedMode,
							...(title ? { title } : {}),
							content_type: ct,
							truncated: win.truncated,
							total_chars: win.total_chars,
							body: win.text,
						};
					}),
				);

				const results = settled.map((res, idx) =>
					res.status === "fulfilled"
						? res.value
						: {
								url: urls[idx],
								ok: false,
								error: redact(
									res.reason instanceof Error ? res.reason.message : String(res.reason),
									secret,
								),
							},
				);

				const text = formatPagedJson(
					{ count: results.length, results },
					max_chars,
					offset,
					secret,
				);
				return { content: [{ type: "text", text }] };
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`fetch_multi error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
	{
		name: "scratchpad",
		description:
			"Persistent Cloudflare KV scratchpad across sessions. Actions: 'write' (create/overwrite), 'read', 'edit' (find & replace text), 'append', 'delete' (remove key), 'list' (list keys/metadata).",
		inputSchema: {
			type: "object",
			properties: {
				action: {
					type: "string",
					enum: ["write", "read", "edit", "append", "delete", "list"],
					description: "Scratchpad operation",
				},
				key: {
					type: "string",
					description: "Note key (required for write/read/edit/append/delete; optional prefix filter for list)",
				},
				value: {
					type: "string",
					description: "Text content (required for write and append)",
				},
				old_text: {
					type: "string",
					description: "Exact substring to replace (required for edit)",
				},
				new_text: {
					type: "string",
					description: "Replacement text (for edit; use empty string to delete old_text)",
				},
				replace_all: {
					type: "boolean",
					default: false,
					description: "Replace all occurrences of old_text instead of only the first (for edit)",
				},
				ttl_seconds: {
					type: "integer",
					minimum: 60,
					description: "Optional expiration time in seconds (>= 60) for write/edit/append",
				},
				max_results: {
					type: "integer",
					minimum: 1,
					maximum: 1000,
					default: 100,
					description: "Max keys to return for action='list' (default 100)",
				},
				...LIMIT_SCHEMA_PROPS,
			},
			required: ["action"],
		},
		async run(
			{
				action,
				key,
				value,
				old_text,
				new_text = "",
				replace_all = false,
				ttl_seconds,
				max_results = 100,
				max_chars,
				offset,
			},
			env,
		) {
			const secret = env?.GITHUB_TOKEN || "";
			try {
				const kv = env?.STORE ? padKv(env.STORE) : null;
				if (!kv) {
					throw new Error("STORE KV namespace is not bound to this Worker");
				}
				const assertKey = (k) => {
					const clean = String(k ?? "").trim();
					if (!clean) throw new Error("key is required");
					if (clean.length > 512) throw new Error("key must be <= 512 characters");
					return clean;
				};
				const putOptions = (bytes) => {
					const opts = {
						metadata: {
							updated_at: new Date().toISOString(),
							bytes,
						},
					};
					if (ttl_seconds != null) {
						const ttl = Math.floor(Number(ttl_seconds));
						if (!Number.isFinite(ttl) || ttl < 60) {
							throw new Error("ttl_seconds must be >= 60");
						}
						opts.expirationTtl = ttl;
					}
					return opts;
				};

				if (action === "list") {
					const limit = Math.min(1000, Math.max(1, Number(max_results) || 100));
					const opts = { limit };
					if (key) opts.prefix = String(key).trim();
					const listed = await kv.list(opts);
					const keys = (listed.keys || []).map((k) => ({
						key: k.name,
						expiration: k.expiration ?? null,
						updated_at: k.metadata?.updated_at ?? null,
						bytes: k.metadata?.bytes ?? null,
					}));
					return {
						content: [
							{
								type: "text",
								text: formatPagedJson(
									{
										count: keys.length,
										list_complete: listed.list_complete,
										keys,
									},
									max_chars,
									offset,
									secret,
								),
							},
						],
					};
				}

				const k = assertKey(key);

				if (action === "write") {
					if (value == null) throw new Error("value is required for action='write'");
					const text = redact(String(value), secret);
					const bytes = new TextEncoder().encode(text).byteLength;
					await kv.put(k, text, putOptions(bytes));
					return {
						content: [
							{
								type: "text",
								text: JSON.stringify(
									{ action: "write", key: k, ok: true, bytes },
									null,
									2,
								),
							},
						],
					};
				}

				if (action === "read") {
					const { value: stored, metadata } = await kv.getWithMetadata(k, "text");
					if (stored === null) {
						return {
							content: [{ type: "text", text: `scratchpad key not found: ${k}` }],
							isError: true,
						};
					}
					const win = sliceText(stored, max_chars, offset);
					return {
						content: [
							{
								type: "text",
								text: redact(
									JSON.stringify(
										{
											key: k,
											updated_at: metadata?.updated_at ?? null,
											bytes: metadata?.bytes ?? new TextEncoder().encode(stored).byteLength,
											truncated: win.truncated,
											...(win.truncated || win.offset > 0
												? { total_chars: win.total_chars, offset: win.offset, next_offset: win.next_offset }
												: {}),
											value: win.text,
										},
										null,
										2,
									),
									secret,
								),
							},
						],
					};
				}

				if (action === "append") {
					if (value == null) throw new Error("value is required for action='append'");
					const existing = (await kv.get(k, "text")) ?? "";
					const nextVal = redact(existing + String(value), secret);
					const bytes = new TextEncoder().encode(nextVal).byteLength;
					await kv.put(k, nextVal, putOptions(bytes));
					return {
						content: [
							{
								type: "text",
								text: JSON.stringify(
									{ action: "append", key: k, ok: true, bytes, chars: nextVal.length },
									null,
									2,
								),
							},
						],
					};
				}

				if (action === "edit") {
					if (old_text == null || old_text === "") {
						throw new Error("old_text (non-empty) is required for action='edit'");
					}
					const existing = await kv.get(k, "text");
					if (existing === null) {
						return {
							content: [{ type: "text", text: `scratchpad key not found: ${k}` }],
							isError: true,
						};
					}
					const target = String(old_text);
					const replacement = redact(String(new_text ?? ""), secret);
					if (!existing.includes(target)) {
						return {
							content: [{ type: "text", text: `old_text not found in key "${k}"` }],
							isError: true,
						};
					}
					let updated;
					let replacements = 0;
					if (replace_all) {
						const parts = existing.split(target);
						replacements = parts.length - 1;
						updated = parts.join(replacement);
					} else {
						const idx = existing.indexOf(target);
						updated = existing.slice(0, idx) + replacement + existing.slice(idx + target.length);
						replacements = 1;
					}
					const bytes = new TextEncoder().encode(updated).byteLength;
					await kv.put(k, updated, putOptions(bytes));
					return {
						content: [
							{
								type: "text",
								text: JSON.stringify(
									{ action: "edit", key: k, ok: true, replacements, bytes },
									null,
									2,
								),
							},
						],
					};
				}

				if (action === "delete") {
					await kv.delete(k);
					return {
						content: [
							{
								type: "text",
								text: JSON.stringify({ action: "delete", key: k, ok: true }, null, 2),
							},
						],
					};
				}

				throw new Error(`Unsupported action: ${action}`);
			} catch (e) {
				return {
					content: [
						{
							type: "text",
							text: redact(
								`scratchpad error: ${e instanceof Error ? e.message : String(e)}`,
								secret,
							),
						},
					],
					isError: true,
				};
			}
		},
	},
];

export const GATEWAY_TOOLS = TOOLS.map((t) => ({ ...t, builtin: true }));
export const GATEWAY_NAMES = GATEWAY_TOOLS.map((t) => t.name);
