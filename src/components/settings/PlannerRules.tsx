"use client";

import { useRef, useState, useTransition } from "react";
import type { PlannerRule } from "@/lib/types";
import {
  addPlannerRule,
  deletePlannerRule,
  togglePlannerRule,
  updatePlannerRule,
} from "@/app/actions";

function RuleItem({ rule }: { rule: PlannerRule }) {
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rule.rule_text);
  const [err, setErr] = useState<string | null>(null);

  const run = (fn: () => Promise<unknown>, after?: () => void) => {
    setErr(null);
    startTransition(async () => {
      try {
        await fn();
        after?.();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Something went wrong.");
      }
    });
  };

  return (
    <li className={`rule-item${rule.active ? "" : " inactive"}`}>
      {editing ? (
        <>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            style={{ minHeight: 64 }}
          />
          <div className="rule-actions">
            <button
              className="btn btn-primary"
              disabled={isPending}
              onClick={() =>
                run(
                  () => updatePlannerRule(rule.id, draft),
                  () => setEditing(false),
                )
              }
            >
              Save
            </button>
            <button
              className="btn btn-ghost"
              disabled={isPending}
              onClick={() => {
                setDraft(rule.rule_text);
                setEditing(false);
              }}
            >
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="rule-text">
            {rule.rule_text}
            {rule.source === "from_chat" && (
              <span className="rule-src">from chat</span>
            )}
          </div>
          <div className="rule-actions">
            <button
              className={`toggle${rule.active ? " on" : ""}`}
              disabled={isPending}
              title={rule.active ? "Active — click to pause" : "Paused — click to activate"}
              onClick={() => run(() => togglePlannerRule(rule.id, !rule.active))}
            >
              <span className="knob" />
            </button>
            <button
              className="btn btn-ghost"
              disabled={isPending}
              onClick={() => setEditing(true)}
            >
              Edit
            </button>
            <button
              className="btn btn-ghost"
              disabled={isPending}
              onClick={() => {
                if (!window.confirm("Delete this rule?")) return;
                run(() => deletePlannerRule(rule.id));
              }}
            >
              Delete
            </button>
          </div>
        </>
      )}
      {err && <div className="error">{err}</div>}
    </li>
  );
}

export function PlannerRules({ rules }: { rules: PlannerRule[] }) {
  const [isPending, startTransition] = useTransition();
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const activeCount = rules.filter((r) => r.active).length;

  function add() {
    const t = text.trim();
    if (!t) return;
    setErr(null);
    const fd = new FormData();
    fd.set("rule_text", t);
    startTransition(async () => {
      try {
        await addPlannerRule(fd);
        setText("");
        taRef.current?.focus();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Couldn't save the rule.");
      }
    });
  }

  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <div className="section-title">Planner rules</div>
      <p className="sub" style={{ marginBottom: 12 }}>
        Standing preferences the AI planner must follow on every plan (e.g.
        &ldquo;never book Fridays after 2pm&rdquo;). {activeCount} active.
        Priority jobs and confirmed jobs always take precedence.
      </p>

      {rules.length > 0 && (
        <ul className="rule-list">
          {rules.map((r) => (
            <RuleItem key={r.id} rule={r} />
          ))}
        </ul>
      )}

      <label className="field" htmlFor="new_rule">
        Add a rule
      </label>
      <textarea
        id="new_rule"
        ref={taRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. Keep Mondays for walls jobs near Birr"
        style={{ minHeight: 64 }}
      />
      {err && <div className="error">{err}</div>}
      <div style={{ marginTop: 12 }}>
        <button className="btn btn-primary" onClick={add} disabled={isPending}>
          {isPending ? "Saving…" : "Add rule"}
        </button>
      </div>
    </div>
  );
}
