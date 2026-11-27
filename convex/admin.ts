import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/access";
import { describeRequest } from "./requests";

export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [active, returned] = await Promise.all([
      ctx.db
        .query("requests")
        .withIndex("by_status", (q) => q.eq("status", "approved"))
        .collect(),
      ctx.db
        .query("requests")
        .withIndex("by_status", (q) => q.eq("status", "returned"))
        .collect(),
    ]);
    const loans = [...active, ...returned].sort((a, b) => b._creationTime - a._creationTime);
    return await Promise.all(loans.map((r) => describeRequest(ctx, r)));
  },
});

export const users = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
      role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    const user = await ctx.db.get("users", userId);
    if (!user) throw new ConvexError("User not found.");
    await ctx.db.patch("users", userId, { trustedLender: trusted });
  },
});

export const failedRuns = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("failedRuns").order("desc").take(20);
  },
});
