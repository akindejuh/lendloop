"use client";

import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import type { api } from "@/convex/_generated/api";
import { formatDay, timeAgo } from "./format";

export type RequestView = FunctionReturnType<typeof api.requests.mine>[number];

const statusLabel = {
  pending: "Pending",
  approved: "On loan",
  declined: "Declined",
  returned: "Returned",
} as const;

export function RequestCard({
  request,
  subtitle,
  children,
}: {
  request: RequestView;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <li className="card">
      <div className="row">
        <strong>{request.toolName}</strong>
        <span className={`badge status-${request.overdue ? "overdue" : request.status}`}>
          {request.overdue ? "Overdue" : statusLabel[request.status]}
        </span>
      </div>
      <p className="muted">
        {subtitle}, {formatDay(request.startDate)} to {formatDay(request.endDate)}
      </p>
      {request.activity.length > 0 && (
        <ul className="activity">
          {request.activity.map((a, i) => (
            <li key={i} className={a.status === "failed" ? "error" : undefined}>
              {a.detail} <span className="muted">· {timeAgo(a.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {children && <div className="actions">{children}</div>}
    </li>
  );
}
