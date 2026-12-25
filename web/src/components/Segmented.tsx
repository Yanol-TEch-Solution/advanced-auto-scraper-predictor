"use client";

import { Button } from "@/components/ui/button";

/** A small row of mutually exclusive options. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex w-fit rounded-lg border p-0.5">
      {(Object.keys(options) as T[]).map((option) => (
        <Button
          key={option}
          type="button"
          size="xs"
          variant={value === option ? "secondary" : "ghost"}
          aria-pressed={value === option}
          onClick={() => onChange(option)}
        >
          {options[option]}
        </Button>
      ))}
    </div>
  );
}
