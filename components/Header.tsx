"use client";

import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import { Authenticated, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/convex/_generated/api";

const links = [
  { href: "/tools", label: "All tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming requests" },
];

function AdminLink() {
  const me = useQuery(api.users.me);
  const pathname = usePathname();
  if (me?.role !== "admin") return null;
  return (
    <Link href="/admin" className={pathname === "/admin" ? "active" : undefined}>
      Admin
    </Link>
  );
}

export function Header() {
  const { isSignedIn } = useAuth();
  const pathname = usePathname();
  return (
    <header className="header">
      <Link href="/" className="logo">
        LendLoop
      </Link>
      <Authenticated>
        <nav>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={pathname === l.href ? "active" : undefined}>
              {l.label}
            </Link>
          ))}
          <AdminLink />
        </nav>
      </Authenticated>
      <div className="account">
        {isSignedIn ? (
          <UserButton />
        ) : (
          <SignInButton mode="modal" forceRedirectUrl="/tools">
            <button className="button">Sign in</button>
          </SignInButton>
        )}
      </div>
    </header>
  );
}
