import type { MissingKey } from "@/lib/env";

export function MissingKeysNotice({
  missing,
  intro,
}: {
  missing: MissingKey[];
  intro?: string;
}) {
  return (
    <div className="notice">
      <h3>Add your keys to get started</h3>
      <p style={{ marginBottom: 10 }}>
        {intro ??
          "This screen needs some settings that aren't filled in yet."}
      </p>
      <ul style={{ margin: "0 0 10px 18px" }}>
        {missing.map((k) => (
          <li key={k.name} style={{ marginBottom: 4 }}>
            <code>{k.name}</code> — {k.description}
          </li>
        ))}
      </ul>
      <p style={{ fontSize: 13, color: "var(--ink-soft)" }}>
        Copy <code>.env.example</code> to <code>.env.local</code>, paste in the
        values, then restart the app. Step-by-step help is in{" "}
        <code>SETUP.md</code>.
      </p>
    </div>
  );
}
