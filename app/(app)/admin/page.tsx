"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage, timeAgo } from "@/components/format";
import { RequestCard } from "@/components/RequestCard";

function AdminPanel() {
  const loans = useQuery(api.admin.allLoans);
  const users = useQuery(api.admin.users);
  const tools = useQuery(api.tools.list, {});
  const failedRuns = useQuery(api.admin.failedRuns);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function onRemove(toolId: Id<"tools">, name: string) {
    if (confirm(`Remove "${name}" from LendLoop?`)) void run(() => removeTool({ toolId }));
  }

  return (
    <>
      <h1>Admin</h1>
      {error && <p className="error">{error}</p>}

      <h2>All loans</h2>
      {loans?.length === 0 && <p className="muted">No loans yet.</p>}
      <ul className="list">
        {loans?.map((r) => (
          <RequestCard
            key={r._id}
            request={r}
            subtitle={`${r.ownerName} lent to ${r.borrowerName}`}
          />
        ))}
      </ul>

      <h2>Listings</h2>
      <ul className="list">
        {tools?.map((tool) => (
          <li key={tool._id} className="card row">
            <span>
              <strong>{tool.name}</strong> <span className="muted">by {tool.ownerName}</span>
            </span>
            <button className="button danger" onClick={() => onRemove(tool._id, tool.name)}>
              Remove
            </button>
          </li>
        ))}
      </ul>

      <h2>Members</h2>
      <ul className="list">
        {users?.map((u) => (
          <li key={u._id} className="card row">
            <span>
              <strong>{u.name}</strong> <span className="muted">{u.email}</span>
              {u.role === "admin" && <span className="badge">admin</span>}
              {u.trustedLender && <span className="badge trusted">Trusted Lender</span>}
            </span>
            <button
              className="button secondary"
              onClick={() => run(() => setTrusted({ userId: u._id, trusted: !u.trustedLender }))}
            >
              {u.trustedLender ? "Remove Trusted Lender" : "Mark Trusted Lender"}
            </button>
          </li>
        ))}
      </ul>

      <h2>Failed automation runs</h2>
      {failedRuns?.length === 0 && <p className="muted">No failed runs.</p>}
      <ul className="list">
        {failedRuns?.map((f) => (
          <li key={f._id} className="card">
            <div className="row">
              <strong>{f.workflow}</strong>
              <span className="muted">{timeAgo(f._creationTime)}</span>
            </div>
            <p className="error">
              Execution {f.executionId} failed at {f.node}: {f.message}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function AdminPage() {
  const me = useQuery(api.users.me);
  if (me === undefined) return <p className="muted">Loading...</p>;
  if (me?.role !== "admin") return <p className="muted">This page is for admins.</p>;
  return <AdminPanel />;
}
