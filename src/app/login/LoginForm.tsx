"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "@/app/auth/actions";

const initialState: LoginState = { error: null };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialState);

  return (
    <form action={formAction}>
      <label className="field" htmlFor="email">
        Email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="username"
        required
      />

      <label className="field" htmlFor="password">
        Password
      </label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />

      {state.error && <div className="error">{state.error}</div>}

      <button
        className="btn btn-primary"
        type="submit"
        disabled={pending}
        style={{ width: "100%", marginTop: 16 }}
      >
        {pending ? (
          <>
            <span className="spin" />
            Signing in…
          </>
        ) : (
          "Log in"
        )}
      </button>
    </form>
  );
}
