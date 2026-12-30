# Tarnfield submission intake and underwriting triage

AI agents prepare each broker submission. A person makes every decision to quote, decline or refer.

Built for the Lyzr challenge. Tarnfield Commercial Insurance is fictional, and so is every submission here.

> **The live demo runs until January 16, 2027.** It uses a paid Claude key, set up only for this review, with its own database and server. They will be revoked after that date. The server is on a free plan and sleeps when nobody is using it, so the first visit can take about a minute. No keys or passwords are in this repository. To run it later, use your own (see [Run it](#run-it)).

## The problem

From the client brief:

- Brokers email about 1,200 submissions a month to one shared inbox.
- Nine underwriting assistants read each one, key it into the policy system, check it against the appetite guide and ask the broker for missing details.
- One of 14 underwriters then quotes, declines or refers it.
- A first response takes three working days on average, and brokers usually send the same business to several insurers.

Our reading: underwriters wait for preparation work, and slow replies risk losing business to other insurers.

## How it works

```
Broker's email and files
   │
   ▼
Reading agent ──▶ code checks every quote against the document
   │                 │
   │                 ├─ a value cannot be found ──▶ a person checks it
   │                 └─ something is missing ─────▶ Broker agent asks for it, file waits
   ▼
Checking agent ──▶ looks for conflicts, altered or suspicious content, duplicates
   │
   ▼
Appetite guide and approval limits (code, not AI)
   │
   ▼
Recommendation agent ──▶ the rules can overrule it, never the other way round
   │
   ▼
An underwriter decides, or refers it up ──▶ policy system, broker told, record sealed
```

| Agent                | What it does                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| Reading agent        | Finds the facts in the documents, with an exact quote for each                                    |
| Checking agent       | Works through the documents with tools: open a document, add up figures, look up past submissions |
| Broker agent         | Writes the email asking for missing details                                                       |
| Recommendation agent | Recommends quote, decline or refer, and links each reason to its source                           |

| Agents may                                     | Agents may not                                                |
| ---------------------------------------------- | ------------------------------------------------------------- |
| Read submissions and list details with sources | Quote, decline or refer                                       |
| Find missing or conflicting details            | Fill gaps with guesses                                        |
| Ask brokers for missing details                | Hint at a decision or price (code holds the email if they do) |
| Recommend a next step and explain it           | Change a rule, a limit or a record                            |

### What keeps it safe

- **Only one piece of code can decide** (`decisions.service.ts`), and it needs a signed-in person with enough authority. No agent can call it.
- **Each role sees and does only what its work needs.** One list (`permissions.ts`) sets it, the server enforces it, and the Rules page shows it. What a role may not see never leaves the server.
- **Approval limits are enforced on the server.** Blocked attempts are recorded.
- **Values are proven.** A value whose quote is not in the document, or whose number is not in the quote, stops the file until a person checks it.
- **Broker documents are treated as untrusted.** A sample contains hidden instructions for the AI. Even if an agent were fooled, it still could not decide anything.
- **Records are add-only.** The database refuses edits and deletions, and each entry is sealed to the one before it, so tampering shows. This does not stop someone with full database control from rebuilding the whole chain. For that, a copy of the latest seal should be kept somewhere else.
- **Nothing is sent late or lost quietly.** A decision made offline is refused at once, never held and sent later. If the connection drops while saving, the page shows what was really saved.
- **Decisions apply to what was on screen.** If the file changed while someone was reading it, they have to look again.

## Run it

You need Node 22, pnpm and Docker (or your own Postgres).

```bash
pnpm install
cp .env.example .env    # add a session secret and your Claude API key
pnpm infra:up           # Postgres on port 5433
pnpm build
pnpm start              # http://localhost:3000
```

Sign in as any of the seven test accounts, such as `leon@tarnfield.example`, with `DEMO_PASSWORD`. Set `AGENT_MODE=scripted` to look around without a Claude key: a fixed script stands in for the agents, and every page says so. Production refuses to start in that mode.

```bash
pnpm check      # format, lint, types and unit tests, the same as CI
pnpm test:e2e   # the whole flow against a real Postgres
pnpm test:screens  # the pages in a real browser, on a good and a bad connection
pnpm eval       # the real agents on all eight samples; needs a key and costs a little
```

## How the code is organised

**Built with** TypeScript, NestJS, React, Tailwind, Postgres with Drizzle, Zod and Claude. Jobs run from a small queue in Postgres, so there is one service and one database to look after.

```
packages/shared        what both sides agree on, with no AI and no database
  src/schemas          request and response shapes (zod)
  src/authority.ts     who can approve what
  src/permissions.ts   what each role can see and do
  src/checks.ts        the appetite guide
  src/grounding.ts     proving a value against its document
apps/api/src           one folder per feature
  agents               the four agents and their prompts
  submissions          the pipeline step by step, the worker, decisions
  audit, records       the sealed record
  rules, auth, ai, database, samples
apps/web/src           routes, components, lib
```

Two rules, both checked by lint or tests: code never compares with a bare string (`Role.manager`, not `'manager'`), and request shapes live only in `packages/shared`.

The screens follow the colours, type and motion of Lyzr's challenge site. Figtree stands in for Aeonik, which needs a licence, and buttons are black because white on Lyzr's orange is hard to read at that size.

## Assumptions

The brief leaves these points open. We answered them from the position of the client's Head of Underwriting Operations. They are our assumptions, not facts supplied by the client. Limits, appetite and referral rules can be changed on the Rules page.

### 1. Which businesses Tarnfield wants to insure

**Assumption:** Tarnfield wants financially steady businesses with a low chance of a large claim. We look at both financial health and risk: type of business, building age and claims history.

**Why:** Financial strength alone does not show how likely a fire, flood or injury claim is.

**Effect:** Each check shows its result and reason. If no financial history is sent, the check says "Not known" and does not guess. The list of wanted and declined business types, and the 50-year building age, are placeholders for Tarnfield's own guide.

### 2. Who can approve a quote

Limits are based on **annual premium** (what the customer pays each year), not insured value (what the property is worth).

| Role                       | Can approve a quote with annual premium |
| -------------------------- | --------------------------------------- |
| Underwriting assistant     | None. Prepares files only               |
| Underwriter                | Up to $100,000                          |
| Underwriting manager       | Above $100,000, up to $250,000          |
| Chief Underwriting Officer | Above $250,000, up to $5 million        |
| Board                      | Above $5 million                        |

A quote also needs at least a manager, at any premium, if a referral rule fires: borderline appetite, an old building, two or more claims in five years, conflicting or suspicious information, falling revenue, or a start date in the past.

**Why:** The more the company commits, the more senior the person who decides. We expect board referrals to be very rare for mid-sized businesses.

**Effect:** Every file starts with an underwriter, because referring is a person's decision too. Any underwriter can decline.

**Still open:** a second limit on insured value, so a low premium cannot hide a very large possible loss. It is built, and switched off until Tarnfield sets a figure.

### 3. What each role can see

**Assumption:** Assistants do not see the recommendation, the checks or the premium until a file is decided. The board sees only files referred to it. Compliance reads everything and changes nothing. Managers and above see how the team is doing.

**Why:** Assistants speak to brokers every day, and agents may not hint at a decision or a price, so people who write to brokers are not handed one early either. Compliance should not be able to change what it oversees.

**To confirm:** Tarnfield may want assistants to see the checks, so they can learn from them. That is a one-line change.

### 4. The indicative premium

**Assumption:** Tarnfield's policy system prices the final quote. We use simple made-up rates by business type to estimate the premium, only to show who will need to approve it.

**Effect:** The underwriter enters the real premium, and the limit is checked against that figure.

### 5. Why replies are slow

**Assumption:** Three causes: too many requests at once, waiting for approval, and missing details from brokers.

**Effect:** Missing details are found and asked for on arrival. Only complete submissions join the queue. Brokers can see a checklist at `/checklist`.

### 6. What gets worked on first

**Assumption:** Files already in approval, then complete submissions, oldest first. Incomplete ones wait outside the queue.

**Why:** Finishing work already started gets answers out sooner, and oldest first is fair and easy to explain.

### 7. Declining a submission

**Assumption:** The broker is told the decision, and the reason if they ask.

**To confirm:** Tarnfield's compliance team should check whether any state it operates in requires a reason to be given without being asked.

### 8. What the record contains

**Assumption:** Every decision to quote, decline or refer needs a written reason. The record holds the documents, each agent's answer with its model and prompt version, the recommendation, who decided, when and why, and whether they went against the recommendation.

## Stand-ins

- **Inbox:** the Inbox page takes the place of the shared mailbox.
- **Email to brokers:** saved and shown, not sent.
- **Policy system:** a table that receives a record when a person quotes or declines.
- **Sign-in:** seven test accounts, one for each role and a second underwriter, share one password. Tarnfield would use its own staff sign-in.

## Limits

- **One server.** The count of wrong passwords is kept in that server's memory, and the worker looks for new jobs only on the server that received them. Several servers would need both in the database.
- **The daily limit is approximate.** Agents working at the same moment can go over it by a few runs.
- **An agent's answer is reused** when the same question comes up again for the same submission, so trying again after a failure does not pay for work already done.

## Not finished

- Scanned PDFs and Excel schedules. PDFs need selectable text.
- Connections to a real mailbox and policy system.
- Alerts when a file waits too long.
