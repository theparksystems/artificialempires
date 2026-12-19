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

const PORT = (() => { const p = parseInt(process.env.CIV_PORT || "8768", 10);
  return Number.isInteger(p) && p > 0 && p < 65536 ? p : 8768; })();
const OLLAMA = (process.env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/+$/, "");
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
  if (req.method === "GET" && url.pathname === "/api/models") {
    try {
      const r = await ollama("/api/tags", null, 4000);
      if (!r.ok) return json(res, 200, { ok: false, models: [], error: "Ollama answered " + r.status });
      const data = await r.json();
      const modelInfo = (data.models || []).filter(m => m && m.name).map(m => ({
        name: m.name, size: Number(m.size) || 0,
        params: (m.details && m.details.parameter_size) || "",
        quant: (m.details && m.details.quantization_level) || "" }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return json(res, 200, { ok: true, models: modelInfo.map(m => m.name), modelInfo, host: OLLAMA });
    } catch (e) {
      return json(res, 200, { ok: false, models: [], host: OLLAMA,
        error: "No Ollama at " + OLLAMA + ". The built in governors still play the full game." });
    }
  }
  if (req.method === "POST" && url.pathname === "/api/warmup") {
    let body = "";
    req.on("data", c => { body += c; if (body.length > 4096) req.destroy(); });
    req.on("end", async () => {
      let p; try { p = JSON.parse(body); } catch (e) { return json(res, 400, { error: "Bad JSON" }); }
      if (!p || typeof p.model !== "string" || !p.model || p.model.length > 200)
        return json(res, 400, { error: "Bad warmup payload" });
      try {
        // Empty prompt is Ollama's load only call. Same context as councils,
        // so the warm copy is the copy the game actually uses.
        const r = await ollama("/api/generate", { method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: p.model, prompt: "", stream: false,
            keep_alive: "30m", options: { num_ctx: 4096 } }) }, 120000);
        await r.text().catch(() => ""); // headers are not a loaded model; wait for the load call to finish
        return json(res, r.ok ? 200 : 502, { ok: r.ok });
      } catch (e) { return json(res, 504, { ok: false }); }
    });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/chat") {
    let body = "";
    req.on("data", c => { body += c; if (body.length > 65536) req.destroy(); });
    req.on("end", async () => {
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
      if (res.socket) res.socket.setNoDelay(true);
      res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
      res.flushHeaders();
      const emit = o => res.write(JSON.stringify(Object.assign({ serverMs: Date.now() - t0 }, o)) + "\n");
      emit({ type: "sent", stage, model: p.model });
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
