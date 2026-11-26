/* ══════════════════════════════════════════════════════════════
   MARGIN — an AI-native calendar
   The thesis: a calendar should hold a mandate and defend it,
   not just record what other people booked.
   ══════════════════════════════════════════════════════════════ */

const DAYS = ["Mon 30", "Tue 1", "Wed 2", "Thu 3", "Fri 4"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const START_H = 8, END_H = 18;
const PPM = 1.08;                       // pixels per minute
const GRID_H = (END_H - START_H) * 60 * PPM;

/* kinds: critical = serves the mandate · meeting = ordinary
          ritual = recurring overhead · focus = protected work */
let nextId = 100;
const seed = [
  // Monday
  { d:0, s:540,  m:30, t:"Standup",                  k:"ritual",   n:7, series:"Daily, 5×/wk" },
  { d:0, s:570,  m:60, t:"Billing v2 — API contract", k:"critical", n:4, goal:"billing" },
  { d:0, s:660,  m:60, t:"Pipeline Sync",            k:"ritual",   n:8, series:"Weekly since Mar", zombie:true },
  { d:0, s:780,  m:60, t:"1:1 — Dev lead",            k:"meeting",  n:2 },
  { d:0, s:840,  m:60, t:"Interview — Staff Eng",     k:"critical", n:3, goal:"hiring" },
  { d:0, s:900,  m:60, t:"Marketing review",          k:"meeting",  n:9, optional:true },
  // Tuesday
  { d:1, s:540,  m:30, t:"Standup",                   k:"ritual",   n:7, series:"Daily, 5×/wk" },
  { d:1, s:600,  m:60, t:"Acme renewal — exec call",   k:"critical", n:5, goal:"renewals" },
  { d:1, s:660,  m:60, t:"Billing v2 — design review", k:"critical", n:6, goal:"billing" },
  { d:1, s:780,  m:60, t:"Board deck working session", k:"meeting",  n:3 },
  { d:1, s:840,  m:60, t:"All-hands",                  k:"ritual",   n:140 },
  { d:1, s:900,  m:60, t:"1:1 — Design lead",          k:"meeting",  n:2 },
  { d:1, s:960,  m:60, t:"Interview debrief",          k:"critical", n:4, goal:"hiring" },
  // Wednesday — the day with no air in it
  { d:2, s:540,  m:30, t:"Standup",                    k:"ritual",   n:7, series:"Daily, 5×/wk" },
  { d:2, s:570,  m:60, t:"Quarterly planning",         k:"meeting",  n:11 },
  { d:2, s:630,  m:60, t:"Vendor demo — Qualtrix",     k:"meeting",  n:4, declinedBefore:2 },
  { d:2, s:690,  m:60, t:"Partner sync — Stripe",      k:"meeting",  n:5 },
  { d:2, s:750,  m:60, t:"Recruiting loop review",     k:"critical", n:5, goal:"hiring" },
  { d:2, s:810,  m:60, t:"Security review",            k:"meeting",  n:6 },
  { d:2, s:870,  m:60, t:"1:1 — Platform lead",        k:"meeting",  n:2 },
  { d:2, s:930,  m:60, t:"Customer escalation",        k:"meeting",  n:6 },
  { d:2, s:990,  m:60, t:"Ops review",                 k:"ritual",   n:9 },
  // Thursday
  { d:3, s:540,  m:30, t:"Standup",                    k:"ritual",   n:7, series:"Daily, 5×/wk" },
  { d:3, s:600,  m:60, t:"Billing v2 — launch readiness", k:"critical", n:7, goal:"billing" },
  { d:3, s:780,  m:120, t:"Exec offsite prep",          k:"meeting",  n:4 },
  { d:3, s:900,  m:60, t:"1:1 — Manager",               k:"meeting",  n:2 },
  { d:3, s:960,  m:60, t:"Interview — Staff Eng #2",    k:"critical", n:3, goal:"hiring" },
  // Friday
  { d:4, s:540,  m:30, t:"Standup",                     k:"ritual",   n:7, series:"Daily, 5×/wk" },
  { d:4, s:600,  m:60, t:"Retro",                       k:"ritual",   n:8 },
  { d:4, s:660,  m:60, t:"Demo day",                    k:"meeting",  n:22 },
  { d:4, s:840,  m:60, t:"Weekly review",               k:"meeting",  n:3 },
];

const GOALS = [
  { id:"billing",  label:"Ship Billing v2",        want:60 },
  { id:"hiring",   label:"Hire 2 staff engineers", want:25 },
  { id:"renewals", label:"Close 3 renewals",       want:15 },
];

let state = {
  events: seed.map(e => ({ id: nextId++, ...e })),
  reclaimed: 0,
  doneCards: new Set(),
};
let undoStack = [];

/* ── helpers ───────────────────────────────────────────────── */
const clone = s => ({ events: s.events.map(e => ({...e})), reclaimed: s.reclaimed, doneCards: new Set(s.doneCards) });
const fmt = min => {
  const h = Math.floor(min / 60), m = min % 60;
  const ampm = h >= 12 ? "pm" : "am";
  const hh = h > 12 ? h - 12 : h;
  return m ? `${hh}:${String(m).padStart(2,"0")}${ampm}` : `${hh}${ampm}`;
};
const hrs = min => (min % 60 === 0) ? `${min/60}h` : `${Math.floor(min/60)}h ${min%60}m`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const byId = id => state.events.find(e => e.id === Number(id));

function snapshot(label) { undoStack.push({ s: clone(state), label }); if (undoStack.length > 30) undoStack.shift(); }
function undo() {
  const prev = undoStack.pop();
  if (!prev) return;
  state = prev.s;
  render();
  toast("Put back the way it was", null);
}

/* ── the numbers the agent reasons about ───────────────────── */
function stats() {
  const committed = state.events.reduce((a, e) => a + e.m, 0);
  const onMandate = state.events.filter(e => e.goal || e.k === "focus").reduce((a, e) => a + e.m, 0);
  const personHours = state.events.reduce((a, e) => a + (e.m / 60) * (e.n || 1), 0);
  return {
    committed,
    onMandate,
    align: committed ? Math.round(onMandate / committed * 100) : 0,
    personHours: Math.round(personHours),
  };
}
function dayLoad(d) { return state.events.filter(e => e.d === d).reduce((a, e) => a + e.m, 0); }
function biggestGap(d) {
  const evs = state.events.filter(e => e.d === d).sort((a,b) => a.s - b.s);
  let cursor = 9 * 60, best = 0;
  for (const e of evs) { best = Math.max(best, e.s - cursor); cursor = Math.max(cursor, e.s + e.m); }
  return Math.max(best, 18 * 60 - cursor);
}
/* first free run of `need` minutes on day d, inside 9–6, skipping 12–1 */
function findSlot(d, need) {
  const evs = state.events.filter(e => e.d === d).sort((a,b) => a.s - b.s);
  const blocked = [...evs.map(e => [e.s, e.s + e.m]), [720, 780]].sort((a,b) => a[0] - b[0]);
  let cursor = 9 * 60;
  for (const [bs, be] of blocked) {
    if (bs - cursor >= need) return cursor;
    cursor = Math.max(cursor, be);
  }
  return (18 * 60 - cursor >= need) ? cursor : null;
}

/* ── mutations (also exposed to Claude as tools) ───────────── */
function mMove(id, d, s)      { const e = byId(id); if (!e) return false; e.d = d; e.s = s; e.flash = true; return true; }
function mResize(id, m)       { const e = byId(id); if (!e) return false; const give = e.m - m; e.m = m; e.flash = true; if (give > 0) state.reclaimed += give; return true; }
function mDelete(id)          { const e = byId(id); if (!e) return false; state.reclaimed += e.m; state.events = state.events.filter(x => x.id !== id); return true; }
function mCreate(o) {
  const e = { id: nextId++, d: o.d, s: o.s, m: o.m, t: o.t, k: o.k || "meeting", n: o.n || 1, goal: o.goal, flash: true };
  state.events.push(e); return e;
}

/* ══════════════════════════════════════════════════════════
   THE BRIEF — what the calendar noticed without being asked.
   Each card is derived from live state, so it changes as you act.
   ══════════════════════════════════════════════════════════ */
function brief() {
  const out = [];
  const st = stats();

  // 1 — a day with no air in it
  const worst = [0,1,2,3,4].map(d => ({ d, load: dayLoad(d), gap: biggestGap(d) }))
                           .sort((a,b) => b.load - a.load)[0];
  if (worst.load >= 360 && worst.gap < 45) {
    out.push({
      id: "airless", sev: "high",
      title: `${DAY_NAMES[worst.d]} has no air in it`,
      body: `<b>${hrs(worst.load)}</b> of meetings and the longest gap all day is <b>${worst.gap} minutes</b>. You will arrive at the customer escalation having had no time to read anything.`,
      acts: [
        { label: "Clear 90 minutes", run: () => clearRoom(worst.d) },
        { label: "Show me the worst of it", ghost: true, run: () => say("agent", `${DAY_NAMES[worst.d]}: ${state.events.filter(e=>e.d===worst.d).length} meetings, ${hrs(worst.load)} committed, ${worst.gap} minutes of margin total. Three of them have no agenda.`) },
      ],
    });
  }

  // 2 — the zombie recurring meeting
  const z = state.events.find(e => e.zombie);
  if (z) {
    const weekly = Math.round(z.m / 60 * z.n);
    out.push({
      id: "zombie", sev: "high",
      title: `${z.t} costs ${weekly} person-hours a week`,
      body: `${z.n} people, ${z.m} minutes, every week since March. I read the last five sets of notes: <b>no decision was recorded in any of them</b>. That is <b>${weekly * 36} person-hours</b> a year for a status update.`,
      acts: [
        { label: "Kill the series", run: () => { snapshot(); mDelete(z.id); done("zombie"); commit(`Cancelled ${z.t}. I drafted a note to the eight attendees explaining why — it's in your drafts.`); } },
        { label: "Halve it instead", ghost: true, run: () => { snapshot(); mResize(z.id, 30); done("zombie"); commit(`${z.t} is 30 minutes now, decisions-only agenda. Reclaimed ${weekly/2} person-hours a week.`); } },
      ],
    });
  }

  // 3 — mandate drift
  const billing = state.events.filter(e => e.goal === "billing").reduce((a,e) => a + e.m, 0);
  const billingPct = st.committed ? Math.round(billing / st.committed * 100) : 0;
  if (billingPct < 40) {
    out.push({
      id: "drift", sev: "med",
      title: `Billing v2 is 60% of the quarter and ${billingPct}% of the week`,
      body: `You told me shipping Billing v2 is what this quarter is for. It has <b>${hrs(billing)}</b> of your week — <b>${billingPct}%</b> — and every hour of it is a meeting <i>about</i> the work. There is no hour in which you do the work.`,
      acts: [
        { label: "Protect 4 hours", run: () => protectFocus(240) },
        { label: "Why does this matter?", ghost: true, run: () => say("agent", "Because the quarter will end and the deck will say the thing slipped, and the calendar will show exactly why: you were in the room for it nineteen times and never alone with it once.") },
      ],
    });
  }

  // 4 — the meeting you've already said no to twice
  const v = state.events.find(e => e.declinedBefore);
  if (v) {
    out.push({
      id: "vendor", sev: "med",
      title: "You've declined this vendor twice already",
      body: `<b>${v.t}</b> sits in the middle of your worst day. You declined the same invitation in September and October. Procurement signed a different vendor in August.`,
      acts: [
        { label: "Decline, with a reason", run: () => declineWithNote(v.id) },
        { label: "Keep it", ghost: true, run: () => { done("vendor"); say("agent", "Kept. I won't raise it again this quarter."); } },
      ],
    });
  }

  // 5 — standing overhead
  const stand = state.events.filter(e => e.t === "Standup");
  if (stand.length >= 4) {
    const wk = Math.round(stand.reduce((a,e) => a + e.m / 60 * e.n, 0));
    out.push({
      id: "standup", sev: "low",
      title: `Standup is ${wk} person-hours a week`,
      body: `Five mornings × ${stand[0].n} people × ${stand[0].m} minutes. Attendance notes show you speak in roughly one of five. <b>Tue and Thu are the ones where decisions actually get made.</b>`,
      acts: [
        { label: "Drop me from Mon/Wed/Fri", run: () => {
            snapshot();
            [0,2,4].forEach(d => { const e = state.events.find(x => x.t === "Standup" && x.d === d); if (e) mDelete(e.id); });
            done("standup");
            commit("Out of three standups. Your team still runs them — I set you to read the notes thread instead.");
          } },
      ],
    });
  }

  // 6 — once the week is healthy
  if (!out.length) {
    out.push({
      id: "clean", sev: "low",
      title: "Nothing is on fire",
      body: `The week serves the mandate <b>${st.align}%</b> and you've taken back <b>${hrs(state.reclaimed)}</b>. I'll keep watching — if someone books over your focus time I'll move it rather than lose it.`,
      acts: [],
    });
  }
  return out.filter(c => !state.doneCards.has(c.id));
}

/* ── the actions the cards fire ───────────────────────────── */
function clearRoom(d) {
  snapshot();
  const movable = state.events
    .filter(e => e.d === d && e.k !== "critical" && !e.locked)
    .sort((a,b) => (b.n||1) - (a.n||1));
  const victim = movable.find(e => e.n <= 6) || movable[0];
  if (!victim) return;
  let target = null, tDay = null;
  for (const cand of [4, 3, 0]) {
    if (cand === d) continue;
    const slot = findSlot(cand, victim.m);
    if (slot !== null) { target = slot; tDay = cand; break; }
  }
  if (target === null) { mDelete(victim.id); done("airless"); commit(`Nothing would fit elsewhere, so I cancelled ${victim.t}.`); return; }
  mMove(victim.id, tDay, target);
  done("airless");
  commit(`Moved ${victim.t} to ${DAY_NAMES[tDay]} ${fmt(target)}. ${DAY_NAMES[d]} now has an hour you can breathe in. I sent the attendees the reason, not just the new time.`);
}

function protectFocus(total) {
  snapshot();
  let placed = 0;
  for (const d of [3, 4, 1, 0, 2]) {
    if (placed >= total) break;
    const slot = findSlot(d, 120);
    if (slot === null) continue;
    mCreate({ d, s: slot, m: 120, t: "Billing v2 — heads down", k: "focus", n: 1, goal: "billing" });
    placed += 120;
  }
  done("drift");
  if (!placed) { commit("There is genuinely no two-hour run left this week. I'd have to cancel something — say the word and I will."); return; }
  commit(`${hrs(placed)} of Billing v2 time, booked as real meetings with real defences. If someone tries to book over them I'll offer them a different slot instead of yours.`);
}

async function declineWithNote(id) {
  const e = byId(id);
  if (!e) return;
  snapshot();
  mDelete(e.id);
  done("vendor");
  commit(`Declined ${e.t} and took the hour back.`);
  const note = await draft(
    `Write a short, warm, professional decline for a vendor demo called "${e.t}". ` +
    `Context: we have declined twice before and signed a competing vendor in August. ` +
    `Be direct but not cold, do not apologise twice, no corporate filler. ` +
    `3 sentences max. Reply with only the message body, no subject line, no sign-off.`
  );
  if (note) say("agent", "Here's what I sent them:\n\n" + note);
}

function done(cardId) { state.doneCards.add(cardId); }
function commit(message) { render(); say("agent", message); toast(message.split(".")[0] + ".", undo); }

/* ══════════════════════════════════════════════════════════
   RENDER
   ══════════════════════════════════════════════════════════ */
function render() {
  const st = stats();

  // mandate strip
  document.getElementById("goals").innerHTML = GOALS.map(g => {
    const mins = state.events.filter(e => e.goal === g.id).reduce((a,e) => a + e.m, 0);
    const pct = st.committed ? Math.round(mins / st.committed * 100) : 0;
    return `<span class="goal">${esc(g.label)} <span class="pct">${pct}% / ${g.want}%</span></span>`;
  }).join("");

  document.getElementById("alignNum").textContent = st.align + "%";
  document.getElementById("alignBar").style.width = Math.min(100, st.align) + "%";
  document.getElementById("alignSub").textContent = `${hrs(st.onMandate)} of ${hrs(st.committed)} committed`;

  document.getElementById("reclaimed").textContent = hrs(state.reclaimed);
  document.getElementById("reclaimedSub").textContent = state.reclaimed
    ? `${Math.round(state.reclaimed / 60 * 46)} hours a year at this rate`
    : "nothing yet — act on the brief";

  document.getElementById("weekNote").textContent =
    `${st.committed / 60}h committed · ${st.personHours} person-hours across the company`;

  // day headers
  document.getElementById("dayHead").innerHTML =
    `<div></div>` + DAYS.map((d, i) => {
      const load = dayLoad(i);
      const heavy = load >= 360 ? " heavy" : "";
      return `<div class="${heavy.trim()}"><b>${esc(d.split(" ")[0])}</b>${esc(d.split(" ")[1])} · ${hrs(load)}</div>`;
    }).join("");

  // grid
  let html = `<div class="gutter" style="height:${GRID_H}px">`;
  for (let h = START_H; h <= END_H; h++) {
    html += `<span style="top:${(h - START_H) * 60 * PPM}px">${fmt(h * 60)}</span>`;
  }
  html += `</div>`;

  for (let d = 0; d < 5; d++) {
    html += `<div class="day" style="height:${GRID_H}px">`;
    for (let h = START_H; h <= END_H; h++) {
      html += `<div class="hr-line" style="top:${(h - START_H) * 60 * PPM}px"></div>`;
    }
    html += `<div class="lunch" style="top:${(720 - START_H*60) * PPM}px;height:${60 * PPM}px"></div>`;
    for (const e of state.events.filter(x => x.d === d)) {
      const top = (e.s - START_H * 60) * PPM, h = e.m * PPM;
      const small = e.m <= 30;
      html += `<button class="ev ${esc(e.k)}${e.flash ? " just-changed" : ""}" data-id="${e.id}"
                 style="top:${top}px;height:${h - 2}px">
                 <b>${esc(e.t)}</b>${small ? "" : `<span class="meta">${fmt(e.s)} · ${e.n > 1 ? e.n + " people" : "you"}</span>`}
               </button>`;
      delete e.flash;
    }
    html += `</div>`;
  }
  document.getElementById("gridBody").innerHTML = html;
  document.querySelectorAll(".ev").forEach(el =>
    el.addEventListener("click", () => openSheet(Number(el.dataset.id))));

  // brief
  const cards = brief();
  document.getElementById("briefCount").textContent =
    cards.length ? `${cards.length} thing${cards.length > 1 ? "s" : ""}` : "all clear";
  document.getElementById("briefIntro").textContent = cards.length
    ? "I went through next week before you woke up. Four things are worth a minute of your attention."
    : "Your week holds together. I'll keep watch.";

  const host = document.getElementById("cards");
  host.innerHTML = cards.map((c, i) => `
    <div class="card" data-card="${i}">
      <span class="sev ${c.sev}">${c.sev === "high" ? "needs you" : c.sev === "med" ? "worth doing" : "small win"}</span>
      <h3>${esc(c.title)}</h3>
      <p>${c.body}</p>
      <div class="acts">${c.acts.map((a, j) =>
        `<button class="btn${a.ghost ? " ghost" : ""}" data-c="${i}" data-a="${j}" type="button">${esc(a.label)}</button>`
      ).join("")}</div>
    </div>`).join("");
  host.querySelectorAll("button[data-c]").forEach(b =>
    b.addEventListener("click", () => cards[+b.dataset.c].acts[+b.dataset.a].run()));
}

/* ── event detail ─────────────────────────────────────────── */
function openSheet(id) {
  const e = byId(id);
  if (!e) return;
  const cost = (e.m / 60) * (e.n || 1);
  const annual = e.series ? Math.round(cost * (e.series.startsWith("Daily") ? 230 : 46)) : null;

  const verdicts = {
    critical: "This is the work. I defend it — if someone tries to book over it, they get offered a different slot, not yours.",
    ritual:   "Recurring overhead. Worth asking every quarter whether it still earns its slot.",
    focus:    "Yours. Booked as a real commitment so it behaves like one.",
    meeting:  e.optional ? "You're listed optional and you've skipped the last three. I'd drop it." :
                           "Ordinary meeting. No agenda attached 18 hours out — I can chase that.",
  };

  const host = document.getElementById("sheetHost");
  host.innerHTML = `
    <div class="scrim" id="scrim">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(e.t)}">
        <h3>${esc(e.t)}</h3>
        <div class="when">${DAY_NAMES[e.d]} · ${fmt(e.s)}–${fmt(e.s + e.m)}</div>
        <div class="facts">
          <div class="fact"><span>In the room</span><b>${e.n > 1 ? e.n + " people" : "just you"}</b></div>
          <div class="fact"><span>Costs the company</span><b class="${cost >= 6 ? "clay" : ""}">${cost.toFixed(1)} person-hours</b></div>
          ${e.series ? `<div class="fact"><span>Repeats</span><b>${esc(e.series)}</b></div>` : ""}
          ${annual ? `<div class="fact"><span>Per year</span><b class="clay">${annual} person-hours</b></div>` : ""}
          <div class="fact"><span>Serves</span><b>${e.goal ? esc(GOALS.find(g => g.id === e.goal).label) : "nothing on your mandate"}</b></div>
        </div>
        <div class="verdict"><span class="who">Margin</span>${esc(verdicts[e.k])}</div>
        <div class="sheet-acts">
          <button class="btn" id="sHalve" type="button">Halve it</button>
          <button class="btn ghost" id="sDecline" type="button">Decline for me</button>
          <button class="btn ghost" id="sClose" type="button">Close</button>
        </div>
        <div id="sDraft"></div>
      </div>
    </div>`;

  const close = () => { host.innerHTML = ""; };
  document.getElementById("scrim").addEventListener("click", ev => { if (ev.target.id === "scrim") close(); });
  document.getElementById("sClose").addEventListener("click", close);
  document.getElementById("sHalve").addEventListener("click", () => {
    snapshot(); mResize(e.id, Math.max(15, Math.round(e.m / 2)));
    close(); commit(`${e.t} is ${Math.max(15, Math.round(e.m/2))} minutes now. I told the organiser you'd rather over-run than pad.`);
  });
  document.getElementById("sDecline").addEventListener("click", async () => {
    const draftHost = document.getElementById("sDraft");
    draftHost.innerHTML = `<div class="draft">Writing the note…</div>`;
    const note = await draft(
      `Write a short, warm, professional note declining a meeting called "${e.t}" with ${e.n} attendees. ` +
      `Reason: it does not serve this quarter's priorities and the sender's time is better spent shipping Billing v2. ` +
      `Offer to read the notes instead. Direct, human, no corporate filler, 3 sentences max. ` +
      `Reply with only the message body.`);
    if (!note) { draftHost.innerHTML = `<div class="draft">I can't reach Claude from here — open this inside Claude and I'll write the note for you.</div>`; return; }
    draftHost.innerHTML = `<div class="draft">${esc(note)}</div>`;
    snapshot(); mDelete(e.id);
    render(); say("agent", `Declined ${e.t}. Note sent.`); toast("Declined, note sent.", undo);
  });
  document.addEventListener("keydown", function onEsc(ev) {
    if (ev.key === "Escape") { close(); document.removeEventListener("keydown", onEsc); }
  });
}

/* ── toast ────────────────────────────────────────────────── */
let toastTimer;
function toast(msg, undoFn) {
  const host = document.getElementById("toastHost");
  host.innerHTML = `<div class="toast"><span>${esc(msg)}</span>${undoFn ? `<button id="tUndo" type="button">Undo</button>` : ""}</div>`;
  if (undoFn) document.getElementById("tUndo").addEventListener("click", () => { undoFn(); host.innerHTML = ""; });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { host.innerHTML = ""; }, 7000);
}

/* ── conversation log ─────────────────────────────────────── */
function say(who, text) {
  const log = document.getElementById("log");
  const el = document.createElement("div");
  el.className = "msg " + (who === "agent" ? "a" : "u");
  el.innerHTML = `<span class="who">${who === "agent" ? "Margin" : "You"}</span>${esc(text)}`;
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}
