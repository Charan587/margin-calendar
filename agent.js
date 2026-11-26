/* ══════════════════════════════════════════════════════════
   THE AGENT
   The tool loop runs HERE, in the browser, because the tools
   mutate calendar state that only the browser holds. The FastAPI
   backend is a stateless proxy — it owns the API key and does one
   messages.create per round, nothing else.

   With no key configured the command bar falls back to a small
   deterministic parser so the prototype still demos offline.
   ══════════════════════════════════════════════════════════ */

/* The six things the agent may do to your calendar.
   Everything is reversible — that is what makes acting without
   asking acceptable. */
const TOOLS = [
  {
    name: "list_week",
    description:
      "Returns every event in the current week as JSON: id, day (0=Monday..4=Friday), " +
      "start (minutes after midnight), minutes, title, attendees, kind. " +
      "Call this first to find the id of an event the user named. Never guess an id.",
    input_schema: { type: "object", properties: {} },
    run: () => state.events.map(e => ({
      id: e.id, day: e.d, start: e.s, minutes: e.m,
      title: e.t, attendees: e.n, kind: e.k,
    })),
  },
  {
    name: "find_free_slot",
    description:
      "Returns the first free run of the requested length on a given day as " +
      "{start} in minutes after midnight, or {start:null} if the day is full. " +
      "Use this before creating or moving anything.",
    input_schema: {
      type: "object",
      properties: { day: { type: "number" }, minutes: { type: "number" } },
      required: ["day", "minutes"],
    },
    run: i => ({ start: findSlot(Number(i.day), Number(i.minutes)) }),
  },
  {
    name: "move_event",
    description: "Moves an event to a new day and start time.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "number" },
        day: { type: "number" },
        start: { type: "number", description: "minutes after midnight, e.g. 900 = 3pm" },
      },
      required: ["id", "day", "start"],
    },
    run: i => {
      if (!mMove(Number(i.id), Number(i.day), Number(i.start))) throw new Error("no event with that id");
      return { ok: true };
    },
  },
  {
    name: "create_event",
    description:
      "Adds an event. kind must be one of: focus (protected deep work), meeting, critical. " +
      "Use kind 'focus' for any heads-down or deep-work block the user asks for.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" }, day: { type: "number" },
        start: { type: "number" }, minutes: { type: "number" },
        kind: { type: "string" },
      },
      required: ["title", "day", "start", "minutes"],
    },
    run: i => {
      const e = mCreate({
        t: String(i.title), d: Number(i.day), s: Number(i.start),
        m: Number(i.minutes), k: String(i.kind || "meeting"), n: 1,
      });
      return { ok: true, id: e.id };
    },
  },
  {
    name: "cancel_event",
    description: "Removes an event and credits the time back to the user.",
    input_schema: {
      type: "object",
      properties: { id: { type: "number" } },
      required: ["id"],
    },
    run: i => {
      if (!mDelete(Number(i.id))) throw new Error("no event with that id");
      return { ok: true };
    },
  },
  {
    name: "resize_event",
    description: "Changes an event's length in minutes.",
    input_schema: {
      type: "object",
      properties: { id: { type: "number" }, minutes: { type: "number" } },
      required: ["id", "minutes"],
    },
    run: i => {
      if (!mResize(Number(i.id), Number(i.minutes))) throw new Error("no event with that id");
      return { ok: true };
    },
  },
];

const WIRE_TOOLS = TOOLS.map(({ run, ...t }) => t);
const RUN = Object.fromEntries(TOOLS.map(t => [t.name, t.run]));

const SYSTEM =
`You are Margin, the calendar agent for Maya Sridhar, VP Product at Northwind. You do not advise — you act, then report in one or two short human sentences.

Her quarter mandate, in priority order: ship Billing v2 (60% of her time), hire 2 staff engineers (25%), close 3 enterprise renewals (15%).

The week is Monday 30 November to Friday 4 December. day 0=Monday, 4=Friday. Times are minutes after midnight: 540=9am, 720=noon, 900=3pm, 1080=6pm. Working hours are 9am-6pm; keep 12-1pm clear for lunch unless told otherwise.

Rules:
- Always call list_week first to find real ids. Never guess an id.
- Do the thing. Don't ask permission for a reversible change — everything is undoable.
- Protect the mandate. If a request would bury Billing v2 further, do it but say so in half a sentence.
- Reply like a sharp chief of staff: plain, warm, specific. Never bullet points, never "I've successfully". Name what moved and where. Two sentences at most.`;

/* ── is a key configured? ─────────────────────────────────── */
let live = false;
fetch("api/health")
  .then(r => r.json())
  .then(h => {
    live = !!h.ready;
    document.getElementById("cmdState").textContent =
      live ? `powered by ${h.model}` : "no API key — basic parser";
  })
  .catch(() => { document.getElementById("cmdState").textContent = "offline — basic parser"; });

