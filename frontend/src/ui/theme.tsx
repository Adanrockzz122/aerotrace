import { useSyncExternalStore } from "react";
import { Switch } from "./controls";
import { Icon } from "./icons";

const KEY = "aerotrace-theme";
const listeners = new Set<() => void>();
const read = () => document.documentElement.dataset.theme === "dark";

export function setDark(dark: boolean) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  try {
    localStorage.setItem(KEY, dark ? "dark" : "light");
  } catch {
    // Private windows may refuse. The theme still changes for this page.
  }
  for (const tell of listeners) tell();
}

export const useDark = () =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => void listeners.delete(tell);
    },
    read,
    () => false,
  );

export function ThemeSwitch() {
  const dark = useDark();
  return (
    <Switch
      on={dark}
      onChange={setDark}
      label="Dark mode"
      hideLabel
      icon={<Icon name={dark ? "moon" : "sun"} className="size-4 text-ink-2" />}
    />
  );
}
