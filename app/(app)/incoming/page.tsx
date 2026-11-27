"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/components/format";
import { RequestCard } from "@/components/RequestCard";

export default function IncomingRequestsPage() {
  const requests = useQuery(api.requests.incoming);
  const decide = useMutation(api.requests.decide);
  const markReturned = useMutation(api.requests.markReturned);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <h1>Incoming requests</h1>
      {error && <p className="error">{error}</p>}
      {requests === undefined ? (
        <p className="muted">Loading...</p>
      ) : requests.length === 0 ? (
        <p className="muted">Nobody has asked to borrow your tools yet.</p>
      ) : (
        <ul className="list">
          {requests.map((r) => (
            <RequestCard key={r._id} request={r} subtitle={`${r.borrowerName} wants it`}>
              {r.status === "pending" && (
                <>
                  <button
                    className="button"
                    onClick={() => run(() => decide({ requestId: r._id, decision: "approved" }))}
                  >
                    Approve
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => run(() => decide({ requestId: r._id, decision: "declined" }))}
                  >
                    Decline
                  </button>
                </>
              )}
              {r.status === "approved" && (
                <button
                  className="button"
                  onClick={() => run(() => markReturned({ requestId: r._id }))}
                >
                  Mark returned
                </button>
              )}
            </RequestCard>
          ))}
        </ul>
      )}
    </>
  );
}