/* ── one round against the proxy ──────────────────────────── */
async function round(messages) {
  const res = await fetch("api/agent", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ system: SYSTEM, messages, tools: WIRE_TOOLS }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.json();
}

/* ── the agentic loop, browser-side ───────────────────────── */
let turns = [];
let busy = false;

async function runCommand(text) {
  if (busy || !text.trim()) return;
  say("user", text);
  if (!live) { fallback(text); return; }

  busy = true;
  const input = document.getElementById("cmdInput");
  input.value = ""; input.disabled = true;
  const bubble = say("agent", "Thinking…");

  turns.push({ role: "user", content: text });
  // keep the window short; the page owns the history, the server is stateless
  let messages = turns.slice(-8);

  try {
    for (let i = 0; i < 6; i++) {
      const reply = await round(messages);

      // thinking blocks must be echoed back unchanged on the same model
      messages = [...messages, { role: "assistant", content: reply.content }];

      if (reply.stop_reason !== "tool_use") {
        const said = reply.content.filter(b => b.type === "text").map(b => b.text).join("\n").trim();
        bubble.innerHTML = `<span class="who">Margin</span>${esc(said || "Done.")}`;
        turns.push({ role: "assistant", content: said });
        render();
        toast("Calendar updated", undo);
        return;
      }

      const results = [];
      for (const block of reply.content.filter(b => b.type === "tool_use")) {
        try {
          const out = await RUN[block.name](block.input || {});
          results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(out) });
        } catch (err) {
          results.push({ type: "tool_result", tool_use_id: block.id, content: `Error: ${err.message}`, is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
      bubble.innerHTML = `<span class="who">Margin</span>Working…`;
      render();
    }
    bubble.innerHTML = `<span class="who">Margin</span>That took more steps than I expected — say it a simpler way.`;
  } catch (err) {
    bubble.innerHTML = `<span class="who">Margin</span>${esc(err.message || "That didn't go through.")}`;
    render();
  } finally {
    busy = false; input.disabled = false; input.focus();
  }
}

/* ── one-shot, no tools: the decline notes ────────────────── */
async function draft(prompt) {
  if (!live) return null;
  try {
    const reply = await round([{ role: "user", content: prompt }]);
    return reply.content.filter(b => b.type === "text").map(b => b.text).join("\n").trim();
  } catch { return null; }
}

/* ── offline fallback ─────────────────────────────────────────
   A small deterministic parser so the prototype demos with no
   key. It handles the obvious shapes and nothing clever. */
function fallback(text) {
  const t = text.toLowerCase();
  const day = DAY_NAMES.findIndex(d => t.includes(d.toLowerCase()));
  const hm = t.match(/(\d{1,2})\s*(am|pm)/);
  const start = hm ? ((+hm[1] % 12) + (hm[2] === "pm" ? 12 : 0)) * 60 : null;

  if (/\b(block|protect|focus|heads.?down|deep work)\b/.test(t)) {
    const n = t.match(/(\d+)\s*(hour|hr)/);
    protectFocus(n ? +n[1] * 60 : 120);
    return;
  }
  const hit = state.events.find(e => t.includes(e.t.toLowerCase().split(" — ")[0]));
  if (hit && /\b(cancel|kill|drop|decline|remove)\b/.test(t)) {
    snapshot(); mDelete(hit.id);
    commit(`Cancelled ${hit.t} and took the ${hrs(hit.m)} back.`);
    return;
  }
  if (hit && day >= 0 && /\b(move|shift|push|reschedule)\b/.test(t)) {
    const slot = start ?? findSlot(day, hit.m);
    if (slot === null) { say("agent", `${DAY_NAMES[day]} is full. Tell me what to drop and I'll fit it.`); return; }
    snapshot(); mMove(hit.id, day, slot);
    commit(`Moved ${hit.t} to ${DAY_NAMES[day]} ${fmt(slot)}.`);
    return;
  }
  say("agent", "Set ANTHROPIC_API_KEY and restart, and I can handle that properly — without a key I only understand move, cancel and block focus time.");
}

/* ── wiring ───────────────────────────────────────────────── */
const CHIPS = [
  "Block 3 hours for Billing v2",
  "Wednesday is unbearable — fix it",
  "Cancel the Pipeline Sync",
  "Move my Thursday 1:1 to Friday",
];
document.getElementById("chips").innerHTML =
  CHIPS.map(c => `<button class="chip" type="button">${esc(c)}</button>`).join("");
document.querySelectorAll(".chip").forEach(b =>
  b.addEventListener("click", () => runCommand(b.textContent)));

document.getElementById("cmdSend").addEventListener("click", () => {
  const i = document.getElementById("cmdInput");
  const v = i.value; i.value = "";
  runCommand(v);
});
document.getElementById("cmdInput").addEventListener("keydown", e => {
  if (e.key === "Enter") document.getElementById("cmdSend").click();
});

render();
say("agent", "Morning. I went through next week — Wednesday is the problem, and Billing v2 is losing. Four things in the brief, all reversible.");
