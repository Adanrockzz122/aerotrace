import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import { ApiError, type User } from "../api";
import { Icon } from "../ui/icons";
import { Problem } from "../ui/status";

const Full = ({ code, title, children, actions }: { code?: string; title: string; children: ReactNode; actions: ReactNode }) => (
  <div className="py-16 lg:py-24">
    {code && <p className="num text-ink-2">{code}</p>}
    <h1 className="display mt-1">{title}</h1>
    <p className="lead mt-3 max-w-[56ch]">{children}</p>
    <div className="mt-7 flex flex-wrap gap-3">{actions}</div>
  </div>
);

export const NotFound = ({ what = "page" }: { what?: "page" | "case" }) => (
  <Full
    code="404"
    title={what === "case" ? "There is no such case" : "Nothing is filed at this address"}
    actions={
      <>
        <Link to="/cases" className="btn btn-main">
          See all cases
        </Link>
        <Link to="/inspect" className="btn">
          Inspect a part
        </Link>
      </>
    }
  >
    The link may be old or have a typing mistake.
  </Full>
);

export const Forbidden = ({ user }: { user: User }) => (
  <Full
    code="403"
    title="Your role cannot open this page"
    actions={
      <Link to="/cases" className="btn btn-main">
        Go to your cases
      </Link>
    }
  >
    You are signed in as {user.role}. Overview, Quality lab and Audit are for managers and engineers. Ask one of them, or sign in
    with another account.
  </Full>
);

/** The right page for a failed request: not found, not allowed, or something that a retry can fix. */
export function Failure({ error, retry, what = "page", user }: { error: unknown; retry: () => void; what?: "page" | "case"; user?: User }) {
  if (error instanceof ApiError && [404, 422].includes(error.status)) return <NotFound what={what} />;
  if (error instanceof ApiError && error.status === 403 && user) return <Forbidden user={user} />;
  return <Problem error={error} retry={retry} />;
}

export function Offline() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return (
    <div role="status">
      {offline && (
        <p className="flex items-center justify-center gap-2 bg-flag-wash px-4 py-2 font-medium text-flag">
          <Icon name="offline" /> You are offline. What you see may be old, and decisions cannot be saved.
        </p>
      )}
    </div>
  );
}
