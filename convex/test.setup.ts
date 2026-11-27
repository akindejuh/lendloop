/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { api, internal } from "./_generated/api";
import schema from "./schema";

export const modules = import.meta.glob("./**/*.*s");

export function setup() {
  return convexTest(schema, modules);
}

export type TestConvex = ReturnType<typeof setup>;

export async function signIn(t: TestConvex, name: string, role: "admin" | "user" = "user") {
  const email = `${name.toLowerCase()}@example.com`;
  const as = t.withIdentity({ subject: name, name, email });
  await as.mutation(api.users.store, {});
  if (role === "admin") await t.mutation(internal.users.setRole, { email, role });
  return as;
}

export const drill = {
  name: "Cordless drill",
  category: "power tools",
  condition: "good",
  description: "18V with two batteries",
} as const;
