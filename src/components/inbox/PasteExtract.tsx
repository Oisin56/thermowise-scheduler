"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const SAMPLES: { label: string; body: string }[] = [
  {
    label: "EnergyFirst job",
    body: `From: dispatch@energyfirst.ie
Subject: New job allocation EF-2468

Hi Thermowise,

New attic job for you. Homeowner is Mary Fitzgerald, 14 Abbey Road, Ferbane, Co. Offaly, R42 K2W8. Phone 087 612 4455. Attic area approx 105 sqm, 300mm mineral wool top-up. Please schedule within 3 weeks.

Regards, EnergyFirst dispatch`,
  },
  {
    label: "GreenHome job",
    body: `From: ops@greenhomeretrofit.ie
Subject: GH-0925 — cavity + attic, Portarlington

Job ref GH-0925. Combined cavity wall pump and attic insulation. Client: John Dempsey, Rosanna Road, Portarlington, Co. Laois, R32 XH77, mob 086 300 8811. House is approx 130 m2 walls, attic 85 m2 — call it 130 sqm for the walls figure. Access any weekday.

Thanks, Sinead`,
  },
  {
    label: "A query",
    body: `From: dispatch@energyfirst.ie
Subject: RE: EF-2417 Tullamore

Lads, homeowner in Tullamore (EF-2417) is asking when ye are coming — she's been waiting nearly two months. Can you give me a date today please?

Tom`,
  },
];

export function PasteExtract({ aiReady }: { aiReady: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const router = useRouter();

  async function extract() {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setIsError(false);
    setStatus("Reading email…");
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Extraction failed.");

      if (data.kind === "draft") {
        setStatus("Job extracted — review the draft on the right and approve it.");
      } else if (data.kind === "query") {
        setStatus(
          data.matched_job
            ? "Filed as a query and linked to an existing job."
            : "Filed as a query, not a new job.",
        );
      } else {
        setStatus("Done.");
      }
      setText("");
      router.refresh();
    } catch (e) {
      setIsError(true);
      setStatus(e instanceof Error ? e.message : "Extraction failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Paste the full email here…"
      />
      <div
        style={{
          display: "flex",
          gap: 8,
          marginTop: 10,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <button
          className="btn btn-primary"
          onClick={extract}
          disabled={busy || !aiReady}
        >
          {busy ? (
            <>
              <span className="spin" />
              Reading…
            </>
          ) : (
            "Extract job"
          )}
        </button>
        {status && (
          <span
            style={{
              fontSize: 12.5,
              color: isError ? "var(--red)" : "var(--muted)",
            }}
          >
            {status}
          </span>
        )}
      </div>

      {!aiReady && (
        <p className="sub" style={{ marginTop: 10 }}>
          The AI key isn&apos;t set yet, so paste-to-extract is off. You can
          still add jobs by hand below.
        </p>
      )}

      <div className="samples">
        <span style={{ fontSize: 12, color: "var(--muted)" }}>Try a sample:</span>
        {SAMPLES.map((s) => (
          <button key={s.label} onClick={() => setText(s.body)}>
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
