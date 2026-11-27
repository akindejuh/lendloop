# LendLoop

Borrow what you need. Lend what you don't.

A neighborhood tool-lending board. Neighbors list tools, request to borrow them for a date
range, and owners approve, decline and mark loans returned. n8n sends request notifications
and daily overdue reminders, and every automation result shows up on the loan it belongs to.

Stack: Next.js 16 (App Router), TypeScript, Clerk, Convex, n8n 2.x (Docker).

## Local setup

Everything runs on your own machine. You need one free account (Clerk) and three programs. You will
use three terminal windows in the project folder: one running Convex, one for setup commands, and
one running the Next.js app. n8n runs in the background in Docker.

### 0. Install the tools

| Tool    | Why                                     | Check it works                       |
| ------- | --------------------------------------- | ------------------------------------ |
| Node 22 | Runs the app and the Convex CLI         | `node -v` prints `v22.x`             |
| pnpm    | Installs packages (ships with Node)     | `corepack enable`, then `pnpm -v`    |
| Docker  | Runs n8n                                | Docker Desktop is open, `docker ps` works |

If `node -v` shows another version, install 22 with [nvm](https://github.com/nvm-sh/nvm):
`nvm install 22 && nvm use 22`. pnpm fails with odd errors on older Node versions.

Accounts: a free [Clerk](https://clerk.com) account (sign-in). Convex needs no account when run
locally, and n8n asks you to create a local login the first time you open it.

Then, in the project folder:

```bash
pnpm install
cp .env.example .env   # n8n settings, filled in step 3
```

### 1. Convex (terminal 1)

```bash
pnpm dev:convex
```

The first time, it asks how to set up the project. Choose a **local deployment** (no account
needed). It writes `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CONVEX_SITE_URL`
to `.env.local` and starts a local backend on ports 3210 (app) and 3211 (HTTP endpoints for n8n).

It will then stop with an error about `CLERK_JWT_ISSUER_DOMAIN`. That is expected: step 2 fixes
it. Leave this terminal open for the rest of the setup. It redeploys whenever a file in `convex/`
changes.

All the `pnpm exec convex ...` commands below are run in a **second terminal**, in the project
folder.

### 2. Clerk

1. In the Clerk dashboard, create an application (email sign-in is enough).
2. **API keys** page: copy both keys into `.env.local`, below the lines Convex wrote:
   ```
   NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
   CLERK_SECRET_KEY=sk_test_...
   ```
3. **Integrations** page: enable **Convex**, and copy the Frontend API URL it shows
   (`https://<something>.clerk.accounts.dev`).
4. **Sessions** page, **Customize session token**: paste these claims and save. Convex needs the
   email to send notifications and the name to show to other members (without it, users show as
   "Neighbor"):
   ```json
   { "email": "{{user.primary_email_address}}", "name": "{{user.full_name}}" }
   ```
5. Tell Convex to trust Clerk, using the URL from step 3:
   ```bash
   pnpm exec convex env set CLERK_JWT_ISSUER_DOMAIN https://<something>.clerk.accounts.dev
   ```
   Terminal 1 now deploys and prints "Convex functions ready!".

### 3. Shared secrets

Convex and n8n sign every call to each other. There are two secrets, one per direction, and you
make them up yourself. Generate two different random values:

```bash
openssl rand -hex 32   # first:  N8N_WEBHOOK_SECRET
openssl rand -hex 32   # second: N8N_TO_CONVEX_SECRET
```

Give them to Convex, along with the address of the n8n webhook:

```bash
pnpm exec convex env set N8N_WEBHOOK_SECRET <first>
pnpm exec convex env set N8N_TO_CONVEX_SECRET <second>
pnpm exec convex env set N8N_REQUEST_WEBHOOK_URL http://localhost:5678/webhook/lendloop-request
```

And put the **same two values** in `.env` (the file you copied in step 0). Leave
`CONVEX_SITE_URL` as it is. Never commit `.env` or `.env.local`; both are in `.gitignore`.

### 4. n8n (Docker)

With Docker Desktop running:

```bash
docker compose up -d   # downloads n8n the first time, then runs it in the background
pnpm n8n:import        # loads the three workflows from n8n/ and switches them on
```

Open http://localhost:5678 and create the local owner login. You should see three active
workflows. Every run, successful or not, is listed under **Executions**; that is where the mock
notification messages appear.

Networking: n8n reaches Convex at `CONVEX_SITE_URL` (`http://host.docker.internal:3211`, which
is how a container reaches your machine). With a cloud Convex deployment, set it to the
`https://<name>.convex.site` URL instead, expose n8n with a tunnel (for example
`cloudflared tunnel --url http://localhost:5678`), and point `N8N_REQUEST_WEBHOOK_URL` at the
tunnel.

### 5. Run the app (terminal 3)

```bash
pnpm dev
```

Open http://localhost:3000 and sign up. To try borrowing you need a second user: sign up again in
a private window. Clerk development instances accept test addresses such as
`you+clerk_test@example.com`, with the verification code `424242`.

Make yourself an admin (use the email you signed up with; you must have signed in once):

```bash
pnpm exec convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

Refresh the page and an **Admin** link appears.

### Starting it again later

Settings are saved, so later you only need:

```bash
pnpm dev:convex        # terminal 1
docker compose up -d   # n8n, if it is not already running
pnpm dev               # terminal 2
```

`docker compose down` stops n8n; its workflows and login are kept for next time.

### If something looks wrong

| You see                                                     | Cause and fix                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Convex stops with an error about `CLERK_JWT_ISSUER_DOMAIN`  | Step 2.5 not done yet.                                                                           |
| "The sign-in token has no email claim"                      | Session token claims (step 2.4) missing. Add them, then sign out and back in.                    |
| Names show as "Neighbor"                                    | The `name` claim is missing, or the Clerk user has no first/last name.                           |
| "Automation is not configured" on a request                 | Convex has no `N8N_REQUEST_WEBHOOK_URL` or `N8N_WEBHOOK_SECRET` (step 3).                         |
| "Notification could not be delivered after 3 attempts"      | n8n is not running or the workflows are not imported (step 4), or the two secrets do not match. |
| `docker compose up` refuses to start                        | `.env` is missing a secret (step 3).                                                             |
| pnpm errors such as `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING` | Wrong Node version. `nvm use 22`.                                                              |

### Checks

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

## Environment variables

| Where        | Name                                | Purpose                                |
| ------------ | ----------------------------------- | -------------------------------------- |
| `.env.local` | `CONVEX_DEPLOYMENT`                 | Written by `pnpm dev:convex`           |
| `.env.local` | `NEXT_PUBLIC_CONVEX_URL`            | Convex client URL                      |
| `.env.local` | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk frontend key                     |
| `.env.local` | `CLERK_SECRET_KEY`                  | Clerk server key (used by `proxy.ts`)  |
| Convex env   | `CLERK_JWT_ISSUER_DOMAIN`           | Clerk issuer that Convex trusts        |
| Convex env   | `N8N_REQUEST_WEBHOOK_URL`           | n8n webhook for request notifications  |
| Convex env   | `N8N_WEBHOOK_SECRET`                | Convex signs outgoing webhooks with it |
| Convex env   | `N8N_TO_CONVEX_SECRET`              | Convex verifies calls from n8n with it |
| `.env` (n8n) | `N8N_WEBHOOK_SECRET`                | n8n verifies Convex webhooks with it   |
| `.env` (n8n) | `N8N_TO_CONVEX_SECRET`              | n8n signs its calls to Convex with it  |
| `.env` (n8n) | `CONVEX_SITE_URL`                   | Base URL of the Convex HTTP actions    |

## Architecture

```
 Browser (Next.js + Clerk)
   |  Convex client, Clerk JWT
   v
 Convex
   queries / mutations ---- access checks (convex/lib/access.ts)
   |  scheduler
   v
   sendRequestNotification (action) --signed POST--> n8n "Request notification"
                                                        verify signature, notify (mock)
   HTTP actions (convex/http.ts)
     POST /n8n/overdue-loans  <--signed-- n8n "Overdue reminders" (daily 08:00)
     POST /n8n/reminders      <--signed--   send reminder per loan, write status back
     POST /n8n/failed-runs    <--signed-- n8n "Error handler" (error workflow)
```

- `convex/schema.ts`: users (role, trusted lender), tools, requests (a loan is an approved
  request), activity (automation history per loan), failedRuns.
- `convex/lib/access.ts`: the access helpers every authenticated function calls first.
- `convex/tools.ts`, `convex/requests.ts`, `convex/admin.ts`: the app API.
- `convex/automation.ts`: outgoing webhook with retries, overdue query, idempotent write-backs.
- `convex/http.ts`: the signed endpoints n8n calls.
- `app/`: public page at `/`; signed-in pages under `app/(app)/`.
- `n8n/`: exported workflows.

### Workflows

| File                        | Trigger                | What it does                                                                                                                |
| --------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `request-notification.json` | Webhook from Convex    | Verifies the HMAC and timestamp on the raw body, sends a mock notification, answers 200. Bad or stale signatures get a 401. |
| `overdue-reminders.json`    | Every day at 08:00 UTC | Fetches overdue loans, sends a mock reminder per borrower, writes `sent` or `failed` back to Convex per loan.               |
| `error-workflow.json`       | Error Trigger          | Set as the error workflow of the other two. Records the failed execution in Convex, where admins see it.                    |

The notification channel is a mock: the message text is the output of the "Send
notification (mock)" and "Send reminder (mock)" nodes, visible under Executions in n8n.
Replacing either node with an Email, Slack or Discord node is the only change needed for a
real channel.

## Security decisions

**Access control lives in Convex.** The UI hides buttons, `proxy.ts` redirects signed-out
visitors, but neither is trusted. Every query and mutation that is not public starts with
`requireUser` or `requireAdmin` from `convex/lib/access.ts`, and actions on a tool go through
`assertToolOwner` or `assertToolOwnerOrAdmin`. Roles are stored in the Convex `users` table,
not in the JWT or the client; a new user is always `user`, and `users:setRole` is an internal
mutation that only the Convex CLI or dashboard can call.

| Action                                              | user                  | admin                 |
| --------------------------------------------------- | --------------------- | --------------------- |
| Create a listing                                    | yes                   | yes                   |
| Edit a listing                                      | own only              | own only              |
| Delete a listing                                    | own only              | any                   |
| Request to borrow                                   | not own tool          | not own tool          |
| Approve, decline, mark returned                     | requests on own tools | requests on own tools |
| See all loans, mark Trusted Lender, see failed runs | no                    | yes                   |

Admins get exactly the powers the requirements list and no more; an admin cannot approve someone
else's loan.

**Signed integration both ways.** Each direction has its own secret. The sender computes
HMAC-SHA256 over `"<unix seconds>.<raw body>"` and sends `x-lendloop-timestamp` and
`x-lendloop-signature`. The receiver recomputes it over the raw bytes, compares in constant
time (`crypto.subtle.verify` in Convex, `crypto.timingSafeEqual` in n8n) and rejects
timestamps more than five minutes off. Convex returns 401 before parsing the body; n8n answers
401 and stops.

**Secrets stay out of the code.** Convex reads them from deployment environment variables;
n8n reads them from container environment variables through `$env`. The exported workflow
JSON only contains `$env.NAME` references. `docker-compose.yml` refuses to start without them.

**Idempotent write-backs.** A reminder's idempotency key is `reminder:<loanId>:<day>`, built
by Convex. Writing the same key again is a no-op (`duplicate`), except that `failed` can be
upgraded to `sent` on a retry, still on the same row. The overdue query leaves out loans already
reminded that day, so re-running the daily workflow sends nothing twice. Failed runs are keyed
by n8n execution id, so a retried error report is also recorded once.

**Nothing fails silently.**

- Convex retries the outgoing webhook three times (5 s then 10 s backoff). After the last try
  the loan shows "Notification could not be delivered".
- The n8n HTTP Request nodes retry three times, and the notify and reminder nodes retry too.
- A reminder that still fails is written back as `failed` and shows on the loan; the next run
  picks the loan up again.
- Anything that stops a workflow triggers the error workflow, which records it in Convex. The
  admin page lists failed runs.

**Input validation.** Convex argument validators on every function, length limits on listing
text, date format and order checks on requests, overlap checks on approval, and shape checks
on every HTTP body.

## Data minimization

| Flow                         | Fields sent                                                                                                  | Left out                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| Public tool list             | tool name, category                                                                                          | owner, description, condition, loan data, ids |
| Request webhook to n8n       | event, eventId, recipient first name and email, tool name, dates                                             | the other party, user ids, descriptions       |
| Overdue loans to n8n         | loanId, borrower first name and email, tool name, end date                                                   | owner, start date, descriptions               |
| Reminder write-back from n8n | loanId, day, status                                                                                          | message text, email                           |
| Failed-run report from n8n   | workflow name and node (max 200 chars each), execution id (max 100, else 400), error message (max 500 chars) | execution data, item payloads                 |
| Signed-in tool list          | owner first name and Trusted Lender badge                                                                    | owner email                                   |

The n8n verify node also copies only the needed fields forward, so the raw payload is not
passed to the notification node.

## What I would change for production

- Use a cloud Convex deployment and a production Clerk instance, and run n8n behind HTTPS
  with Postgres instead of SQLite, queue mode, and execution data pruning.
- Store the n8n signing secrets as n8n credentials or an external secrets store instead of
  container environment variables, and block `$env` access in Code nodes.
- Bind the signature to the method and path as well, and keep a short-lived nonce store
  (eventId) in n8n so a captured request cannot be replayed within the five-minute window.
- Replace the mock channels with a real email provider, with per-user notification
  preferences and unsubscribe.
- Add an alert (email or Slack) when a failed run is recorded, not only the admin list.
- Sync users and roles through a verified Clerk webhook instead of the client-called `store`
  mutation, and audit-log admin actions.
- Paginate the tool and loan lists, and rate-limit request creation.
- Rotate secrets on a schedule, supporting two active secrets during the rollover.
