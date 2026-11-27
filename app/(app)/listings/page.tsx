"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage } from "@/components/format";
import { ToolForm } from "@/components/ToolForm";

export default function ListingsPage() {
  const tools = useQuery(api.tools.mine);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<Id<"tools"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onRemove(toolId: Id<"tools">) {
    if (!confirm("Remove this listing?")) return;
    setError(null);
    try {
      await remove({ toolId });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <h1>My listings</h1>
      <section className="card">
        <h2>List a tool</h2>
        <ToolForm submitLabel="List tool" onSubmit={(fields) => create(fields)} />
      </section>

      {error && <p className="error">{error}</p>}
      {tools === undefined ? (
        <p className="muted">Loading...</p>
      ) : tools.length === 0 ? (
        <p className="muted">You have not listed any tools yet.</p>
      ) : (
        <ul className="list">
          {tools.map((tool) => (
            <li key={tool._id} className="card">
              {editing === tool._id ? (
                <ToolForm
                  initial={{
                    name: tool.name,
                    category: tool.category,
                    condition: tool.condition,
                    description: tool.description,
                  }}
                  submitLabel="Save"
                  onSubmit={async (fields) => {
                    await update({ toolId: tool._id, ...fields });
                    setEditing(null);
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <>
                  <div className="row">
                    <strong>{tool.name}</strong>
                    <span
                      className={`badge ${tool.onLoan ? "status-approved" : "status-available"}`}
                    >
                      {tool.onLoan ? "On loan" : "Available"}
                    </span>
                  </div>
                  <p className="muted">
                    {tool.category}, {tool.condition} condition
                  </p>
                  {tool.description && <p>{tool.description}</p>}
                  <div className="actions">
                    <button className="button secondary" onClick={() => setEditing(tool._id)}>
                      Edit
                    </button>
                    <button className="button danger" onClick={() => onRemove(tool._id)}>
                      Delete
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
