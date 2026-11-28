"use client";

import { Combobox } from "@base-ui/react/combobox";
import { AlertTriangle, CheckIcon, ChevronDownIcon, Loader2, SearchIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ModelChoice } from "@/lib/types";

export type PickerItem = ModelChoice & {
  /** Unique across groups: `${configId}::${model}`. */
  key: string;
  /** Saved config label when this is a saved model, else the model ID. */
  title: string;
  /** The model ID, shown under a saved config's label. */
  subtitle?: string;
};

export type PickerGroup = {
  /** Combobox group id. */
  value: string;
  label: string;
  error?: string;
  items: PickerItem[];
};

type ComposerModelPickerProps = {
  groups: PickerGroup[];
  value: PickerItem;
  onChange: (item: PickerItem) => void;
  /** True while the live model lists are loading. */
  isLoading?: boolean;
  /** Called when the list opens, e.g. to retry lists that failed. */
  onOpen?: () => void;
};

/**
 * Composer dropdown listing every model on every configured provider, grouped by provider.
 * A search box at the top filters the (possibly long) lists by model ID or name.
 */
export function ComposerModelPicker({ groups, value, onChange, isLoading, onOpen }: ComposerModelPickerProps) {
  return (
    <Combobox.Root
      items={groups}
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next as PickerItem);
      }}
      onOpenChange={(open) => {
        if (open) onOpen?.();
      }}
      itemToStringLabel={(item: PickerItem) => `${item.title} ${item.subtitle ?? ""}`}
      isItemEqualToValue={(a: PickerItem, b: PickerItem) => a.key === b.key}
    >
      <Combobox.Trigger
        aria-label="Model for new messages"
        title="Model for new messages"
        className="flex h-7 max-w-[18rem] items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted data-popup-open:text-foreground"
      >
        <span className="truncate">{value.title}</span>
        {isLoading ? <Loader2 className="size-3.5 shrink-0 animate-spin" /> : <ChevronDownIcon className="size-4 shrink-0" />}
      </Combobox.Trigger>

      <Combobox.Portal>
        <Combobox.Positioner side="top" align="end" sideOffset={6} className="isolate z-50">
          <Combobox.Popup className="flex max-h-[min(var(--available-height),26rem)] w-[22rem] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <div className="flex items-center gap-2 border-b border-border px-2.5">
              <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
              <Combobox.Input
                placeholder="Search models…"
                autoComplete="off"
                className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>

            <Combobox.Empty className="px-3 py-2 text-sm text-muted-foreground empty:hidden">
              {isLoading ? "Loading models…" : "No matching models."}
            </Combobox.Empty>

            <Combobox.List className="min-h-0 flex-1 overflow-y-auto p-1 empty:hidden">
              {(group: PickerGroup) => (
                <Combobox.Group key={group.value} items={group.items} className="pb-1">
                  <Combobox.GroupLabel className="sticky top-0 z-10 bg-popover px-2 pt-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {group.label}
                  </Combobox.GroupLabel>
                  {group.error && (
                    <div className="flex items-start gap-1.5 px-2 pb-1 text-xs text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span>Couldn&apos;t load the full list: {group.error}</span>
                    </div>
                  )}
                  <Combobox.Collection>
                    {(item: PickerItem) => (
                      <Combobox.Item
                        key={item.key}
                        value={item}
                        className={cn(
                          "relative flex w-full cursor-default flex-col rounded-md py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                        )}
                      >
                        <span className="truncate">{item.title}</span>
                        {item.subtitle && <span className="truncate text-xs text-muted-foreground">{item.subtitle}</span>}
                        <Combobox.ItemIndicator className="absolute top-1/2 right-2 -translate-y-1/2">
                          <CheckIcon className="size-4" />
                        </Combobox.ItemIndicator>
                      </Combobox.Item>
                    )}
                  </Combobox.Collection>
                </Combobox.Group>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
