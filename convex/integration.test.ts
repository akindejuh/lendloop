import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Id } from "./_generated/dataModel";
import { todayUtc } from "./lib/dates";
import { sign, signedHeaders, verify } from "./lib/signature";
import { setup, signIn, drill, type TestConvex } from "./test.setup";

const SECRET = "test-secret-n8n-to-convex";

beforeEach(() => vi.stubEnv("N8N_TO_CONVEX_SECRET", SECRET));
afterEach(() => vi.unstubAllEnvs());

async function post(
  t: TestConvex,
  path: string,
  payload: unknown,
  headers?: Record<string, string>,
) {
  const body = JSON.stringify(payload);
  return t.fetch(path, {
    method: "POST",
    headers: headers ?? (await signedHeaders(SECRET, body)),
    body,
  });
}

async function overdueLoan(t: TestConvex) {
  await signIn(t, "Alice");
  await signIn(t, "Bob");
  return await t.run(async (ctx) => {
    const [alice, bob] = await ctx.db.query("users").collect();
    const toolId = await ctx.db.insert("tools", { ...drill, ownerId: alice._id });
    return await ctx.db.insert("requests", {
      toolId,
      ownerId: alice._id,
      borrowerId: bob._id,
      startDate: "2020-01-01",
      endDate: "2020-01-03",
      status: "approved",
    });
  });
}

describe("signature", () => {
  test("verify accepts a good signature and rejects a bad or stale one", async () => {
    const now = Date.now();
    const ts = Math.floor(now / 1000).toString();
    const good = await sign(SECRET, ts, "{}");
    expect(
      await verify({ secret: SECRET, timestamp: ts, signature: good, body: "{}", nowMs: now }),
    ).toEqual({
      ok: true,
    });
    expect(
      await verify({ secret: SECRET, timestamp: ts, signature: good, body: '{"x":1}', nowMs: now }),
    ).toEqual({ ok: false, reason: "bad signature" });
    expect(
      await verify({ secret: "other", timestamp: ts, signature: good, body: "{}", nowMs: now }),
    ).toEqual({ ok: false, reason: "bad signature" });
    expect(
      await verify({
        secret: SECRET,
        timestamp: ts,
        signature: good,
        body: "{}",
        nowMs: now + 301_000,
      }),
    ).toEqual({ ok: false, reason: "stale timestamp" });
  });

  test("HTTP endpoint accepts a signed request", async () => {
    const t = setup();
    const res = await post(t, "/n8n/overdue-loans", {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ day: todayUtc(), loans: [] });
  });

  test("HTTP endpoint rejects a bad signature", async () => {
    const t = setup();
    const headers = await signedHeaders("wrong-secret", "{}");
    const res = await post(t, "/n8n/overdue-loans", {}, headers);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "bad signature" });
  });

  test("HTTP endpoint rejects a stale timestamp", async () => {
    const t = setup();
    const headers = await signedHeaders(SECRET, "{}", Date.now() - 10 * 60 * 1000);
    const res = await post(t, "/n8n/overdue-loans", {}, headers);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "stale timestamp" });
  });

  test("HTTP endpoint rejects a missing signature", async () => {
    const t = setup();
    const res = await post(t, "/n8n/overdue-loans", {}, { "content-type": "application/json" });
    expect(res.status).toBe(401);
  });
});

describe("overdue reminders", () => {
  test("overdue loans expose only the fields the reminder needs", async () => {
    const t = setup();
    const loanId = await overdueLoan(t);
    const res = await post(t, "/n8n/overdue-loans", {});
    const { loans } = await res.json();
    expect(loans).toEqual([
      {
        loanId,
        borrower: { name: "Bob", email: "bob@example.com" },
        toolName: drill.name,
        endDate: "2020-01-03",
      },
    ]);
  });

  test("a retried write-back records one reminder per loan per day", async () => {
    const t = setup();
    const loanId = await overdueLoan(t);
    const day = todayUtc();

    const first = await post(t, "/n8n/reminders", { loanId, day, status: "sent" });
    const retry = await post(t, "/n8n/reminders", { loanId, day, status: "sent" });
    expect(await first.json()).toEqual({ result: "created" });
    expect(await retry.json()).toEqual({ result: "duplicate" });

    const rows = await remindersFor(t, loanId);
    expect(rows).toHaveLength(1);
    expect(rows[0].idempotencyKey).toBe(`reminder:${loanId}:${day}`);

    const again = await post(t, "/n8n/overdue-loans", {});
    expect((await again.json()).loans).toEqual([]);
  });

  test("a failed reminder can be retried and becomes sent without a second row", async () => {
    const t = setup();
    const loanId = await overdueLoan(t);
    const day = todayUtc();

    await post(t, "/n8n/reminders", { loanId, day, status: "failed" });
    const listed = await post(t, "/n8n/overdue-loans", {});
    expect((await listed.json()).loans).toHaveLength(1);

    const retry = await post(t, "/n8n/reminders", { loanId, day, status: "sent" });
    expect(await retry.json()).toEqual({ result: "updated" });
    const rows = await remindersFor(t, loanId);
    expect(rows.map((r) => r.status)).toEqual(["sent"]);
  });

  test("a new day gets a new reminder", async () => {
    const t = setup();
    const loanId = await overdueLoan(t);
    await post(t, "/n8n/reminders", { loanId, day: "2030-01-01", status: "sent" });
    await post(t, "/n8n/reminders", { loanId, day: "2030-01-02", status: "sent" });
    expect(await remindersFor(t, loanId)).toHaveLength(2);
  });

  test("an unsigned write-back is rejected and records nothing", async () => {
    const t = setup();
    const loanId = await overdueLoan(t);
    const res = await post(
      t,
      "/n8n/reminders",
      { loanId, day: todayUtc(), status: "sent" },
      { "content-type": "application/json" },
    );
    expect(res.status).toBe(401);
    expect(await remindersFor(t, loanId)).toHaveLength(0);
  });
});

describe("error workflow write-back", () => {
  test("a failed run is recorded once per execution", async () => {
    const t = setup();
    const run = {
      workflow: "Overdue reminders",
      executionId: "42",
      node: "Fetch",
      message: "boom",
    };
    expect(await (await post(t, "/n8n/failed-runs", run)).json()).toEqual({ result: "created" });
    expect(await (await post(t, "/n8n/failed-runs", run)).json()).toEqual({ result: "duplicate" });
    const rows = await t.run((ctx) => ctx.db.query("failedRuns").collect());
    expect(rows).toHaveLength(1);
  });

  test("oversized fields are capped and an oversized execution id is rejected", async () => {
    const t = setup();
    const long = "x".repeat(5000);
    const run = { workflow: long, executionId: "7", node: long, message: long };
    expect((await post(t, "/n8n/failed-runs", run)).status).toBe(200);
    const [row] = await t.run((ctx) => ctx.db.query("failedRuns").collect());
    expect([row.workflow.length, row.node.length, row.message.length]).toEqual([200, 200, 500]);
    expect((await post(t, "/n8n/failed-runs", { ...run, executionId: long })).status).toBe(400);
  });
});

function remindersFor(t: TestConvex, loanId: Id<"requests">) {
  return t.run((ctx) =>
    ctx.db
      .query("activity")
      .withIndex("by_request", (q) => q.eq("requestId", loanId))
      .collect(),
  );
}
