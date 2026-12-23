import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate } from "react-router";
import { api, type Inspection, sentence, type Summary, when } from "../api";
import { ActionTag, RouteTag, statusText } from "../ui/status";
import { calm } from "../ui/controls";
import { Icon } from "../ui/icons";

const COLUMNS = "lg:grid-cols-[56px_minmax(110px,1fr)_minmax(150px,1.3fr)_minmax(90px,1fr)_56px_0px_minmax(150px,1.3fr)_minmax(110px,0.8fr)]";

/** Cases as rows with their photo. The photo travels to the case page where the browser supports it. */
export function CaseRows({ items }: { items: Summary[] }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const load = (id: string) =>
    client.prefetchQuery({ queryKey: ["case", id], queryFn: () => api<Inspection>(`/inspections/${id}`), staleTime: 5000 });
  const open = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    // Only when the case is already here. Waiting for it would slow down the click.
    if (!document.startViewTransition || calm() || !client.getQueryData(["case", id])) return;
    event.preventDefault();
    const image = event.currentTarget.querySelector<HTMLElement>("[data-thumb]");
    if (image) image.style.viewTransitionName = "part-photo";
    document.startViewTransition(() => flushSync(() => navigate(`/cases/${id}`)));
  };
  return (
    <div>
      <div className={`hidden gap-4 border-b border-rule-strong pb-2 text-xs text-ink-2 lg:grid ${COLUMNS}`} aria-hidden>
        <span />
        <span>Part</span>
        <span>Screening</span>
        <span>Defect type</span>
        <span className="text-right">p-value</span>
        <span />
        <span>Decision</span>
        <span>Opened</span>
      </div>
      <ul>
        {items.map((c) => (
          <li key={c.id} className="border-b">
            <Link
              to={`/cases/${c.id}`}
              onPointerEnter={() => load(c.id)}
              onFocus={() => load(c.id)}
              onClick={(e) => open(e, c.id)}
              className={`grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 py-2.5 transition-colors duration-100 hover:bg-sunk lg:gap-4 ${COLUMNS}`}
            >
              <Thumb id={c.id} />
              <span className="code font-medium text-accent">{c.part_number}</span>
              <span className="max-lg:order-3 max-lg:col-start-2">
                <RouteTag route={c.route} />
              </span>
              <span className="text-ink-2 max-lg:hidden lg:text-ink">{c.defect_type ? sentence(c.defect_type) : ""}</span>
              <span className="num text-right max-lg:hidden">{c.p_value?.toFixed(3) ?? ""}</span>
              <span className="max-lg:hidden" />
              <span className="max-lg:order-4 max-lg:col-start-2 max-lg:text-ink-2">
                {c.final_action ? <ActionTag action={c.final_action} /> : statusText(c.status)}
              </span>
              <span className="num text-xs whitespace-nowrap text-ink-2 lg:text-sm">{when(c.created_at)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Thumb({ id }: { id: string }) {
  const [gone, setGone] = useState(false);
  return gone ? (
    <span className="flex size-14 items-center justify-center border border-dashed border-rule-strong text-ink-2 max-lg:row-span-3 max-lg:size-16" title="Photo no longer stored">
      <Icon name="cross" />
    </span>
  ) : (
    <img
      data-thumb
      src={`/api/inspections/${id}/thumb.webp`}
      alt=""
      width={64}
      height={64}
      loading="lazy"
      onError={() => setGone(true)}
      className="size-14 bg-plate object-cover max-lg:row-span-3 max-lg:size-16"
    />
  );
}
