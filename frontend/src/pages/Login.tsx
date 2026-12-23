import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { post, type User } from "../api";
import { useTitle } from "../app/title";
import { PartPhoto, OutlineLayer } from "../case/Photo";
import home from "virtual:home";
import { photo } from "../site/data";
import { WorkButton } from "../ui/controls";
import { Icon, Mark } from "../ui/icons";
import { Problem, SAFETY } from "../ui/status";
import { ThemeSwitch } from "../ui/theme";

export function Login({ expired, onDone }: { expired: boolean; onDone: () => void }) {
  useTitle("Sign in");
  const client = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const login = useMutation({
    mutationFn: () => post<User>("/login", { username, password }),
    onSuccess: (user) => {
      onDone();
      client.setQueryData(["me"], user);
    },
  });
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="wrap flex min-h-16 items-center justify-between">
        <a href="/" className="flex min-h-11 items-center gap-2 text-base font-semibold">
          <Mark /> AeroTrace
        </a>
        <ThemeSwitch />
      </header>
      <main id="main" className="wrap grid flex-1 content-center items-center gap-x-20 gap-y-12 py-8 lg:grid-cols-2">
        <div className="mx-auto w-full max-w-md">
          <h1 className="display">Sign in to inspect parts</h1>
          <p className="mt-3 text-ink-2">
            Check photos, read the evidence and record decisions under your own name. Every decision goes into the audit log.
          </p>
          {expired && (
            <p role="status" className="mt-5 flex gap-2.5 bg-flag-wash px-4 py-3 text-flag">
              <Icon name="clock" className="mt-1 size-4" /> Your session has ended. Sign in and you return to the same page.
            </p>
          )}
          <form
            className="mt-6 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              login.mutate();
            }}
          >
            <label className="block">
              <span className="mb-1.5 block font-medium">User name</span>
              <input
                className="field"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <span className="mt-1.5 block text-xs text-ink-2">inspector, manager or engineer</span>
            </label>
            <div>
              <label htmlFor="password" className="mb-1.5 block font-medium">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  className="field pr-20"
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 px-4 font-medium text-accent"
                  aria-pressed={show}
                  aria-label="Show the password"
                  onClick={() => setShow(!show)}
                >
                  {show ? "Hide" : "Show"}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-ink-2">Set by whoever installed this copy.</p>
            </div>
            {login.isError && <Problem error={login.error} />}
            <WorkButton state={login.isPending ? "working" : "idle"} working="Signing in" className="btn-main w-full">
              Sign in
            </WorkButton>
          </form>
        </div>
        <div className="mx-auto w-full max-w-[520px]">
          <PartPhoto {...photo(home.main.slug)} alt="Metal nut with a scratched region outlined" sizes="(min-width: 1024px) 520px, 92vw" className="max-lg:hidden" eager>
            <OutlineLayer outline={home.main.outline!} />
          </PartPhoto>
          <div className="border-t pt-5 lg:mt-5 lg:border-0 lg:pt-0">
            <h2 className="title">No account? Watch one</h2>
            <p className="mt-1 text-ink-2">The public demo replays four recorded inspections, with every source.</p>
            <a href="/demo" className="btn mt-4">
              <Icon name="play" /> Watch an inspection
            </a>
          </div>
        </div>
      </main>
      <footer className="wrap py-5 text-xs text-ink-2">{SAFETY}</footer>
    </div>
  );
}
