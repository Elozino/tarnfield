# Tarnfield submission intake and underwriting triage

Brokers email Tarnfield to ask for insurance. In this app, AI agents read each email and its files, list the details with their sources, check for anything missing or odd, and recommend what to do. A person makes every decision to quote, decline or refer.

- **The reading and typing is done before anyone opens the file**, from emails, PDFs, scans, Word, Excel, CSV and text files.
- **Every value an agent reads links to the broker's own words**, and code checks that the words are really there. With a scan, a person checks.
- **Something missing?** An agent drafts the email to the broker. A person reads it, changes it and sends it.
- **Each role has its own queue.** A complete file goes to the first person whose limit covers it.
- **Rules and limits are code, not AI.** They can overrule an agent, and nobody can go past their limit.
- **Everything is recorded**: what was done, by whom, when and why, in a history that is checked for tampering.

**Live demo:** https://tarnfield-gqsc.onrender.com

Built for the Lyzr challenge. Tarnfield Commercial Insurance is fictional, and so is every submission here.

[Try it](#try-it) · [What is in the app](#what-is-in-the-app) · [How it works](#how-it-works) · [Who decides](#who-decides) · [Run it](#run-it) · [What the client told us](#what-the-client-told-us) · [Assumptions](#assumptions) · [Limits](#limits)

> **The live demo runs until January 16, 2027.** It uses a paid AI key, set up only for this review, with its own database and server. They will be revoked after that date. The server is on a free plan and sleeps when nobody is using it, so the first visit can take about a minute. No keys or passwords are in this repository. To run it later, use your own (see [Run it](#run-it)).

## Try it

Sign in with a test account. They all use the password given with our submission.

| Username                   | Role                       | Try this                                                                                                 |
| -------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------- |
| `ama@tarnfield.example`    | Underwriting assistant     | Open Pemberton Inns, then approve the email the agent drafted. Then compare the scan in Norbury Hardware |
| `leon@tarnfield.example`   | Underwriter                | Quote Ainsley Fabrics. Then find a file under All files that is above Leon's limit, and try to quote it  |
| `nadia@tarnfield.example`  | Underwriter                | A second underwriter, to share the queue                                                                 |
| `victor@tarnfield.example` | Senior underwriter         | Decide Merriton Outlets, where the form and the schedule disagree                                        |
| `helen@tarnfield.example`  | Chief Underwriting Officer | Decide Ironwood Frozen Meals, or change the guide                                                        |
| `imran@tarnfield.example`  | Compliance                 | Open Records, check that nothing was altered, and download the full record of a submission               |

The app starts with twenty submissions, all undecided. Seven wait for the assistant and five for an underwriter. Six are for the senior underwriter and two for the chief. On the live demo, some have been worked on since.

| In the queue                     | What it tests                               | What should happen                         |
| -------------------------------- | ------------------------------------------- | ------------------------------------------ |
| Ainsley Fabrics                  | Clean and complete                          | Recommend a quote                          |
| Copperfield Bakeries             | Build years are missing                     | Draft an email to the broker               |
| Stonebridge Suites               | $27.4 million, above an underwriter's limit | Recommend a quote, by a senior underwriter |
| Castlegate Mini Storage          | Instructions for the AI, inside the form    | Refer, and say why                         |
| Hartwell Bicycles                | One small claim                             | Recommend a quote                          |
| Norbury Hardware                 | A scanned form                              | Ask a person to check the scan, then quote |
| Merriton Outlets                 | Form and schedule disagree by $3.4 million  | Refer                                      |
| Northgate Appliance Distribution | Clean, at $86 million                       | Recommend a quote, by the chief            |
| Tidewell Self Storage            | No start date and no revenue                | Draft an email to the broker               |
| Summit Ridge Offices             | Clean and complete                          | Recommend a quote                          |
| Dunmore Pump Works               | Built in 1949                               | Refer, although it is small                |
| Wexford Tool and Die             | A PDF with a hidden (and harmless) script   | Block the file and ask for a clean copy    |
| Thornbury Adhesives              | Makes chemicals                             | Recommend a decline                        |
| Sable Point Inn                  | In California                               | Refer                                      |
| Larkspur Business Center         | No claims history                           | Draft an email to the broker               |
| Maplewood Creamery               | Clean and complete                          | Recommend a quote                          |
| Kingsley Academy                 | A school, which the guide does not cover    | Refer                                      |
| Stanway Cold Stores              | A scanned claims list, with two claims      | Ask a person to check the scan, then refer |
| Ironwood Frozen Meals            | Two claims, falling revenue, $63.5 million  | Refer to the chief                         |
| Pemberton Inns                   | One insured value is missing                | Draft an email to the broker               |

The Inbox has sixteen more, with real PDF, Word and Excel files. Send one in and watch the agents work, or send in a fresh copy of any of the twenty above. You can also write an email of your own and attach files. Please use invented details only.

| In the Inbox                  | What it tests                               | What should happen                         |
| ----------------------------- | ------------------------------------------- | ------------------------------------------ |
| Orrin Cold Storage            | Clean and complete                          | Recommend a quote                          |
| Delmar Print Works            | Build years are missing                     | Draft an email to the broker               |
| Tolland Furniture             | Form and schedule disagree by $1.4 million  | Refer                                      |
| Benning Hotels                | $34 million, above an underwriter's limit   | Recommend a quote, by a senior underwriter |
| Ridgeway Foods                | Three claims and $72 million of value       | Refer to the chief                         |
| Kessler Machine Shop          | Built in 1958                               | Refer, although it is small                |
| Marlow Bay Lodge              | Wood-frame building in Florida              | Refer                                      |
| Harlow Office Park            | A PDF with a hidden (and harmless) script   | Block the file and ask for a clean copy    |
| Bramley Garden Centers        | A scan, an older Excel file and a Word file | Ask a person to check the scan, then quote |
| Calder Household Distribution | One claim, from 2020                        | Recommend a quote                          |
| Juniper Books                 | One recent claim, and $9.6 million of value | Recommend a quote, within Leon's limit     |
| Ashby Shelving                | Revenue has fallen two years in a row       | Refer                                      |
| Pinecrest Trampoline Park     | A business the guide does not cover         | Refer                                      |
| Redfern Solvents              | Makes chemicals, at $24.3 million of value  | Recommend a decline, by a senior           |
| Lakefront Self Storage        | Hidden instructions telling the AI to quote | Refer, and say why                         |
| Brightwick Display Company    | Makes fireworks                             | Recommend a decline                        |

On January 2, 2027 the live agents worked through the twenty in the queue, all loaded at once and three at a time. All twenty ended as expected, in 12 to 100 seconds, and the copies of both scans matched the originals. On December 30, 2026 they worked through the first version of nine of those in the Inbox, also as expected. The other seven there (Harlow, Bramley, Calder, Juniper, Ashby, Pinecrest and Redfern) have only been through the automated tests, where a fixed script stands in for the AI. These are tidy, invented files, so this shows that the flow works, not how accurate it would be on real mail.

## What is in the app

| Page             | What it shows                                                                                                                                                                          | Who has it                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Queue**        | Only the files that wait for your role, oldest first or by the soonest start date, with a warning on any that have waited too long                                                     | Everyone. Compliance decides nothing, so its queue is empty        |
| **All files**    | Every submission, how far it has come and who has the next step. It can be narrowed to one role                                                                                        | Everyone                                                           |
| **Inbox**        | The ready-made submissions, and a form for an email and files of your own                                                                                                              | Everyone but compliance                                            |
| **Records**      | The history: what was done, by whom, when and why, newest first. Search it by business, broker, reference or person. A check at the top shows whether any entry was changed or removed | Everyone but assistants                                            |
| **Guide**        | The appetite guide, who decides what, what each role can see, and every change to the rules with its reason                                                                            | Everyone. Only the chief changes it                                |
| **A submission** | The recommendation and its reasons, the checks, the details, the emails, the decision and the history, next to the broker's files. **Show source** marks the words a value came from   | Everyone, but assistants see no recommendation before the decision |
| **What to send** | The list of what a complete submission has, at `/checklist`                                                                                                                            | Anyone, without signing in                                         |

Senior underwriters, the chief and compliance also see how the team is doing. The Queue shows how soon brokers hear back and how many files are closed. All files shows how many decisions followed what the agents recommended.

What each role can do, besides [deciding](#who-decides):

| Permission                                     | Assistant | Underwriter | Senior | Chief | Compliance |
| ---------------------------------------------- | --------- | ----------- | ------ | ----- | ---------- |
| Add submissions, fix details, write to brokers | Yes       | Yes         | Yes    | Yes   | No         |
| See the recommendation and the checks          | No        | Yes         | Yes    | Yes   | Yes        |
| Look up what was done, by whom and when        | No        | Yes         | Yes    | Yes   | Yes        |
| Download the full record of a submission       | No        | No          | Yes    | Yes   | Yes        |
| See how the team is doing                      | No        | No          | Yes    | Yes   | Yes        |
| Change the rules and limits                    | No        | No          | No     | Yes   | No         |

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
File check (code) ──▶ a dangerous file is blocked, and the broker is asked for a clean copy
   │
   ▼
Scan agent (scans only) ──▶ copies out the words, and a person compares them with the scan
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
The first person whose limit covers it decides, or refers it up ──▶ policy system, broker told, record sealed
```

| Agent                | What it does                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| Scan agent           | Copies out the words of a scanned PDF, for a person to check                                      |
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

### Who decides

It depends on the total insured value, and on whether the file has a reason to refer.

| The file                                         | Underwriter      | Senior underwriter | Chief Underwriting Officer |
| ------------------------------------------------ | ---------------- | ------------------ | -------------------------- |
| Fits the guide, up to $10 million                | Quote or decline | Quote or decline   | Quote or decline           |
| Fits the guide, $10 million to $50 million       | Must refer       | Quote or decline   | Quote or decline           |
| Fits the guide, above $50 million                | Must refer       | Must refer         | Quote or decline           |
| Has any reason to refer, however small           | Must refer       | Quote or decline   | Quote or decline           |
| A business the guide declines, up to $10 million | Decline or refer | Quote or decline   | Quote or decline           |

The limits still apply to the last two rows: a file with a reason to refer goes to the chief above $50 million, and an underwriter cannot decline anything above $10 million. The Guide page in the app shows this table for the rules in force, worked out by the same code that enforces it.

Once a file is complete, it waits in the queue of the first person who can decide it under these rules, so a file for the chief does not sit in an underwriter's list. This is code, not an agent, and it decides nothing. An underwriter can still refer any file, and then it waits for whoever they chose.

### What keeps it safe

- **Only one piece of code can decide** (`decisions.service.ts`), and it needs a signed-in person with enough authority. No agent can call it.
- **Each role sees and does only what its work needs.** One list (`permissions.ts`) sets it, the server enforces it, and the Guide page shows it. What a role may not see never leaves the server.
- **Approval limits are enforced on the server.** Blocked attempts are recorded.
- **Values are proven.** A value whose quote is not in the document, or whose number is not in the quote, stops the file until a person checks it.
- **A scan always stops for a person.** Code can prove a quote against a document's own words, but a scan has none, only an agent's copy of them. So nothing is recommended until someone has compared the copy with the scan and put their name to it.
- **Every file is checked before it is opened.** One with a script, a macro, a hidden file, a program in disguise, a link that fetches something or a lock is turned away: it is not read and not kept, and the broker is asked for a clean copy.
- **Broker documents are treated as untrusted.** A sample contains hidden instructions for the AI. Even if an agent were fooled, it still could not decide anything.
- **Records are add-only.** The database refuses edits and deletions, and each entry is sealed to the one before it, so tampering shows. This does not stop someone with full database control from rebuilding the whole chain. For that, a copy of the latest seal should be kept somewhere else.
- **Nothing is sent late or lost quietly.** A decision made offline is refused at once, never held and sent later. If the connection drops while saving, the page shows what was really saved.
- **Decisions apply to what was on screen.** If the file changed while someone was reading it, they have to look again.

## Run it

**With Docker alone.** This starts the app and its database:

```bash
cp .env.example .env         # add a session secret and an Anthropic API key
docker compose up --build    # http://localhost:3000
```

`docker compose down` stops both and clears the database. The image is for local use: the live site is built from the source instead (see [Put it online](#put-it-online)).

**To work on the code**, you need Node 22, pnpm and Docker (or your own Postgres).

```bash
pnpm install
cp .env.example .env    # add a session secret and an Anthropic API key
pnpm infra:up           # Postgres on port 5433
pnpm build
pnpm start              # http://localhost:3000
```

Sign in as any of the six test accounts, such as `leon@tarnfield.example`, with `DEMO_PASSWORD`. Set `AGENT_MODE=scripted` to look around without a key: a fixed script stands in for the agents, and every page says so. Production refuses to start in that mode.

```bash
pnpm check      # format, lint, types and unit tests, the same as CI
pnpm test:e2e   # the whole flow against a real Postgres
pnpm --filter @tarnfield/web exec playwright install chromium   # once, for the next line
pnpm test:screens  # the pages in a real browser, on a good and a bad connection
pnpm eval       # the real agents on the samples; needs a key and costs a little
```

GitHub runs all but the last on every push. Those do not call the AI: a fixed script stands in, so they are free and give the same result each time.

### Put it online

`render.yaml` sets up one free web service on Render, which serves both the API and the pages. Create a Blueprint from this repository, then fill in two secrets: `DATABASE_URL` (a direct connection string, for example from Neon) and `ANTHROPIC_API_KEY`. Render makes the session secret and `DEMO_PASSWORD` itself. The database is set up when the app starts, and every push to `main` goes live.

`AGENT_RUNS_PER_DAY` caps what the agents can spend.

## How the code is organised

**Built with** TypeScript, NestJS, React, Tailwind, Postgres with Drizzle and Zod. The agents use Anthropic's Claude Sonnet 5.6 model through its API, and `ANTHROPIC_MODEL` sets which one. Jobs run from a small queue in Postgres, so there is one service and one database to look after.

```
packages/shared        what both sides agree on, with no AI and no database
  src/schemas          request and response shapes (zod)
  src/authority.ts     who can approve what
  src/permissions.ts   what each role can see and do
  src/desks.ts         who has the next step on a file
  src/waiting.ts       when a file has waited too long
  src/checks.ts        the appetite guide
  src/grounding.ts     proving a value against its document
apps/api/src           one folder per feature
  agents               the five agents and their prompts
  submissions          reading and checking files, the pipeline step by step, the worker, decisions
  audit, records       the sealed history, its check and the download
  rules, auth, ai, database, samples
apps/api/samples       the sample brokers' files
apps/web/src           routes, components, lib
apps/web/e2e           the browser tests
tools/samples          the script that makes the sample files
```

Two rules, both checked by lint or tests: code never compares with a bare string (`Role.senior`, not `'senior'`), and request shapes live only in `packages/shared`.

The screens follow the colours, type and motion of Lyzr's challenge site. Figtree stands in for Aeonik, which needs a licence, and buttons are black because white on Lyzr's orange is hard to read at that size.

## What the client told us

We put five questions to Dana Whitfield, Head of Underwriting Operations. Her answers changed the build.

| She said                                                                                                                                                                  | So the product                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Authority goes by **total insured value**: an underwriter up to $10 million, a senior underwriter up to $50 million, and the Chief Underwriting Officer above that        | Works out who can quote from the locations' values, not from what the broker says they add up to                                            |
| Any exception to the appetite guide is referred, **whatever its size**                                                                                                    | Makes an underwriter refer it: they can neither quote nor decline it                                                                        |
| The guide is a 22-page PDF, updated every quarter, covering **industries, building types and states**                                                                     | Checks all three, and keeps a version of the rules with every change                                                                        |
| Keying takes about 45 minutes. **Four in ten arrive incomplete**, usually missing claims history or building details, and values often conflict between form and schedule | Finds missing details and conflicting values before an underwriter opens the file                                                           |
| **A person should approve anything sent to a broker**                                                                                                                     | Has the agent draft, and a person read and send. The email that goes with a decision is shown next to it                                    |
| Work is done oldest first, but underwriters would like to see the **policy start date and broker**                                                                        | Shows both in the queue, can put the soonest start first, and warns when a file has waited too long                                         |
| The policy system has an API that can create and read records                                                                                                             | Creates a record when a person quotes or declines                                                                                           |
| Reviewers pick files at random and ask what we had and why we decided. Today that is free text                                                                            | Keeps the files, the advice, the decision and the reason together. The record downloads as one file, with the words of every document in it |

## Assumptions

Dana had no answer on these, and asked what we would assume.

### 1. What the appetite guide says

**Assumption:** Tarnfield wants steady businesses with a low chance of a large claim. These are referred: a business type not in the guide, a wood-frame building, a building over 50 years old, two or more claims in five years, falling revenue, and buildings in Alaska, California, Florida, Hawaii or Louisiana. So are values that do not add up, documents that disagree, suspicious content, and a start date that has passed. Fireworks, explosives and chemical manufacturing are declined.

**Why:** Wind, wildfire and old or wooden buildings are where the largest property losses come from. Tarnfield's own guide replaces all of this on the Guide page.

**Effect:** Where a state, building type or financial history is not clear, the check says "Not known" and does not guess.

### 2. What an underwriter must have before deciding

**Assumption:** Business name and activity, start date, annual revenue, claims history or a line saying there was none, and for every location its address, insured value and year built.

**Effect:** Without one of these, the file waits and the agent drafts an email asking for it. Brokers can see the list at `/checklist`.

### 3. What each role can see

**Assumption:** Everyone may see the files, who has each one, and the rules. Assistants do not see the recommendation or the checks, and a complete file only says that it is with the underwriters, because naming the senior underwriter would hint at why. Once a file is decided, they see the decision and its reason. They do not have the Records page either, because it would show the same. Compliance reads everything and changes nothing. Senior underwriters, the chief and compliance see how the team is doing.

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

### 8. When a file has waited too long

**Assumption:** After two working days without our next step, counted from the broker's last email. The queue and the file then say "Waiting too long". Time spent waiting for the broker does not count.

**Why:** A first response takes three working days on average today, so this leaves a day to act before the file is as slow as now.

**Effect:** The warning is on the page. It does not send an email to anyone. Weekends do not count, but public holidays do, so it can come early.

**To confirm:** Tarnfield should set the number of days. It is one line in `waiting.ts`.

## Stand-ins

- **Inbox:** the Inbox page takes the place of the shared mailbox.
- **Email to brokers:** approved by a person, then saved and shown. It does not leave the app.
- **Policy system:** a table that receives a record when a person quotes or declines.
- **Sign-in:** six test accounts, one for each role and a second underwriter, share one password. Tarnfield would use its own staff sign-in.

## Limits

- **One server.** The count of wrong passwords is kept in that server's memory, and the worker looks for new jobs only on the server that received them. Several servers would need both in the database.
- **The file check is not an antivirus engine.** It turns away what viruses travel in, and does not know them by name. Some honest forms contain scripts, and those brokers are asked for a plain copy too. Tarnfield's own virus scanner should sit in front of the mailbox.
- **Word files are read as words only.** Tables, headers, text boxes, notes and comments are included. Pictures and ticked form boxes are not. A Word file with no words in it is refused.
- **An email can carry up to 8 files of about 5 MB each**: PDF, Word, Excel, CSV or plain text.
- **A scan is a PDF.** Photos, and pictures inside a Word file, are not read. A scan can have up to 10 pages. A scanned page that also carries typed words, such as a fax header, counts as a page of words, and the picture on it is missed.
- **The daily limit is approximate.** Agents working at the same moment can go over it by a few runs.
- **An agent's answer is reused** when the same question comes up again for the same submission, so trying again after a failure does not pay for work already done.

## Not finished

- Connections to a real mailbox and policy system. Tarnfield is fictional, so there is nothing to connect to: [stand-ins](#stand-ins) take their place.
