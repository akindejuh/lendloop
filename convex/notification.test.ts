import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { todayUtc } from "./lib/dates";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verify } from "./lib/signature";
import { drill, setup, signIn } from "./test.setup";

const SECRET = "test-secret-convex-to-n8n";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("N8N_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("N8N_REQUEST_WEBHOOK_URL", "https://n8n.test/webhook/lendloop-request");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function requestDrill() {
  const t = setup();
  const alice = await signIn(t, "Alice");
  const bob = await signIn(t, "Bob");
  const toolId = await alice.mutation(api.tools.create, drill);
  const day = todayUtc();
  const requestId = await bob.mutation(api.requests.create, {
    toolId,
    startDate: day,
    endDate: day,
  });
  return { t, bob, requestId };
}

test("the request webhook is signed and carries only what the notification needs", async () => {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);

  const { t, requestId } = await requestDrill();
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const init = fetchMock.mock.calls[0][1];
  const headers = init.headers as Record<string, string>;
  const body = init.body as string;
  expect(JSON.parse(body)).toEqual({
    event: "request.pending",
    eventId: `${requestId}:pending`,
    recipient: { name: "Alice", email: "alice@example.com" },
    toolName: drill.name,
    startDate: todayUtc(),
    endDate: todayUtc(),
  });
  expect(
    await verify({
      secret: SECRET,
      timestamp: headers[TIMESTAMP_HEADER],
      signature: headers[SIGNATURE_HEADER],
      body,
    }),
  ).toEqual({ ok: true });
});

test("a failing webhook is retried, then recorded as failed on the loan", async () => {
  const fetchMock = vi.fn(async () => new Response("down", { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);

  const { t, bob } = await requestDrill();
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(fetchMock).toHaveBeenCalledTimes(3);
  const [request] = await bob.query(api.requests.mine, {});
  expect(request.activity).toMatchObject([
    { kind: "notification", status: "failed", detail: expect.stringMatching(/after 3 attempts/) },
  ]);
});
