import { Moon, Sun } from "lucide-react";
import { useUiVersion } from "../../../ui-version";
import { IconButton } from "../actions/IconButton";

/** Switches the new view between dark and light. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useUiVersion();
  const dark = resolvedTheme === "dark";
  return (
    <IconButton
      label="Switch theme"
      tooltip={false}
      icon={dark ? <Sun /> : <Moon />}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="size-9"
    />
  );
}
