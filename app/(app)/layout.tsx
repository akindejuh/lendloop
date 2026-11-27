"use client";

import { useConvexAuth, useMutation } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";

// Creates the Convex user row on first sign-in before any page queries run,
// since every authenticated query requires that row.
export default function AppLayout({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const store = useMutation(api.users.store);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    store()
      .then(() => setReady(true))
      .catch(() => setError("Could not load your account. Please refresh."));
  }, [isAuthenticated, store]);

  if (error) return <p className="error">{error}</p>;
  if (isLoading || (isAuthenticated && !ready)) return <p className="muted">Loading...</p>;
  if (!isAuthenticated) return <p className="muted">Please sign in to continue.</p>;
  return children;
}
