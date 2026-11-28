"use client";

import { useState } from "react";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { CheckIcon, ChevronDownIcon, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

type ModelPickerProps = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  models: string[];
  placeholder?: string;
  isLoading?: boolean;
  /** Called whenever the list opens, e.g. to load models on demand. */
  onOpen?: () => void;
};

/**
 * Text input with a dropdown of model IDs. Opening the list (click or the arrow)
 * shows every model; typing filters it. Any custom value can still be typed.
 */
export function ModelPicker({ id, value, onChange, models, placeholder, isLoading, onOpen }: ModelPickerProps) {
  // Show the full list when opened by click/arrow; filter only once the user types.
  const [filterByInput, setFilterByInput] = useState(false);

  return (
    <Autocomplete.Root
      items={models}
      value={value}
      onValueChange={(next, details) => {
        onChange(next);
        setFilterByInput(details.reason === "input-change");
      }}
      onOpenChange={(open, details) => {
        if (open) {
          if (details.reason !== "input-change") setFilterByInput(false);
          onOpen?.();
        }
      }}
      filter={filterByInput ? undefined : null}
      openOnInputClick
    >
      <div className="relative">
        <Autocomplete.Input
          id={id}
          placeholder={placeholder}
          autoComplete="off"
          className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent py-1 pr-9 pl-2.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
        />
        <Autocomplete.Trigger
          aria-label="Show models"
          className="absolute top-1/2 right-1 flex h-6 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          {isLoading ? <Loader2 className="size-4 animate-spin" /> : <ChevronDownIcon className="size-4" />}
        </Autocomplete.Trigger>
      </div>

      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={4} className="isolate z-50">
          <Autocomplete.Popup className="max-h-[min(var(--available-height),18rem)] w-(--anchor-width) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Autocomplete.Empty className="px-2 py-1.5 text-sm text-muted-foreground empty:hidden">
              {isLoading
                ? "Loading models…"
                : models.length === 0
                  ? "No model list yet. Click “Test & load models”, or type a model ID."
                  : "No matching models. Keep typing to use a custom ID."}
            </Autocomplete.Empty>
            <Autocomplete.List>
              {(item: string) => (
                <Autocomplete.Item
                  key={item}
                  value={item}
                  className={cn(
                    "relative flex w-full cursor-default items-center rounded-md py-1 pr-8 pl-2 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground",
                    item === value && "font-medium"
                  )}
                >
                  <span className="truncate">{item}</span>
                  {item === value && <CheckIcon className="absolute right-2 size-4" />}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
