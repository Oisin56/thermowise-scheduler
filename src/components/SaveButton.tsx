"use client";

import { useFormStatus } from "react-dom";

export function SaveButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary" type="submit" disabled={pending}>
      {pending ? (
        <>
          <span className="spin" />
          Saving…
        </>
      ) : (
        label
      )}
    </button>
  );
}
