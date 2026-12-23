import type { Action } from "../api";
import { ACTIONS, INK } from "../ui/status";
import { Icon } from "../ui/icons";

const ORDER: Action[] = ["accept", "rework", "reject", "escalate"];

/** The four possible decisions. Nothing is chosen in advance, so agreeing is also a deliberate act. */
export function DecisionChoices({
  value,
  onChange,
  legend,
  options = ORDER,
}: {
  value: Action | "";
  onChange: (action: Action) => void;
  legend: React.ReactNode;
  options?: Action[];
}) {
  return (
    <fieldset>
      <legend className="mb-3 text-ink-2">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((action) => {
          const { title, hint, icon, tone } = ACTIONS[action];
          return (
            <label
              key={action}
              className="flex min-h-14 cursor-pointer items-start gap-3 rounded-ctl border border-rule-strong bg-sheet px-3 py-2.5 transition-colors duration-100 hover:border-ink has-checked:border-ink has-checked:bg-sunk has-checked:shadow-[inset_0_0_0_1px_var(--ink)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input
                type="radio"
                name="action"
                required
                value={action}
                className="sr-only"
                checked={value === action}
                onChange={() => onChange(action)}
              />
              <Icon name={icon} className={`mt-0.5 size-4 ${INK[tone]}`} />
              <span className="min-w-0">
                <span className="block font-semibold">{title}</span>
                <span className="block text-xs text-ink-2">{hint}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
