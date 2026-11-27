import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { assertToolOwner, requireUser } from "./lib/access";
import { isIsoDate, todayUtc } from "./lib/dates";

export async function recentActivity(ctx: QueryCtx, requestId: Id<"requests">) {
  const rows = await ctx.db
    .query("activity")
    .withIndex("by_request", (q) => q.eq("requestId", requestId))
    .order("desc")
    .take(3);
  return rows.map((r) => ({
    kind: r.kind,
    status: r.status,
    detail: r.detail,
    at: r._creationTime,
  }));
}

export async function describeRequest(ctx: QueryCtx, request: Doc<"requests">) {
  const [tool, borrower, owner] = await Promise.all([
    ctx.db.get("tools", request.toolId),
    ctx.db.get("users", request.borrowerId),
    ctx.db.get("users", request.ownerId),
  ]);
  return {
    _id: request._id,
    status: request.status,
    startDate: request.startDate,
    endDate: request.endDate,
    overdue: request.status === "approved" && request.endDate < todayUtc(),
    toolName: tool?.name ?? "Removed tool",
    borrowerName: borrower?.name ?? "Unknown",
    ownerName: owner?.name ?? "Unknown",
    activity: await recentActivity(ctx, request._id),
  };
}

async function loadOwnedRequest(ctx: MutationCtx, requestId: Id<"requests">) {
  const me = await requireUser(ctx);
  const request = await ctx.db.get("requests", requestId);
  if (!request) throw new ConvexError("Request not found.");
  const tool = await ctx.db.get("tools", request.toolId);
  if (!tool) throw new ConvexError("Tool not found.");
  assertToolOwner(me, tool);
  return { request, tool };
}

function notify(ctx: MutationCtx, requestId: Id<"requests">, status: Doc<"requests">["status"]) {
  return ctx.scheduler.runAfter(0, internal.automation.sendRequestNotification, {
    requestId,
    status,
    attempt: 1,
  });
}

export const create = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get("tools", toolId);
    if (!tool) throw new ConvexError("Tool not found.");
    if (tool.ownerId === me._id) throw new ConvexError("You cannot borrow your own tool.");
    if (!isIsoDate(startDate) || !isIsoDate(endDate)) throw new ConvexError("Invalid dates.");
    if (startDate < todayUtc()) throw new ConvexError("Start date is in the past.");
    if (endDate < startDate) throw new ConvexError("End date is before start date.");

    // One open request per tool per borrower: no stacking while one is pending or still on loan.
    for (const status of ["pending", "approved"] as const) {
      const open = await ctx.db
        .query("requests")
        .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", status))
        .collect();
      if (open.some((r) => r.borrowerId === me._id)) {
        throw new ConvexError(
          status === "pending"
            ? "You already have a pending request for this tool."
            : "You still have this tool. It must be marked returned before you request it again.",
        );
      }
    }

    const requestId = await ctx.db.insert("requests", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: me._id,
      startDate,
      endDate,
      status: "pending",
    });
    await notify(ctx, requestId, "pending");
    return requestId;
  },
});

export const decide = mutation({
  args: {
    requestId: v.id("requests"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, { requestId, decision }) => {
    const { request } = await loadOwnedRequest(ctx, requestId);
    if (request.status !== "pending") throw new ConvexError("This request was already decided.");

    if (decision === "approved") {
      const approved = await ctx.db
        .query("requests")
        .withIndex("by_tool_status", (q) => q.eq("toolId", request.toolId).eq("status", "approved"))
        .collect();
      const overlaps = approved.some(
        (r) => r.startDate <= request.endDate && request.startDate <= r.endDate,
      );
      if (overlaps) throw new ConvexError("These dates overlap a loan you already approved.");
    }

    await ctx.db.patch("requests", requestId, { status: decision });
    await notify(ctx, requestId, decision);
  },
});

export const markReturned = mutation({
  args: { requestId: v.id("requests") },
  handler: async (ctx, { requestId }) => {
    const { request } = await loadOwnedRequest(ctx, requestId);
    if (request.status !== "approved")
      throw new ConvexError("Only an active loan can be returned.");
    await ctx.db.patch("requests", requestId, { status: "returned" });
    await notify(ctx, requestId, "returned");
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .collect();
    return await Promise.all(requests.map((r) => describeRequest(ctx, r)));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .collect();
    return await Promise.all(requests.map((r) => describeRequest(ctx, r)));
  },
});
