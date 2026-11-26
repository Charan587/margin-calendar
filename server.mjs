/**
 * Margin — static host + a stateless proxy to the Claude API.
 *
 * The agent loop deliberately does NOT live here. Its tools mutate calendar
 * state that only the browser holds, so the browser owns the loop and this
 * server does exactly one thing per request: forward a messages.create call
 * with the API key attached, and hand the raw response back.
 *
 *   node server.mjs            → http://localhost:5173
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const PORT = Number(process.env.PORT || 5173);
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5";
const PUBLIC = join(fileURLToPath(new URL(".", import.meta.url)), "public");

const hasKey = Boolean(process.env.ANTHROPIC_API_KEY);
const client = hasKey ? new Anthropic() : null;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

const json = (res, code, body) => {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const readBody = req => new Promise((resolve, reject) => {
  let raw = "";
  req.on("data", c => {
    raw += c;
    if (raw.length > 1e6) { reject(new Error("payload too large")); req.destroy(); }
  });
  req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch (e) { reject(e); } });
  req.on("error", reject);
});

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/health") {
    return json(res, 200, { ready: hasKey, model: hasKey ? MODEL : null });
  }

  if (url.pathname === "/api/agent" && req.method === "POST") {
    if (!client) return json(res, 503, { error: "ANTHROPIC_API_KEY is not set — see README" });
    try {
      const { system, messages, tools } = await readBody(req);
      if (!Array.isArray(messages) || !messages.length) {
        return json(res, 400, { error: "messages must be a non-empty array" });
      }
      const reply = await client.messages.create({
        model: MODEL,
        max_tokens: 8000,
        thinking: { type: "adaptive" },
        // low effort: fewer, more consolidated tool calls and terser
        // confirmations — which is exactly the register this UI wants.
        output_config: { effort: "low" },
        system,
        tools,
        messages,
      });
      return json(res, 200, {
        content: reply.content,
        stop_reason: reply.stop_reason,
        usage: reply.usage,
      });
    } catch (err) {
      const code = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
      console.error("[agent]", err?.message || err);
      return json(res, code, { error: err?.message || "upstream error" });
    }
  }

  // static files, confined to public/
  const rel = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
  const file = join(PUBLIC, normalize(rel));
  if (!file.startsWith(PUBLIC)) return json(res, 403, { error: "nope" });
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" }).end("not found");
  }
});

server.listen(PORT, () => {
  console.log(`\n  Margin → http://localhost:${PORT}`);
  console.log(hasKey
    ? `  Claude: ${MODEL}\n`
    : `  No ANTHROPIC_API_KEY — the command bar falls back to the offline parser.\n`);
});
