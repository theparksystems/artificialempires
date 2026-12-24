#!/usr/bin/env node
"use strict";
/*
 * ARTIFICIAL EMPIRE by PARKSystems
 * A tight empire game where each rival leader can be a different local
 * Ollama model, including custom models you made yourself.
 *
 * Run:  node empire.js
 * Then your browser opens. Node 18+. No npm install. Ollama optional:
 * with zero models the built in governors play the full game.
 *
 * The engine (engine.js) owns all math and rules. Models only talk and
 * pick from legal options the engine offers.
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");

function failStart(msg) {
  console.error("Artificial Empire: " + msg);
  process.exit(1);
}

const portRaw = (process.env.CIV_PORT || "8768").trim();
if (!/^\d+$/.test(portRaw) || Number(portRaw) < 1 || Number(portRaw) > 65535) {
  failStart("CIV_PORT must be a whole number from 1 to 65535, got \"" + portRaw +
    "\". Leave it unset for 8768.");
}
const PORT = Number(portRaw);

// Ollama's own OLLAMA_HOST is usually host:port with no scheme. Accept
// that form and the full URL form, and strip every trailing slash. A
// value that is not a usable address does not stop the game: zero
// models is a full game, so it is named plainly and governors play.
function normalizeOllama(raw) {
  let value = (raw || "http://127.0.0.1:11434").trim().replace(/\/+$/, "");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = "http://" + value;
  let url;
  try { url = new URL(value); } catch (e) { return null; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return value;
}
const OLLAMA = normalizeOllama(process.env.OLLAMA_HOST);
const OLLAMA_BAD = OLLAMA ? null :
  "OLLAMA_HOST is not a usable address: \"" + process.env.OLLAMA_HOST +
  "\". Try 127.0.0.1:11434. The built in governors still play the full game.";
const FILES = { "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/engine.js": ["engine.js", "text/javascript; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/screens.js": ["screens.js", "text/javascript; charset=utf-8"] };

function send(res, code, type, body) {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}
const json = (res, code, obj) => send(res, code, "application/json", JSON.stringify(obj));

// The game is a local tool. Refuse API requests that arrive under some
// other site's name (DNS rebinding) or from another site's page (a
// drive by page making your Ollama generate). The page itself is same
// origin, and tools with no Origin header still work.
function localRequest(req) {
  const host = String(req.headers.host || "").toLowerCase();
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return false;
  const origin = req.headers.origin;
  if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(origin)) return false;
  return true;
}

// Read a request body with a hard cap. Oversize gets a plain 413 the
// page can show, never a dropped socket.
function readBody(req, res, cap, done) {
  let body = "", bytes = 0, refused = false;
  req.on("data", c => {
    bytes += c.length;
    if (bytes > cap) {
      if (!refused) { refused = true; json(res, 413, { error: "Request too large" }); }
      return;
    }
    body += c;
  });
  req.on("end", () => { if (!refused) done(body); });
}

async function ollama(pathname, options, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try { return await fetch(OLLAMA + pathname, Object.assign({ signal: ctl.signal }, options || {})); }
  finally { clearTimeout(t); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (req.method === "GET" && FILES[url.pathname]) {
    const [file, type] = FILES[url.pathname];
    try { return send(res, 200, type, fs.readFileSync(path.join(__dirname, file))); }
    catch (e) { return send(res, 500, "text/plain", "Missing game file: " + file + ". Keep the whole folder together."); }
  }
  if (url.pathname.startsWith("/api/") && !localRequest(req)) {
    return json(res, 403, { ok: false, error: "Local requests only" });
  }
  if (req.method === "GET" && url.pathname === "/api/models") {
    if (OLLAMA_BAD) return json(res, 200, { ok: false, models: [], error: OLLAMA_BAD });
    try {
      const r = await ollama("/api/tags", null, 4000);
      if (!r.ok) return json(res, 200, { ok: false, models: [], host: OLLAMA, error: "Ollama answered " + r.status });
      let data;
      try { data = await r.json(); } catch (e) { data = null; }
      if (!data || !Array.isArray(data.models)) {
        return json(res, 200, { ok: false, models: [], host: OLLAMA,
          error: "Something answered at " + OLLAMA + " but it is not Ollama. " +
            "The built in governors still play the full game." });
      }
      const modelInfo = data.models
        .filter(m => m && typeof m.name === "string" && m.name)
        .map(m => ({
          name: m.name, size: Number(m.size) || 0,
          params: (m.details && typeof m.details.parameter_size === "string") ? m.details.parameter_size : "",
          quant: (m.details && typeof m.details.quantization_level === "string") ? m.details.quantization_level : "" }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return json(res, 200, { ok: true, models: modelInfo.map(m => m.name), modelInfo, host: OLLAMA });
    } catch (e) {
      return json(res, 200, { ok: false, models: [], host: OLLAMA,
        error: "No Ollama at " + OLLAMA + ". The built in governors still play the full game." });
    }
  }
  if (req.method === "POST" && url.pathname === "/api/warmup") {
    readBody(req, res, 4096, async body => {
      let p; try { p = JSON.parse(body); } catch (e) { return json(res, 400, { error: "Bad JSON" }); }
      if (!p || typeof p.model !== "string" || !p.model || p.model.length > 200)
        return json(res, 400, { error: "Bad warmup payload" });
      if (OLLAMA_BAD) return json(res, 502, { ok: false, error: OLLAMA_BAD });
      try {
        // Empty prompt is Ollama's load only call. Same context as councils,
        // so the warm copy is the copy the game actually uses.
        const r = await ollama("/api/generate", { method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: p.model, prompt: "", stream: false,
            keep_alive: "30m", options: { num_ctx: 4096 } }) }, 120000);
        const text = await r.text().catch(() => ""); // headers are not a loaded model; wait for the load call to finish
        if (r.ok) return json(res, 200, { ok: true });
        let detail = "";
        try { detail = JSON.parse(text).error || ""; } catch (e) { /* plain status below */ }
        return json(res, 502, { ok: false,
          error: typeof detail === "string" && detail ? detail : "Ollama answered " + r.status });
      } catch (e) { return json(res, 504, { ok: false, error: "Ollama unreachable" }); }
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/chat") {
    readBody(req, res, 65536, async body => {
      let p;
      try { p = JSON.parse(body); } catch (e) { return json(res, 400, { error: "Bad JSON" }); }
      if (!p || typeof p.model !== "string" || !p.model || p.model.length > 200 ||
          !Array.isArray(p.messages) || !p.messages.length || p.messages.length > 8 ||
          p.messages.some(m => !m || !["system", "user", "assistant"].includes(m.role) ||
            typeof m.content !== "string" || m.content.length > 12000))
        return json(res, 400, { error: "Bad chat payload" });
      const timeoutMs = Math.max(3000, Math.min(240000, Number(p.timeoutMs) || 60000));
      const stage = p.stage === "decision" ? "decision" : "chat";
      const payload = { model: p.model, messages: p.messages, keep_alive: "30m", stream: true,
        // Decision output is one plain option id. JSON mode made the model
        // spend tokens on braces and a key, and the old non streaming call
        // hid every timing until the end. 8 tokens fits the longest id.
        options: stage === "decision"
          ? { temperature: 0.2, num_predict: 8, num_ctx: 4096 }
          : { temperature: 0.85, num_predict: 50, num_ctx: 4096 } };
      // Timeout means silence, not total time, and it is ONLY an abort.
      // Nothing here waits for it: headers and a "sent" event flush to the
      // browser before Ollama is even contacted, then every token is
      // written as it arrives. NoDelay stops Nagle holding small chunks.
      const ctl = new AbortController();
      const t0 = Date.now();
      let timer = null, sawToken = false;
      const arm = ms => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), ms); };
      // If the browser goes away before the answer finishes, stop the
      // upstream call too, so Ollama does not keep generating for nobody.
      let clientGone = false;
      res.on("close", () => { if (!res.writableEnded) { clientGone = true; ctl.abort(); } });
      if (res.socket) res.socket.setNoDelay(true);
      res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      res.flushHeaders();
      const emit = o => { if (!clientGone && !res.destroyed && !res.writableEnded)
        res.write(JSON.stringify(Object.assign({ serverMs: Date.now() - t0 }, o)) + "\n"); };
      emit({ type: "sent", stage, model: p.model });
      if (OLLAMA_BAD) { emit({ type: "error", error: OLLAMA_BAD }); return res.end(); }
      try {
        arm(timeoutMs);
        const r = await fetch(OLLAMA + "/api/chat", { method: "POST", signal: ctl.signal,
          headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        emit({ type: "ollama_headers", status: r.status });
        if (!r.ok) { clearTimeout(timer);
          const data = await r.json().catch(() => ({}));
          emit({ type: "error", error: (data && data.error) || ("Ollama answered " + r.status) });
          return res.end(); }
        const dec = new TextDecoder(); let buf = "";
        const handle = line => {
          if (!line.trim()) return;
          let d; try { d = JSON.parse(line); } catch (e) { return; }
          if (d.error) { emit({ type: "error", error: String(d.error) }); return; }
          const t = (d.message && d.message.content) || "";
          if (t) { sawToken = true; arm(20000); emit({ type: "token", text: t }); }
          if (d.done) {
            const ns = x => x != null && Number.isFinite(Number(x)) ? Number(x) / 1e6 : null;
            emit({ type: "metrics", doneReason: d.done_reason || null,
              ollamaTotalMs: ns(d.total_duration), loadMs: ns(d.load_duration),
              promptEvalCount: d.prompt_eval_count ?? null, promptEvalMs: ns(d.prompt_eval_duration),
              evalCount: d.eval_count ?? null, evalMs: ns(d.eval_duration) });
          }
        };
        for await (const chunk of r.body) {
          buf += dec.decode(chunk, { stream: true });
          let n;
          while ((n = buf.indexOf("\n")) >= 0) { handle(buf.slice(0, n)); buf = buf.slice(n + 1); }
        }
        handle(buf);
        clearTimeout(timer); return res.end();
      } catch (e) {
        clearTimeout(timer);
        const timedOut = e && (e.name === "AbortError" || /abort/i.test(String(e.message)));
        emit({ type: "error", error: timedOut
          ? (sawToken ? "timed out, no token for 20s"
                      : "timed out after " + Math.round(timeoutMs / 1000) + "s with no first token, model load included")
          : "Ollama unreachable" });
        return res.end();
      }
    });
    return;
  }
  send(res, 404, "text/plain", "Not found");
});

server.on("error", e => {
  if (e.code === "EADDRINUSE")
    console.error("Port " + PORT + " is already in use. Artificial Empire may already be running.\n" +
      "Open http://127.0.0.1:" + PORT + " or close the old window. Another port: CIV_PORT=8769 node empire.js (Windows: set CIV_PORT=8769, then node empire.js)");
  else console.error("Could not start: " + e.message);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => {
  const url = "http://127.0.0.1:" + PORT;
  console.log("ARTIFICIAL EMPIRE at " + url + "  (Ollama: " + OLLAMA + ", optional)");
  if (!process.env.EMPIRE_NO_OPEN) {
    const cmd = process.platform === "win32" ? 'start "" "' + url + '"'
      : process.platform === "darwin" ? 'open "' + url + '"' : 'xdg-open "' + url + '"';
    exec(cmd, () => {});
  }
});
