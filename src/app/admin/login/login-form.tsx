"use client";

import { useActionState } from "react";
import { loginAction } from "../actions";

type LoginState = { error?: string };
const initial: LoginState = {};

export function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, initial);

  return (
    <form action={formAction} className="space-y-5">
      <div>
        <label htmlFor="email" className="ticket-label block">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="ticket-input mt-1"
        />
      </div>
      <div>
        <label htmlFor="password" className="ticket-label block">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="ticket-input mt-1"
        />
      </div>

      {state.error ? (
        <p className="border-2 border-bosch-red/40 bg-bosch-red/5 px-3 py-2 text-sm text-bosch-red">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="ticket-cta w-full bg-bosch-red px-4 py-3.5 text-left text-lg font-bold tracking-wide text-bosch-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Signing in…" : "Sign in →"}
      </button>
    </form>
  );
}
