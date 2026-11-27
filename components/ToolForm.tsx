"use client";

import { useState, type FormEvent } from "react";
import { CATEGORIES, CONDITIONS } from "@/convex/lib/catalog";
import { errorMessage } from "./format";

export type ToolFields = {
  name: string;
  category: (typeof CATEGORIES)[number];
  condition: (typeof CONDITIONS)[number];
  description: string;
};

const empty: ToolFields = { name: "", category: "power tools", condition: "good", description: "" };

export function ToolForm({
  initial = empty,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: ToolFields;
  submitLabel: string;
  onSubmit: (fields: ToolFields) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [fields, setFields] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(fields);
      if (!onCancel) setFields(empty);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>
        Name
        <input
          required
          minLength={2}
          maxLength={80}
          value={fields.name}
          onChange={(e) => setFields({ ...fields, name: e.target.value })}
        />
      </label>
      <label>
        Category
        <select
          value={fields.category}
          onChange={(e) =>
            setFields({ ...fields, category: e.target.value as ToolFields["category"] })
          }
        >
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Condition
        <select
          value={fields.condition}
          onChange={(e) =>
            setFields({ ...fields, condition: e.target.value as ToolFields["condition"] })
          }
        >
          {CONDITIONS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="wide">
        Short description
        <textarea
          maxLength={500}
          rows={2}
          value={fields.description}
          onChange={(e) => setFields({ ...fields, description: e.target.value })}
        />
      </label>
      {error && <p className="error wide">{error}</p>}
      <div className="actions wide">
        <button className="button" disabled={busy}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="button secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
