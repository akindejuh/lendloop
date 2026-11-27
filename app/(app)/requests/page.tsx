"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { RequestCard } from "@/components/RequestCard";

export default function MyRequestsPage() {
  const requests = useQuery(api.requests.mine);

  return (
    <>
      <h1>My requests</h1>
      {requests === undefined ? (
        <p className="muted">Loading...</p>
      ) : requests.length === 0 ? (
        <p className="muted">You have not asked to borrow anything yet.</p>
      ) : (
        <ul className="list">
          {requests.map((r) => (
            <RequestCard key={r._id} request={r} subtitle={`From ${r.ownerName}`} />
          ))}
        </ul>
      )}
    </>
  );
}
