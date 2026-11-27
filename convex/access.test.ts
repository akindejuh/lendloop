import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { todayUtc } from "./lib/dates";
import { drill, setup, signIn } from "./test.setup";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function world() {
  const t = setup();
  const alice = await signIn(t, "Alice");
  const bob = await signIn(t, "Bob");
  const admin = await signIn(t, "Ada", "admin");
  const toolId = await alice.mutation(api.tools.create, drill);
  const day = todayUtc();
  const requestId = await bob.mutation(api.requests.create, {
    toolId,
    startDate: day,
    endDate: day,
  });
  return { t, alice, bob, admin, toolId, requestId };
}

describe("listings", () => {
  test("a user cannot edit or delete another user's listing", async () => {
    const { bob, toolId } = await world();
    await expect(
      bob.mutation(api.tools.update, { toolId, ...drill, name: "Mine now" }),
    ).rejects.toThrow(/Only the owner/);
    await expect(bob.mutation(api.tools.remove, { toolId })).rejects.toThrow(/owner or an admin/);
  });

  test("the owner can edit and delete their own listing", async () => {
    const { alice, toolId } = await world();
    await alice.mutation(api.tools.update, { toolId, ...drill, name: "Hammer drill" });
    expect((await alice.query(api.tools.mine, {}))[0].name).toBe("Hammer drill");
    await alice.mutation(api.tools.remove, { toolId });
    expect(await alice.query(api.tools.mine, {})).toEqual([]);
  });

  test("an admin can remove any listing but cannot edit it", async () => {
    const { admin, alice, toolId } = await world();
    await expect(admin.mutation(api.tools.update, { toolId, ...drill })).rejects.toThrow(
      /Only the owner/,
    );
    await admin.mutation(api.tools.remove, { toolId });
    expect(await alice.query(api.tools.mine, {})).toEqual([]);
  });

  test("signed-out callers cannot create listings", async () => {
    const { t } = await world();
    await expect(t.mutation(api.tools.create, drill)).rejects.toThrow(/Sign in required/);
  });
});

describe("requests", () => {
  test("a user cannot approve a request on a tool they do not own", async () => {
    const { bob, requestId } = await world();
    await expect(
      bob.mutation(api.requests.decide, { requestId, decision: "approved" }),
    ).rejects.toThrow(/Only the owner/);
  });

  test("an admin cannot approve a request on someone else's tool", async () => {
    const { admin, requestId } = await world();
    await expect(
      admin.mutation(api.requests.decide, { requestId, decision: "approved" }),
    ).rejects.toThrow(/Only the owner/);
  });

  test("the owner can approve and mark returned", async () => {
    const { alice, bob, requestId } = await world();
    await alice.mutation(api.requests.decide, { requestId, decision: "approved" });
    await expect(bob.mutation(api.requests.markReturned, { requestId })).rejects.toThrow(
      /Only the owner/,
    );
    await alice.mutation(api.requests.markReturned, { requestId });
    expect((await bob.query(api.requests.mine, {}))[0].status).toBe("returned");
  });

  test("a borrower cannot request a tool again until the open request is closed", async () => {
    const { alice, bob, toolId, requestId } = await world();
    const day = todayUtc();
    const again = () => bob.mutation(api.requests.create, { toolId, startDate: day, endDate: day });
    await expect(again()).rejects.toThrow(/pending request/);
    await alice.mutation(api.requests.decide, { requestId, decision: "approved" });
    await expect(again()).rejects.toThrow(/marked returned/);
    await alice.mutation(api.requests.markReturned, { requestId });
    await expect(again()).resolves.toBeDefined();
  });

  test("a user cannot borrow their own tool", async () => {
    const { alice, toolId } = await world();
    const day = todayUtc();
    await expect(
      alice.mutation(api.requests.create, { toolId, startDate: day, endDate: day }),
    ).rejects.toThrow(/your own tool/);
  });
});

describe("admin", () => {
  test("only admins can see all loans and mark trusted lenders", async () => {
    const { t, admin, bob } = await world();
    await expect(bob.query(api.admin.allLoans, {})).rejects.toThrow(/Admins only/);
    const users = await admin.query(api.admin.users, {});
    const aliceId = users.find((u) => u.name === "Alice")!._id;
    await expect(
      bob.mutation(api.admin.setTrustedLender, { userId: aliceId, trusted: true }),
    ).rejects.toThrow(/Admins only/);
    await admin.mutation(api.admin.setTrustedLender, { userId: aliceId, trusted: true });
    const alice = await t.run((ctx) => ctx.db.get("users", aliceId));
    expect(alice?.trustedLender).toBe(true);
  });
});

describe("public list", () => {
  test("returns name and category only, with no owner fields", async () => {
    const { t } = await world();
    const tools = await t.query(api.tools.listPublic, {});
    expect(tools).toEqual([{ name: drill.name, category: drill.category }]);
  });
});
