"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES } from "@/convex/lib/catalog";
import { errorMessage } from "@/components/format";

type Category = (typeof CATEGORIES)[number];

function today() {
  return new Date().toISOString().slice(0, 10);
}

function RequestForm({
  toolId,
  onSent,
  onCancel,
}: {
  toolId: Id<"tools">;
  onSent: () => void;
  onCancel: () => void;
}) {
  const create = useMutation(api.requests.create);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await create({ toolId, startDate, endDate });
      onSent();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>
        From
        <input
          type="date"
          required
          min={today()}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </label>
      <label>
        Until
        <input
          type="date"
          required
          min={startDate}
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
        />
      </label>
      {error && <p className="error wide">{error}</p>}
      <div className="actions wide">
        <button className="button">Send request</button>
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function ToolsPage() {
  const [category, setCategory] = useState<Category | "">("");
  const tools = useQuery(api.tools.list, category ? { category } : {});
  const [requesting, setRequesting] = useState<Id<"tools"> | null>(null);
  const [sent, setSent] = useState<Id<"tools"> | null>(null);

  return (
    <>
      <div className="row">
        <h1>All tools</h1>
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => setCategory(e.target.value as Category | "")}
        >
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {tools === undefined ? (
        <p className="muted">Loading...</p>
      ) : tools.length === 0 ? (
        <p className="muted">No tools in this category yet.</p>
      ) : (
        <ul className="list">
          {tools.map((tool) => (
            <li key={tool._id} className="card">
              <div className="row">
                <strong>{tool.name}</strong>
                <span className={`badge ${tool.onLoan ? "status-approved" : "status-available"}`}>
                  {tool.onLoan ? "On loan" : "Available"}
                </span>
              </div>
              <p className="muted">
                {tool.category}, {tool.condition} condition. Lent by{" "}
                {tool.isMine ? "you" : tool.ownerName}
                {tool.ownerTrusted && <span className="badge trusted">Trusted Lender</span>}
              </p>
              {tool.description && <p>{tool.description}</p>}
              {!tool.isMine &&
                (requesting === tool._id ? (
                  <RequestForm
                    toolId={tool._id}
                    onSent={() => {
                      setRequesting(null);
                      setSent(tool._id);
                    }}
                    onCancel={() => setRequesting(null)}
                  />
                ) : sent === tool._id ? (
                  <p className="muted">Request sent. Track it under My requests.</p>
                ) : (
                  <div className="actions">
                    <button className="button" onClick={() => setRequesting(tool._id)}>
                      Request to borrow
                    </button>
                  </div>
                ))}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
