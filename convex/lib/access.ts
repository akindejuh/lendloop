import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

// Every public query and mutation that is not anonymous starts with one of
// these. Roles live in the Convex users table, never in the client or the JWT,
// so the UI can hide buttons but cannot grant anything.

export async function requireIdentity(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Sign in required.");
  return identity;
}

export async function getViewer(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireUser(ctx: QueryCtx | MutationCtx) {
  await requireIdentity(ctx);
  const user = await getViewer(ctx);
  if (!user) throw new ConvexError("Account not set up yet.");
  return user;
}

export async function requireAdmin(ctx: QueryCtx | MutationCtx) {
  const user = await requireUser(ctx);
  if (user.role !== "admin") throw new ConvexError("Admins only.");
  return user;
}

export function assertToolOwner(user: Doc<"users">, tool: Doc<"tools">) {
  if (tool.ownerId !== user._id) throw new ConvexError("Only the owner can do this.");
}

export function assertToolOwnerOrAdmin(user: Doc<"users">, tool: Doc<"tools">) {
  if (tool.ownerId !== user._id && user.role !== "admin") {
    throw new ConvexError("Only the owner or an admin can do this.");
  }
}
