# Margin

**An AI-native calendar that holds your quarter's mandate and defends it.**

Google Calendar case study — working prototype + thought process.

```bash
cp .env.example .env     # add your ANTHROPIC_API_KEY
./run.sh                 # → http://localhost:5173
```

<details><summary>or by hand</summary>

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 5173
```
</details>

The app runs without a key. The brief, the cost arithmetic, the one-click
actions and undo all work offline; only the natural-language command bar
falls back to a small parser.

---

## 1. The problem

Open any business user's calendar on a Monday and you are looking at a record
of **other people's decisions**. Someone needed an hour. They found a white
rectangle. They took it. The calendar helped them — it showed them the gap,
checked your working hours, found a room, sent the invite.

At no point did anything in the system ask whether the meeting should exist.

That is not a gap in the product. It *is* the product. Calendar was designed as
a shared ledger: a neutral surface where commitments get recorded so two people
don't book the same room. It is extremely good at that. But a ledger has no
opinion, and a VP of Product with 34 meeting-hours in a 40-hour week does not
need a better ledger.

> Every scheduling feature ever shipped makes it **easier to take someone's
> time**. None of them makes it harder. That asymmetry is the whole opportunity.

### The thing nobody prices

One ordinary meeting from the demo week — a weekly pipeline sync, the most
common object in corporate life:

| | |
|---|---:|
| What the grid shows you | 1 hour |
| People in the room | × 8 |
| Weeks per year it recurs | × 46 |
| Decisions recorded in the last 5 sessions | 0 |
| **True annual cost** | **368 person-hours** |

A fifth of an engineer's year, on a status update that produces no decisions.
Every company has four or five of these. Nobody kills them, because killing one
requires someone to notice, do the arithmetic, and then absorb the social cost
of being the person who said it out loud.

**The calendar is the only system in the company that knows this number, and
the only one that never shows it to anyone.**

---

## 2. Why a chatbot isn't the answer

The lazy reading of "AI-native calendar" is a chat box that books meetings when
you describe them. That is a calendar with an AI feature, and it is worth maybe
1.2×, not 10× — it accelerates the thing that was already too easy. Arguably it
makes the asymmetry worse: now people can take your time in natural language too.

A genuinely AI-native calendar changes the **default**. Today your time is free
unless you defend it. It should be *spoken for unless something earns it*.

Four shifts follow, and all four are in the prototype.

### 1 — The calendar holds a mandate

You state once what the quarter is for — ship Billing v2, hire two engineers,
close three renewals — with rough weights. Everything after that is measured
against that statement. The top of the app is not "today's agenda," it is *how
much of your week serves the thing you said mattered.* The demo week opens at **24%**.

### 2 — It acts, then reports

"Here are five available slots" is work handed back to you. The agent moves the
meeting, drafts the note to the attendees, and tells you in one sentence what it
did. Every action is undoable — and that is precisely what makes acting without
asking acceptable. The trust comes from reversibility, not from confirmation
dialogs.

### 3 — Focus time is a real commitment

Today "focus time" is a block you create and then surrender the moment someone
needs the slot. Here it behaves like a meeting with a person in it: a booking
attempt gets offered an alternative, not your block. Deep work loses every
negotiation because it has no advocate in the room. Now it has one.

### 4 — Nothing recurring is permanent

A recurring meeting is currently the most durable object a company can create —
it outlives the project, the team, and usually the person who set it up. The
agent audits them on attendance, decisions recorded and person-hours burned,
with a one-click path to halve or end the series and the note already written.

---

## 3. The interface decision I'd defend hardest

There was a real fork: chat-first, or keep the grid. Chat-first is more
obviously "AI-native" and it demos beautifully. I kept the grid.

People hold their week **spatially**. "Thursday afternoon is bad" is a shape you
see, not a list you read. A chat-only calendar forces you to *query* for
information you could have absorbed at a glance — a step backwards wearing a
futuristic hat.

So the grid stays and carries the state. The agent sits beside it with a
standing brief. The command bar is for intent that is awkward to express by
clicking: *"Wednesday is unbearable, fix it."*

What changed is **who moves first**. In Google Calendar you open the app and
start doing. Here the agent has already been through the week before you got
there, and the first thing you see is what it found.

---

## 4. What this replaces

| Google Calendar today | Margin |
|---|---|
| "Find a Time" — shows you everyone's gaps | Asks whether the meeting earned an hour first |
| Working hours — a soft boundary people book through | A mandate the calendar actively defends |
| A meeting costs "1 hour" | A meeting costs 8 person-hours, 368 a year |
| Recurring until someone deletes it | Audited quarterly, cancellation note pre-written |
| You are the scheduling API for your colleagues | The agent negotiates and reports back |

---

## 5. How you'd know it worked

The failure mode of a product like this is a dashboard nobody acts on, so the
metrics are behavioural, not perceptual. I would not ship a satisfaction survey.

- **Hours returned per user per week** — the headline. Meetings declined,
  shortened or ended, in reclaimed calendar time. Target: 4+ by week six.
- **Mandate alignment** — share of committed hours serving a stated goal. The
  demo week starts at 24%; a healthy week is above 55%.
- **Recurring-meeting mortality** — how many zombie series actually die. Near
  zero means the audit is read and ignored, and the feature is decoration.
- **Longest unbroken focus run** — four 25-minute gaps are not two hours of
  thinking. This is the number that reflects whether a day actually got better.
- **Counter-metric: reversal rate** — how often the user undoes the agent. Above
  ~15% it is acting on a model of the user it hasn't earned; pull it back to
  proposing until the number comes down.

---

## 6. What I deliberately didn't build

- **Silent auto-decline.** The agent acts freely on *your* calendar because you
  can undo it. Acting on other people's expectations is a different trust
  threshold — earned over months, not granted on day one.
- **Cross-user optimisation.** Org-wide scheduling is the obvious next slide and
  it is where this becomes surveillance. *"Your manager's calendar shows you in
  31% fewer decision meetings"* is a sentence that ends careers. The agent works
  for the person whose calendar it is, full stop.
- **Email and document ingestion.** Genuinely the biggest unlock — a meeting's
  real purpose lives in the thread that spawned it. Out of scope here, and it
  multiplies the privacy surface considerably.
- **A mobile app.** Only the brief needs to be mobile. It is one screen, and it
  is the part a business user would actually read at 8am.

## 7. Where it breaks

**The mandate goes stale.** Everything depends on the stated priorities being
true. They drift silently, and an agent confidently optimising for last
quarter's goals is worse than no agent. Mitigation: when behaviour and mandate
diverge for two weeks running, the agent asks which one is wrong rather than
assuming it's the calendar.

**Confident, wrong, and fast.** An agent with write access that misreads an
instruction damages real relationships in seconds. Undo fixes your calendar; it
does not unsend a note to eight people. Every outbound message here is drafted
and shown. In production I'd hold anything that leaves the building behind one
confirm until the reversal rate proves it is safe.

**It makes you the difficult one.** The agent's value comes from declining
things. Too aggressive and the user pays a social cost the product never sees —
and the first thing they do is turn it off. Hence decline notes that are warm
and specific rather than templated, and an agent that names what it protected
rather than just saying no.

---

## 8. How it's built

```
main.py             FastAPI: static host + a stateless proxy to the Claude API
requirements.txt
run.sh              venv, deps, serve — one command
public/
  index.html        the shell
  styles.css        one token system, light + dark
  app.js            state, the week grid, the brief, actions, undo
  agent.js          tool definitions and the agentic loop
