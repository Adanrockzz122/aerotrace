import { QueryCache, QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, StrictMode, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router";
import { ApiError, api, post, type User } from "./api";
import { type Command, Keys, Palette, Shortcuts } from "./app/Palette";
import { Forbidden, NotFound, Offline } from "./app/States";
import "./index.css";
import { CasePage } from "./pages/Case";
import { Cases } from "./pages/Cases";
import { Inspect } from "./pages/Inspect";
import { Login } from "./pages/Login";
import { Icon, Mark } from "./ui/icons";
import { Loading, Problem, SAFETY } from "./ui/status";
import { setDark, ThemeSwitch, useDark } from "./ui/theme";
import { Toasts } from "./ui/toast";

const Overview = lazy(() => import("./pages/Overview").then((m) => ({ default: m.Overview })));
const QualityLab = lazy(() => import("./pages/QualityLab").then((m) => ({ default: m.QualityLab })));
const Audit = lazy(() => import("./pages/Audit").then((m) => ({ default: m.Audit })));

const LINKS = [
  { to: "/inspect", label: "Inspect", key: "i", oversight: false },
  { to: "/cases", label: "Cases", key: "c", oversight: false },
  { to: "/overview", label: "Overview", key: "o", oversight: true },
  { to: "/quality", label: "Quality lab", key: "q", oversight: true },
  { to: "/audit", label: "Audit", key: "a", oversight: true },
];

function Shell({ user }: { user: User }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const dark = useDark();
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const oversight = user.role !== "inspector";
  const links = LINKS.filter((l) => oversight || !l.oversight);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  // A new page starts at its top, and screen readers continue there.
  useEffect(() => {
    setMenu(false);
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  const signOut = async () => {
    await post("/logout", {});
    client.setQueryData(["me"], null);
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== "me" });
    navigate("/signin");
  };
  const commands = useMemo<Command[]>(
    () => [
      ...links.map((l) => ({ id: l.to.slice(1), label: `Go to ${l.label}`, icon: "arrow" as const, keys: `g ${l.key}`, run: () => navigate(l.to) })),
      { id: "waiting", label: "Show cases waiting for a decision", icon: "person", run: () => navigate("/cases?status=awaiting_review") },
      { id: "theme", label: dark ? "Use light mode" : "Use dark mode", icon: dark ? "sun" : "moon", run: () => setDark(!dark) },
      { id: "shortcuts", label: "Show keyboard shortcuts", icon: "menu", run: () => setHelp(true) },
      { id: "home", label: "Open the public homepage", icon: "out", run: () => window.location.assign("/") },
      { id: "signout", label: "Sign out", icon: "cross", run: signOut },
    ],
    [dark, user.role],
  );

  useEffect(() => {
    let armed = 0;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette((open) => !open);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement).closest("input:not([type=radio],[type=range]), textarea, select, dialog")) return;
      if (event.key === "?") setHelp(true);
      else if (event.key === "g") {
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

  return (
    <div className="flex min-h-dvh flex-col print:block">
      <a href="#main" className="btn btn-main absolute top-2 left-2 z-30 -translate-y-20 focus:translate-y-0">
        Skip to content
      </a>
      <Offline />
      <header className="border-b print:hidden" style={{ viewTransitionName: "header" }}>
        <div className="wrap flex min-h-16 flex-wrap items-center gap-x-2">
          <a href="/" className="mr-4 flex min-h-11 items-center gap-2 text-base font-semibold" title="Public homepage">
            <Mark /> AeroTrace
          </a>
          <nav
            id="nav"
            aria-label="Main"
            className={`${menu ? "flex" : "hidden"} order-last w-full flex-col border-t py-2 lg:order-none lg:flex lg:w-auto lg:flex-row lg:border-0 lg:py-0`}
          >
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `flex min-h-11 items-center px-3 hover:text-ink ${isActive ? "font-medium text-ink underline decoration-accent decoration-2 underline-offset-8" : "text-ink-2"}`
                }
              >
                {l.label}
              </NavLink>
            ))}
            <button type="button" className="flex min-h-11 items-center px-3 text-ink-2 lg:hidden" onClick={signOut}>
              Sign out ({user.role})
            </button>
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <button type="button" className="btn btn-bare max-xl:btn-icon text-ink-2" aria-label="Search cases and commands" onClick={() => setPalette(true)}>
              <Icon name="search" />
              <span className="flex items-center gap-2 font-normal max-xl:hidden">
                Search <Keys keys="Ctrl K" />
              </span>
            </button>
            <ThemeSwitch />
            <span className="ml-3 hidden items-center gap-3 lg:flex">
              <span className="text-ink-2">{user.username === user.role ? user.role : `${user.username}, ${user.role}`}</span>
              <button type="button" className="btn" onClick={signOut}>
                Sign out
              </button>
            </span>
            <button type="button" className="btn btn-icon lg:hidden" aria-label="Menu" aria-expanded={menu} aria-controls="nav" onClick={() => setMenu(!menu)}>
              <Icon name={menu ? "cross" : "menu"} />
            </button>
          </div>
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1} className="wrap flex-1 pt-8 pb-20 outline-none print:max-w-none print:p-0">
        <Suspense fallback={<Loading what="the page" />}>
          <Routes>
            <Route path="/signin" element={<Navigate to="/inspect" replace />} />
            <Route path="/inspect" element={<Inspect />} />
            <Route path="/cases" element={<Cases />} />
            <Route path="/cases/:id" element={<CasePage user={user} />} />
            {LINKS.filter((l) => l.oversight).map(({ to }) => (
              <Route
                key={to}
                path={to}
                element={!oversight ? <Forbidden user={user} /> : to === "/overview" ? <Overview /> : to === "/quality" ? <QualityLab /> : <Audit />}
              />
            ))}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <footer className="border-t print:hidden">
        <p className="wrap py-5 text-xs text-ink-2">
          {SAFETY} Photos: MVTec AD, CC BY-NC-SA 4.0. Part records, limits and past cases are synthetic.
        </p>
      </footer>
      <Palette open={palette} onClose={() => setPalette(false)} commands={commands} />
      <Shortcuts open={help} onClose={() => setHelp(false)} commands={commands} />
      <Toasts />
    </div>
  );
}

let expired = false;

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
  if (me.isPending) return <div className="wrap py-10"><Loading what="AeroTrace" rows={3} /></div>;
  if (me.isError)
    return (
      <div className="wrap py-10">
        <Problem error={me.error} retry={() => me.refetch()} />
        <Link to="/demo" reloadDocument className="link mt-4 inline-flex min-h-11 items-center">
          Watch a recorded inspection instead
        </Link>
      </div>
    );
  if (!me.data) return <Login expired={expired} onDone={() => (expired = false)} />;
  return <Shell user={me.data} />;
}

const client: QueryClient = new QueryClient({
  // An expired session leads to the sign-in page, whichever request notices it first.
  queryCache: new QueryCache({
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401 && client.getQueryData(["me"])) {
        expired = true;
        client.setQueryData(["me"], null);
      }
    },
  }),
  defaultOptions: {
    queries: {
      retry: (count, error) => count < 2 && !(error instanceof ApiError && [401, 403, 404, 422].includes(error.status)),
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      {/* Page changes happen at once, so the image can move from the list to the case. */}
      <BrowserRouter useTransitions={false}>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
