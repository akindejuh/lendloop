"use client";

import { SignInButton, useAuth } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";

export default function HomePage() {
  const tools = useQuery(api.tools.listPublic);
  const { isSignedIn } = useAuth();

  return (
    <>
      <section className="hero">
        <h1>Borrow what you need. Lend what you don&apos;t.</h1>
        <p className="muted">
          LendLoop is a tool-lending board for your neighborhood. List the drill you use twice a
          year, borrow the tent you need once.
        </p>
        {isSignedIn ? (
          <Link href="/tools" className="button">
            Browse tools
          </Link>
        ) : (
          <SignInButton mode="modal" forceRedirectUrl="/tools">
            <button className="button">Sign in to lend or borrow</button>
          </SignInButton>
        )}
      </section>

      <h2>Available now</h2>
      {tools === undefined ? (
        <p className="muted">Loading tools...</p>
      ) : tools.length === 0 ? (
        <p className="muted">No tools listed yet. Be the first to lend one.</p>
      ) : (
        <ul className="grid">
          {tools.map((tool, i) => (
            <li key={i} className="card">
              <strong>{tool.name}</strong>
              <span className="badge">{tool.category}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
