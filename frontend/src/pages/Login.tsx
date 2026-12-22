import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { post, type User } from "../api";
import { Problem } from "../ui";

export function Login() {
  const client = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: () => post<User>("/login", { username, password }),
    onSuccess: (user) => client.setQueryData(["me"], user),
  });
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
      <h1>AeroTrace</h1>
      <p className="mt-1 mb-5 text-ink-2">
        Find surface defects on metal parts, check them against public engineering documents, and
        record the decision.
      </p>
      <form
        className="sheet space-y-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          login.mutate();
        }}
      >
        <label className="block">
          <span className="mb-1 block font-medium">User name</span>
          <input
            className="field"
            autoComplete="username"
            required
            autoFocus
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1 block font-medium">Password</span>
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {login.isError && <Problem error={login.error} />}
        <button className="btn btn-main w-full" disabled={login.isPending}>
          {login.isPending ? "Signing in" : "Sign in"}
        </button>
        <p className="text-[13px] text-ink-2">
          Demo users: inspector, manager and engineer. The password is the one set for this
          installation.
        </p>
      </form>
    </main>
  );
}
