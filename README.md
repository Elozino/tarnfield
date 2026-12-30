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

Keying alone takes about 45 minutes a submission, or 900 hours a month, and slow replies risk losing business to other insurers.

## How it works

```
Broker's email and files
   │
   ▼
Reading agent ──▶ code checks every quote against the document
   │                 │
   │                 ├─ a value cannot be found ──▶ a person checks it
   │                 └─ something is missing ─────▶ Broker agent drafts an email, a person sends it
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
| Broker agent         | Drafts the email asking for missing details                                                       |
| Recommendation agent | Recommends quote, decline or refer, and links each reason to its source                           |

| Agents may                                     | Agents may not                     |
| ---------------------------------------------- | ---------------------------------- |
| Read submissions and list details with sources | Quote, decline or refer            |
| Find missing or conflicting details            | Fill gaps with guesses             |
| Draft an email about missing details           | Send anything to a broker          |
| Recommend a next step and explain it           | Change a rule, a limit or a record |

### What keeps it safe

- **Only one piece of code can decide** (`decisions.service.ts`), and it needs a signed-in person with enough authority. No agent can call it.
- **Each role sees and does only what its work needs.** One list (`permissions.ts`) sets it, the server enforces it, and the Guide page shows it. What a role may not see never leaves the server.
- **Approval limits are enforced on the server.** Blocked attempts are recorded.
- **Values are proven.** A value whose quote is not in the document, or whose number is not in the quote, stops the file until a person checks it.
- **Every file is checked before it is opened.** One with a script, a macro, a hidden file, a program in disguise or a lock is turned away: it is not read and not kept, and the broker is asked for a clean copy.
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

Sign in as any of the six test accounts, such as `leon@tarnfield.example`, with `DEMO_PASSWORD`. Set `AGENT_MODE=scripted` to look around without a Claude key: a fixed script stands in for the agents, and every page says so. Production refuses to start in that mode.

```bash
pnpm check      # format, lint, types and unit tests, the same as CI
pnpm test:e2e   # the whole flow against a real Postgres
pnpm test:screens  # the pages in a real browser, on a good and a bad connection
pnpm eval       # the real agents on the samples; needs a key and costs a little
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

## What the client told us

We put five questions to Dana Whitfield, Head of Underwriting Operations. Her answers changed the build.

| She said                                                                                                                                                                  | So the product                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Authority goes by **total insured value**: an underwriter up to $10 million, a senior underwriter up to $50 million, and the Chief Underwriting Officer above that        | Works out who can quote from the locations' values, not from what the broker says they add up to         |
| Any exception to the appetite guide is referred, **whatever its size**                                                                                                    | Makes an underwriter refer it: they can neither quote nor decline it                                     |
| The guide is a 22-page PDF, updated every quarter, covering **industries, building types and states**                                                                     | Checks all three, and keeps a version of the rules with every change                                     |
| Keying takes about 45 minutes. **Four in ten arrive incomplete**, usually missing claims history or building details, and values often conflict between form and schedule | Finds missing details and conflicting values before an underwriter opens the file                        |
| **A person should approve anything sent to a broker**                                                                                                                     | Has the agent draft, and a person read and send. The email that goes with a decision is shown next to it |
| Work is done oldest first, but underwriters would like to see the **policy start date and broker**                                                                        | Shows both in the queue, and can put the soonest start first                                             |
| The policy system has an API that can create and read records                                                                                                             | Creates a record when a person quotes or declines                                                        |
| Reviewers pick files at random and ask what we had and why we decided. Today that is free text                                                                            | Keeps the files, the advice, the decision and the reason together, and downloads them as one record      |

## Assumptions

Dana had no answer on these, and asked what we would assume.

### 1. What the appetite guide says

**Assumption:** Tarnfield wants steady businesses with a low chance of a large claim. These are referred: a business type not in the guide, a wood-frame building, a building over 50 years old, two or more claims in five years, falling revenue, and buildings in Alaska, California, Florida, Hawaii or Louisiana. Fireworks, explosives and chemical manufacturing are declined.

**Why:** Wind, wildfire and old or wooden buildings are where the largest property losses come from. Tarnfield's own guide replaces all of this on the Guide page.

**Effect:** Where a state, building type or financial history is not clear, the check says "Not known" and does not guess.

### 2. What an underwriter must have before deciding

**Assumption:** Business name and activity, start date, annual revenue, claims history or a line saying there was none, and for every location its address, insured value and year built.

**Effect:** Without one of these, the file waits and the agent drafts an email asking for it. Brokers can see the list at `/checklist`.

### 3. What each role can see

**Assumption:** Everyone may see the files and the rules. Assistants do not see the recommendation or the checks until a file is decided. Compliance reads everything and changes nothing. Senior underwriters and above see how the team is doing.

**Why:** Assistants speak to brokers every day, so nobody should be able to give away a decision before it is made. Compliance should not be able to change what it oversees.

**To confirm:** Tarnfield may prefer assistants to see the checks, so they can learn from them. That is a one-line change.

### 4. When the policy system hears about a file

**Assumption:** Once, when a person quotes or declines. Until then the details can still change.

### 5. Price

**Assumption:** The policy system prices the quote. The underwriter enters the premium, and we keep it with the decision. No agent suggests a price.

### 6. Declining

**Assumption:** Declining takes the same authority as quoting. An underwriter whose limit does not cover the insured value can only refer the file. A file with any reason to refer goes up, even a small one. The one thing an underwriter can decline alone is a type of business the guide declines, within their limit. The broker is told the decision, and the reason if they ask.

**Why:** Turning away a large customer is as big a decision as taking one on, so nobody should do it above their limit.

**To confirm:** Compliance should check whether any state requires a reason without being asked.

### 7. What the record keeps

**Assumption:** Every quote, decline and referral needs a written reason, and so does going against the recommendation. Nothing is deleted. Compliance should set how long records are kept.

## Stand-ins

- **Inbox:** the Inbox page takes the place of the shared mailbox.
- **Email to brokers:** approved by a person, then saved and shown. It does not leave the app.
- **Policy system:** a table that receives a record when a person quotes or declines.
- **Sign-in:** six test accounts, one for each role and a second underwriter, share one password. Tarnfield would use its own staff sign-in.

## Limits

- **One server.** The count of wrong passwords is kept in that server's memory, and the worker looks for new jobs only on the server that received them. Several servers would need both in the database.
- **The file check is not an antivirus engine.** It turns away what viruses travel in, and does not know them by name. Some honest forms contain scripts, and those brokers are asked for a plain copy too. Tarnfield's own virus scanner should sit in front of the mailbox.
- **The daily limit is approximate.** Agents working at the same moment can go over it by a few runs.
- **An agent's answer is reused** when the same question comes up again for the same submission, so trying again after a failure does not pay for work already done.

## Not finished

- Scanned PDFs. A PDF needs selectable text, and we say so when it has none.
- Older Excel files (.xls) and Word documents.
- Connections to a real mailbox and policy system.
- Alerts when a file waits too long.
