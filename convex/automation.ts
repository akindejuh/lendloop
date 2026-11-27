import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { signedHeaders } from "./lib/signature";
import { requestStatus } from "./schema";

export const MAX_ATTEMPTS = 3;

const firstName = (name: string) => name.split(" ")[0];

export function reminderKey(loanId: string, day: string) {
  return `reminder:${loanId}:${day}`;
}

// The webhook payload carries only what the notification needs: who to tell,
// what happened, which tool and which dates. No ids of other users, no
// descriptions, no phone numbers.
export const notificationPayload = internalQuery({
  args: { requestId: v.id("requests"), status: requestStatus },
  handler: async (ctx, { requestId, status }) => {
    const request = await ctx.db.get("requests", requestId);
    if (!request) return null;
    const tool = await ctx.db.get("tools", request.toolId);
    const recipient = await ctx.db.get(
      "users",
      status === "pending" ? request.ownerId : request.borrowerId,
    );
    if (!tool || !recipient) return null;
    return {
      event: `request.${status}`,
      eventId: `${requestId}:${status}`,
      recipient: { name: firstName(recipient.name), email: recipient.email },
      toolName: tool.name,
      startDate: request.startDate,
      endDate: request.endDate,
    };
  },
});

const notificationDetail = {
  pending: "Owner notified of the new request",
  approved: "Borrower notified of the approval",
  declined: "Borrower notified of the decline",
  returned: "Borrower notified that the return was recorded",
} as const;

export const sendRequestNotification = internalAction({
  args: { requestId: v.id("requests"), status: requestStatus, attempt: v.number() },
  handler: async (ctx, { requestId, status, attempt }) => {
    const payload = await ctx.runQuery(internal.automation.notificationPayload, {
      requestId,
      status,
    });
    if (!payload) return;

    const url = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.automation.recordActivity, {
        requestId,
        kind: "notification",
        status: "failed",
        detail: "Notification not sent: automation is not configured",
      });
      return;
    }

    const body = JSON.stringify(payload);
    let problem: string;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: await signedHeaders(secret, body),
        body,
      });
      if (res.ok) {
        await ctx.runMutation(internal.automation.recordActivity, {
          requestId,
          kind: "notification",
          status: "sent",
          detail: notificationDetail[status],
        });
        return;
      }
      problem = `HTTP ${res.status}`;
    } catch (error) {
      problem = error instanceof Error ? error.message : "network error";
    }

    console.warn(`Notification ${payload.eventId} attempt ${attempt} failed: ${problem}`);
    if (attempt < MAX_ATTEMPTS) {
      await ctx.scheduler.runAfter(
        5000 * 2 ** (attempt - 1),
        internal.automation.sendRequestNotification,
        {
          requestId,
          status,
          attempt: attempt + 1,
        },
      );
      return;
    }
    await ctx.runMutation(internal.automation.recordActivity, {
      requestId,
      kind: "notification",
      status: "failed",
      detail: `Notification could not be delivered after ${MAX_ATTEMPTS} attempts`,
    });
  },
});

export const recordActivity = internalMutation({
  args: {
    requestId: v.id("requests"),
    kind: v.union(v.literal("notification"), v.literal("reminder")),
    status: v.union(v.literal("sent"), v.literal("failed")),
    detail: v.string(),
  },
  handler: async (ctx, args) => {
    if (await ctx.db.get("requests", args.requestId)) await ctx.db.insert("activity", args);
  },
});

// Overdue = approved and the end date has passed. Loans already reminded
// today are left out, so a re-run of the daily workflow sends nothing twice.
export const overdueLoans = internalQuery({
  args: { day: v.string() },
  handler: async (ctx, { day }) => {
    const approved = await ctx.db
      .query("requests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();
    const loans = [];
    for (const loan of approved.filter((r) => r.endDate < day)) {
      const sent = await ctx.db
        .query("activity")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", reminderKey(loan._id, day)))
        .unique();
      if (sent?.status === "sent") continue;
      const [tool, borrower] = await Promise.all([
        ctx.db.get("tools", loan.toolId),
        ctx.db.get("users", loan.borrowerId),
      ]);
      if (!tool || !borrower) continue;
      loans.push({
        loanId: loan._id,
        borrower: { name: firstName(borrower.name), email: borrower.email },
        toolName: tool.name,
        endDate: loan.endDate,
      });
    }
    return loans;
  },
});

// One row per loan per day. A retry with the same key never inserts again;
// it only upgrades an earlier "failed" to "sent".
export const recordReminder = internalMutation({
  args: {
    loanId: v.string(),
    day: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
  },
  handler: async (ctx, { loanId, day, status }) => {
    const requestId = ctx.db.normalizeId("requests", loanId);
    const loan = requestId && (await ctx.db.get("requests", requestId));
    if (!requestId || !loan) return { result: "unknown loan" as const };

    const idempotencyKey = reminderKey(requestId, day);
    const detail = status === "sent" ? "Overdue reminder sent" : "Overdue reminder failed";
    const existing = await ctx.db
      .query("activity")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (!existing) {
      await ctx.db.insert("activity", {
        requestId,
        kind: "reminder",
        status,
        detail,
        idempotencyKey,
      });
      return { result: "created" as const };
    }
    if (existing.status === "failed" && status === "sent") {
      await ctx.db.patch("activity", existing._id, { status, detail });
      return { result: "updated" as const };
    }
    return { result: "duplicate" as const };
  },
});

export const recordFailedRun = internalMutation({
  args: { workflow: v.string(), executionId: v.string(), node: v.string(), message: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("failedRuns")
      .withIndex("by_execution", (q) => q.eq("executionId", args.executionId))
      .unique();
    if (existing) return { result: "duplicate" as const };
    await ctx.db.insert("failedRuns", {
      ...args,
      workflow: args.workflow.slice(0, 200),
      node: args.node.slice(0, 200),
      message: args.message.slice(0, 500),
    });
    return { result: "created" as const };
  },
});
