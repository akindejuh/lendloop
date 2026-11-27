import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { assertToolOwner, assertToolOwnerOrAdmin, requireUser } from "./lib/access";
import { todayUtc } from "./lib/dates";
import { category, condition } from "./schema";

const toolFields = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

function cleanFields(fields: { name: string; description: string }) {
  const name = fields.name.trim();
  const description = fields.description.trim();
  if (name.length < 2 || name.length > 80)
    throw new ConvexError("Name must be 2 to 80 characters.");
  if (description.length > 500)
    throw new ConvexError("Description must be 500 characters or less.");
  return { name, description };
}

async function isOnLoan(ctx: QueryCtx, toolId: Id<"tools">) {
  const today = todayUtc();
  const approved = await ctx.db
    .query("requests")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .collect();
  return approved.some((r) => r.startDate <= today);
}

// Anonymous on purpose: the public page shows name and category only, so no
// owner, description or loan data can leak from here.
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").order("desc").take(100);
    const available = [];
    for (const tool of tools) {
      if (!(await isOnLoan(ctx, tool._id))) {
        available.push({ name: tool.name, category: tool.category });
      }
    }
    return available;
  },
});

export const list = query({
  args: { category: v.optional(category) },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .order("desc")
          .collect()
      : await ctx.db.query("tools").order("desc").collect();
    return await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get("users", tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          ownerName: owner?.name.split(" ")[0] ?? "Neighbor",
          ownerTrusted: owner?.trustedLender ?? false,
          isMine: tool.ownerId === me._id,
          onLoan: await isOnLoan(ctx, tool._id),
        };
      }),
    );
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .collect();
    return await Promise.all(
      tools.map(async (tool) => ({ ...tool, onLoan: await isOnLoan(ctx, tool._id) })),
    );
  },
});

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    return await ctx.db.insert("tools", { ...args, ...cleanFields(args), ownerId: me._id });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...fields }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get("tools", toolId);
    if (!tool) throw new ConvexError("Tool not found.");
    assertToolOwner(me, tool);
    await ctx.db.patch("tools", toolId, { ...fields, ...cleanFields(fields) });
  },
});

// Removing a tool also removes its request history, so nothing points at a
// missing tool. A tool that is out on loan has to come back first.
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get("tools", toolId);
    if (!tool) throw new ConvexError("Tool not found.");
    assertToolOwnerOrAdmin(me, tool);

    const requests = await ctx.db
      .query("requests")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId))
      .collect();
    if (requests.some((r) => r.status === "approved")) {
      throw new ConvexError("This tool is on loan. Mark it returned before removing it.");
    }
    for (const request of requests) {
      const activity = await ctx.db
        .query("activity")
        .withIndex("by_request", (q) => q.eq("requestId", request._id))
        .collect();
      for (const row of activity) await ctx.db.delete("activity", row._id);
      await ctx.db.delete("requests", request._id);
    }
    await ctx.db.delete("tools", toolId);
  },
});