```

**The agent loop runs in the browser, not the server.** Its tools mutate
calendar state that only the browser holds, so the browser owns the loop and
`main.py` does exactly one thing per request: forward a `messages.create` call
with the key attached and hand back the raw response. The backend is stateless
and holds no calendar — which also means it scales flat and any instance can
serve any turn.

This is why the SDK's tool runner isn't used: its `run()` callbacks would
execute server-side, where there is no calendar to mutate.

| Route | |
|---|---|
| `GET /api/health` | whether a key is configured — drives the fallback |
| `POST /api/agent` | one round: system + messages + tools in, raw blocks out |
| `/*` | the static app |

Six tools, and the model chooses which to call:

| Tool | Does |
|---|---|
| `list_week` | Read the week — called first, so ids are never guessed |
| `find_free_slot` | First free run of N minutes on a day |
| `move_event` | Reschedule |
| `create_event` | Add, including protected focus blocks |
| `cancel_event` | Remove, crediting the time back |
| `resize_event` | Shorten or lengthen |

Model: `claude-opus-5` with adaptive thinking at `effort: "low"` — low effort
buys fewer, more consolidated tool calls and terser confirmations, which is
exactly the register this UI wants. Override with `ANTHROPIC_MODEL`.

Async throughout (`AsyncAnthropic`), since every request is I/O-bound on the
model and a sync client would pin a worker for the length of the call.

### Try it in this order

1. Read the brief, top right. It is **computed from live state**, not
   hardcoded — cards disappear as you fix things and the numbers move.
2. Click **Pipeline Sync** in the grid to see what it costs per year.
3. Hit **Protect 4 hours** and watch mandate alignment move.
4. Type something rude about Wednesday into the command bar.

### Status

The offline path is tested end to end. The **live agent path is written from
the current API docs but has not been run against the API** — there were no
credentials on the build machine. Add a key and the first command will exercise
it; if the request shape needs a tweak it is one call in `main.py`.

The demo week is fictional. The arithmetic is not.
