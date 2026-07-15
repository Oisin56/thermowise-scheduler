"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { applyPlan, type ApplyAssignment } from "@/app/actions";

type Msg =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; assignments?: ApplyAssignment[] }
  | { role: "error"; content: string };

const INTRO =
  'I can see every job, its age and location. Try: "Plan next week" or "What should I do about the oldest jobs?"';

export function PlanningChat({ aiReady }: { aiReady: boolean }) {
  const [messages, setMessages] = useState<Msg[]>([
    { role: "assistant", content: INTRO },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [appliedIdx, setAppliedIdx] = useState<Set<number>>(new Set());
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

    // Build the history to send (only real user/assistant turns).
    const priorTurns = messages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content })) as {
      role: "user" | "assistant";
      content: string;
    }[];
    const history = [...priorTurns, { role: "user" as const, content: q }];

    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setBusy(true);
    scrollDown();

    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ history }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Planning failed.");
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply ?? "Here's a suggestion.",
          assignments: (data.assignments ?? []) as ApplyAssignment[],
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

  return (
    <div className="card chat">
      <div
        style={{
          fontFamily: "var(--disp)",
          fontWeight: 700,
          fontSize: 15,
          textTransform: "uppercase",
          letterSpacing: ".04em",
          marginBottom: 8,
        }}
      >
        Planning assistant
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
