import { Icon } from "../ui/icons";
import { SiteFooter, SiteHeader } from "./Frame";

export const Missing = () => (
  <>
    <SiteHeader page="other" />
    <main id="main" className="wrap py-24">
      <p className="num text-ink-2">404</p>
      <h1 className="display mt-2">Nothing is filed at this address</h1>
      <p className="lead mt-4 max-w-[52ch]">The link may be old or have a typing mistake.</p>
      <div className="mt-7 flex flex-wrap gap-3">
        <a href="/" className="btn btn-main">
          Go to the homepage
        </a>
        <a href="/demo" className="btn">
          <Icon name="play" /> Watch an inspection
        </a>
      </div>
    </main>
    <SiteFooter />
  </>
);
