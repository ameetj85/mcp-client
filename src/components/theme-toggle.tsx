"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, Monitor, Moon, Sun } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  applyTheme,
  readThemePreference,
  setThemePreference,
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  type ThemePreference,
} from "@/lib/theme";

const OPTIONS: Array<{ value: ThemePreference; label: string; Icon: typeof Sun }> = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) {
      applyTheme(readThemePreference()); // keep other tabs in sync
      onChange();
    }
  };
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Theme dropdown: Light / Dark / System, with the current choice checked. */
export function ThemeToggle({ className }: { className?: string }) {
  // Server render (and hydration) assume "system"; the real value is read on the client.
  const theme = useSyncExternalStore(subscribe, readThemePreference, () => "system" as const);
  const current = OPTIONS.find((option) => option.value === theme) ?? OPTIONS[2];

  // In System mode, follow OS-level light/dark changes live.
  useEffect(() => {
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [theme]);

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Theme: ${current.label}`}
        title="Theme"
        className={cn(
          "flex h-8 items-center gap-1 rounded-full px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none data-popup-open:bg-muted data-popup-open:text-foreground",
          className
        )}
      >
        <current.Icon className="h-4 w-4" />
        <ChevronDown className="h-3 w-3" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} align="end" className="isolate z-50">
          <Menu.Popup className="min-w-40 origin-(--transform-origin) rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg outline-none">
            <Menu.Group>
              <Menu.GroupLabel className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Theme</Menu.GroupLabel>
              <Menu.RadioGroup
                value={theme}
                onValueChange={(value: ThemePreference) => setThemePreference(value)}
              >
                {OPTIONS.map(({ value, label, Icon }) => (
                  <Menu.RadioItem
                    key={value}
                    value={value}
                    closeOnClick
                    className="relative flex cursor-default items-center gap-2 rounded-md py-1.5 pr-8 pl-2 text-sm outline-none select-none data-highlighted:bg-muted data-highlighted:text-foreground"
                  >
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    {label}
                    <Menu.RadioItemIndicator className="absolute right-2 flex items-center">
                      <Check className="h-4 w-4" />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
