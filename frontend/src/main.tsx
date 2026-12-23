import { QueryCache, QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import { ApiError, api, post, type User } from "./api";
import "./index.css";
import { Audit } from "./pages/Audit";
import { CasePage } from "./pages/Case";
import { Cases } from "./pages/Cases";
import { Inspect } from "./pages/Inspect";
import { Login } from "./pages/Login";
import { Overview } from "./pages/Overview";
import { QualityLab } from "./pages/QualityLab";
import { Loading, Problem } from "./ui";

const LINKS = [
  { to: "/", label: "Inspect", key: "i", oversight: false },
  { to: "/cases", label: "Cases", key: "c", oversight: false },
  { to: "/overview", label: "Overview", key: "o", oversight: true },
  { to: "/quality", label: "Quality lab", key: "q", oversight: true },
  { to: "/audit", label: "Audit", key: "a", oversight: true },
];

function Shell({ user }: { user: User }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const links = LINKS.filter((l) => !l.oversight || user.role !== "inspector");

  useEffect(() => setOpen(false), [location.pathname]);

  // Press g, then the first letter of a page name.
  useEffect(() => {
    let armed = 0;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if (event.key === "g") {
        armed = Date.now();
        return;
      }
      const link = links.find((l) => l.key === event.key);
      if (link && Date.now() - armed < 1200) navigate(link.to);
      armed = 0;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const signOut = async () => {
    await post("/logout", {});
    client.setQueryData(["me"], null);
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== "me" });
    navigate("/");
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="btn btn-main absolute top-2 left-2 z-20 -translate-y-20 focus:translate-y-0"
      >
        Skip to content
      </a>
      <header className="border-b bg-sheet">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-stretch px-4 lg:px-6">
          <NavLink to="/" className="flex items-center gap-2 py-3 pr-8 text-base font-semibold">
            <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden>
              <path d="M10 1.5 17.4 5.7v8.6L10 18.5 2.6 14.3V5.7Z" />
              <circle cx="10" cy="10" r="3.6" />
              <path d="M10 .5v4M10 15.5v4M.5 10h4M15.5 10h4" className="text-flag" stroke="currentColor" />
            </svg>
            AeroTrace
          </NavLink>
          <button
            className="btn my-2 ml-auto md:hidden"
            aria-expanded={open}
            aria-controls="nav"
            onClick={() => setOpen(!open)}
          >
            Menu
          </button>
          <nav
            id="nav"
            aria-label="Main"
            className={`${open ? "flex" : "hidden"} w-full flex-col border-t py-1 md:flex md:w-auto md:flex-row md:border-t-0 md:py-0`}
          >
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === "/"}
                className={({ isActive }) =>
                  `flex items-center border-b-2 px-3 py-2.5 md:pt-3 ${isActive ? "border-accent font-semibold" : "border-transparent text-ink-2 hover:text-ink"}`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
          <div className={`${open ? "flex" : "hidden"} items-center gap-3 py-2 md:ml-auto md:flex`}>
            <span className="text-ink-2">
              {user.username === user.role ? user.role : `${user.username}, ${user.role}`}
            </span>
            <button className="btn" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 lg:px-6">
        <Routes>
          <Route path="/" element={<Inspect />} />
          <Route path="/cases" element={<Cases />} />
          <Route path="/cases/:id" element={<CasePage user={user} />} />
          {user.role !== "inspector" && (
            <>
              <Route path="/overview" element={<Overview />} />
              <Route path="/quality" element={<QualityLab />} />
              <Route path="/audit" element={<Audit />} />
            </>
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}

const Footer = () => (
  <footer className="border-t px-4 py-3 text-center text-[13px] text-ink-2">
    Portfolio project on public data. Not a certified airworthiness tool: do not use it to accept or
    reject real aircraft parts.
  </footer>
);

function App() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () =>
      api<User>("/me").catch((error) => {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }),
    staleTime: Infinity,
  });
  if (me.isPending) return <Loading what="AeroTrace" />;
  if (me.isError)
    return (
      <div className="mx-auto max-w-xl p-6">
        <Problem error={me.error} retry={() => me.refetch()} />
      </div>
    );
  if (!me.data)
    return (
      <div className="flex min-h-dvh flex-col">
        <Login />
        <Footer />
      </div>
    );
  return <Shell user={me.data} />;
}

const client: QueryClient = new QueryClient({
  // An expired session leads to the sign-in page, whichever request notices it first.
  queryCache: new QueryCache({
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) client.setQueryData(["me"], null);
    },
  }),
  defaultOptions: {
    queries: {
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status in { 401: 1, 403: 1, 404: 1 }),
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
