import type { ReactNode } from "react";
import { Icon, Mark } from "../ui/icons";
import { SAFETY } from "../ui/status";
import { ThemeSwitch } from "../ui/theme";
import { SETUP, STATIC } from "./data";

export function SiteHeader({ page }: { page: "home" | "demo" | "other" }) {
  const links = [
    ["/#how", "How it works"],
    ["/#results", "Results"],
    ["/#limits", "Limits"],
    ["/demo", "Demo"],
  ];
  return (
    <header className="border-b" style={{ viewTransitionName: "header" }}>
      <a href="#main" className="btn btn-main absolute top-2 left-2 z-30 -translate-y-20 focus:translate-y-0">
        Skip to content
      </a>
      <div className="wrap flex min-h-16 items-center gap-1 sm:gap-2">
        <a href="/" className="mr-auto flex min-h-11 items-center gap-2 text-base font-semibold" aria-current={page === "home" ? "page" : undefined}>
          <Mark /> AeroTrace
        </a>
        <nav aria-label="Main" className="flex">
          {links.map(([href, label]) => (
            <a
              key={href}
              href={href}
              aria-current={page === "demo" && href === "/demo" ? "page" : undefined}
              className={`min-h-11 items-center px-3 text-ink-2 hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-accent aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8 ${href === "/demo" ? "flex" : "hidden md:flex"}`}
            >
              {label}
            </a>
          ))}
        </nav>
        <ThemeSwitch />
        <a href={STATIC ? "/#run" : "/inspect"} className="btn ml-2 max-sm:hidden">
          {STATIC ? "Run the full app" : "Open the app"}
        </a>
      </div>
    </header>
  );
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a className="link inline-flex min-h-11 items-center gap-1.5" href={href} target="_blank" rel="noreferrer">
    {children} <Icon name="out" className="size-3.5" />
  </a>
);

export const SiteFooter = () => (
  <footer className="mt-24 border-t bg-sunk py-12">
    <div className="wrap grid gap-x-12 gap-y-10 md:grid-cols-[5fr_7fr]">
      <div>
        <p className="title">Built by Mohammed Adan</p>
        <p className="mt-2 max-w-[44ch] text-ink-2">
          Designed, trained, tested and written up as a portfolio project.
        </p>
        <p className="mt-3 flex flex-wrap gap-x-6">
          <Out href="https://github.com/Adanrockzz122">GitHub</Out>
          <Out href="https://www.linkedin.com/in/mohammedadan-ai">LinkedIn</Out>
          <Out href="https://adan-portfolio.pages.dev">Portfolio</Out>
        </p>
        {STATIC ? (
          <Out href={SETUP}>Set up the full app on your computer</Out>
        ) : (
          <a href="/inspect" className="link inline-flex min-h-11 items-center">
            Open the app (needs an account)
          </a>
        )}
      </div>
      <div className="space-y-4 text-ink-2">
        <p className="text-ink">
          <strong className="font-semibold">Safety notice.</strong> {SAFETY}
        </p>
        <p>
          Part photos: <a className="link" href="https://www.mvtec.com/company/research/datasets/mvtec-ad" target="_blank" rel="noreferrer">MVTec AD</a>{" "}
          by MVTec Software GmbH, licence{" "}
          <a className="link" href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-NC-SA 4.0
          </a>
          . Resized, with heatmaps and outlines added, and shared under the same licence for non-commercial use.
        </p>
        <p>
          Handbook passages: FAA AC 43.13-1B, FAA-H-8083-30B, FAA-H-8083-31B and NASA RP-1228, works of the US government.
          Part records, limits and past cases are synthetic. Typefaces: Archivo and B612 Mono, SIL Open Font License.
        </p>
      </div>
    </div>
  </footer>
);
