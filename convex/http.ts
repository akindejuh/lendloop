import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { todayUtc, isIsoDate } from "./lib/dates";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verify } from "./lib/signature";

// Endpoints called by n8n. Every request must carry a fresh HMAC signature
// made with N8N_TO_CONVEX_SECRET; anything else gets a 401 before the body is
// even parsed.

type Handler = (ctx: ActionCtx, body: Record<string, unknown>) => Promise<Response>;

function signed(handler: Handler) {
  return httpAction(async (ctx, request) => {
    const secret = process.env.N8N_TO_CONVEX_SECRET;
    if (!secret) return Response.json({ error: "not configured" }, { status: 503 });

    const raw = await request.text();
    const check = await verify({
      secret,
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      signature: request.headers.get(SIGNATURE_HEADER),
      body: raw,
    });
    if (!check.ok) return Response.json({ error: check.reason }, { status: 401 });

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return Response.json({ error: "invalid JSON" }, { status: 400 });
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return Response.json({ error: "expected a JSON object" }, { status: 400 });
    }
    return handler(ctx, body as Record<string, unknown>);
  });
}

const http = httpRouter();

http.route({
  path: "/n8n/overdue-loans",
  method: "POST",
  handler: signed(async (ctx) => {
    const day = todayUtc();
    const loans = await ctx.runQuery(internal.automation.overdueLoans, { day });
    return Response.json({ day, loans });
  }),
});

http.route({
  path: "/n8n/reminders",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const { loanId, day, status } = body;
    if (
      typeof loanId !== "string" ||
      typeof day !== "string" ||
      !isIsoDate(day) ||
      (status !== "sent" && status !== "failed")
    ) {
      return Response.json({ error: "expected loanId, day and status" }, { status: 400 });
    }
    const outcome = await ctx.runMutation(internal.automation.recordReminder, {
      loanId,
      day,
      status,
    });
    return Response.json(outcome, { status: outcome.result === "unknown loan" ? 404 : 200 });
  }),
});

http.route({
  path: "/n8n/failed-runs",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const { workflow, executionId, node, message } = body;
    // executionId is the dedupe key, so it is rejected when too long rather than cut.
    if (
      typeof workflow !== "string" ||
      typeof executionId !== "string" ||
      executionId.length > 100
    ) {
      return Response.json({ error: "expected workflow and executionId" }, { status: 400 });
    }
    const outcome = await ctx.runMutation(internal.automation.recordFailedRun, {
      workflow,
      executionId,
      node: typeof node === "string" ? node : "unknown",
      message: typeof message === "string" ? message : "unknown error",
    });
    return Response.json(outcome);
  }),
});

export default http;
