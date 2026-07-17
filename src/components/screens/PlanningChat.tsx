"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  applyPlan,
  saveRuleFromChat,
  type ApplyAssignment,
} from "@/app/actions";

type Msg =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      assignments?: ApplyAssignment[];
      suggestedRule?: string | null;
    }
  | { role: "error"; content: string };

const INTRO =
  'I can see every job, its age and location. Try: "Plan next week" or "What should I do about the oldest jobs?"';

export function PlanningChat({
  aiReady,
  initialMessages = [],
  activeRuleCount = 0,
}: {
  aiReady: boolean;
  initialMessages?: { role: "user" | "assistant"; content: string }[];
  activeRuleCount?: number;
}) {
  const [messages, setMessages] = useState<Msg[]>(
    initialMessages.length > 0
      ? initialMessages.map((m) => ({ role: m.role, content: m.content }))
      : [{ role: "assistant", content: INTRO }],
  );
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [appliedIdx, setAppliedIdx] = useState<Set<number>>(new Set());
  const [savedRuleIdx, setSavedRuleIdx] = useState<Set<number>>(new Set());
  const [dismissedRuleIdx, setDismissedRuleIdx] = useState<Set<number>>(
    new Set(),
  );
  const [ruleCount, setRuleCount] = useState(activeRuleCount);
  const logRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  function scrollDown() {
    requestAnimationFrame(() => {
      if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
    });
  }

  async function send() {
    const q = input.trim();
    if (!q || busy) return;
    setInput("");

    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setBusy(true);
    scrollDown();

    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: q }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Planning failed.");
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply ?? "Here's a suggestion.",
          assignments: (data.assignments ?? []) as ApplyAssignment[],
          suggestedRule:
            typeof data.suggested_rule === "string" ? data.suggested_rule : null,
        },
      ]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        {
          role: "error",
          content: e instanceof Error ? e.message : "Planning failed.",
        },
      ]);
    } finally {
      setBusy(false);
      scrollDown();
    }
  }

  async function apply(idx: number, assignments: ApplyAssignment[]) {
    setBusy(true);
    try {
      const { scheduled } = await applyPlan(assignments);
      setAppliedIdx((prev) => new Set(prev).add(idx));
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Done — ${scheduled} job${scheduled === 1 ? "" : "s"} scheduled. They're now on the map and calendar (amber, awaiting confirmation).`,
        },
      ]);
      router.refresh();
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        {
          role: "error",
          content: e instanceof Error ? e.message : "Couldn't apply the plan.",
        },
      ]);
    } finally {
      setBusy(false);
      scrollDown();
    }
  }

  async function saveRule(idx: number, text: string) {
    try {
      await saveRuleFromChat(text);
      setSavedRuleIdx((prev) => new Set(prev).add(idx));
      setRuleCount((n) => n + 1);
      router.refresh();
    } catch {
      // leave the chip so the user can retry
    }
  }

  return (
    <div className="card chat">
      <div className="chat-head">
        <div className="chat-title">Planning assistant</div>
        <Link href="/settings" className="rules-indicator" title="Manage planner rules">
          {ruleCount} rule{ruleCount === 1 ? "" : "s"}
        </Link>
      </div>

      <div className="chat-log" ref={logRef}>
        {messages.map((m, i) => {
          if (m.role === "error")
            return (
              <div key={i} className="msg err">
                {m.content}
              </div>
            );
          if (m.role === "user")
            return (
              <div key={i} className="msg user">
                {m.content}
              </div>
            );
          const assignments = m.assignments ?? [];
          const rule = m.suggestedRule;
          return (
            <div key={i} className="msg ai">
              {m.content}
              {assignments.length > 0 && !appliedIdx.has(i) && (
                <button
                  className="btn btn-primary apply"
                  onClick={() => apply(i, assignments)}
                  disabled={busy}
                >
                  Apply plan ({assignments.length} job
                  {assignments.length === 1 ? "" : "s"})
                </button>
              )}
              {assignments.length > 0 && appliedIdx.has(i) && (
                <button className="btn btn-ghost apply" disabled>
                  Applied ✓
                </button>
              )}
              {rule && !dismissedRuleIdx.has(i) && (
                <div className="rule-chip">
                  {savedRuleIdx.has(i) ? (
                    <span className="rule-chip-saved">
                      ✓ Saved as a standing rule
                    </span>
                  ) : (
                    <>
                      <span className="rule-chip-text">
                        Save as standing rule: &ldquo;{rule}&rdquo;
                      </span>
                      <div className="rule-chip-actions">
                        <button
                          className="btn btn-primary"
                          onClick={() => saveRule(i, rule)}
                          disabled={busy}
                        >
                          Save
                        </button>
                        <button
                          className="btn btn-ghost"
                          onClick={() =>
                            setDismissedRuleIdx((prev) =>
                              new Set(prev).add(i),
                            )
                          }
                        >
                          Dismiss
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {busy && (
          <div className="msg ai">
            <span className="spin" />
            Planning…
          </div>
        )}
      </div>

      <div className="chat-in">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder={aiReady ? "Plan next week…" : "AI key not set"}
          disabled={!aiReady || busy}
        />
        <button
          className="btn btn-primary"
          onClick={send}
          disabled={!aiReady || busy}
        >
          Send
        </button>
      </div>

      {!aiReady && (
        <p className="sub" style={{ marginTop: 8 }}>
          Add your <code>ANTHROPIC_API_KEY</code> to turn on the planner.
        </p>
      )}
    </div>
  );
}
