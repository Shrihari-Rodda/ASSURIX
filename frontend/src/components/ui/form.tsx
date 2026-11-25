/**
 * Form controls: Field wrapper, Input, Textarea, Select/Checkbox/Switch on
 * Radix primitives (restyled — never default shadcn), and a segmented
 * control for severity-style toggle groups.
 */
import { forwardRef } from "react";
import * as RSelect from "@radix-ui/react-select";
import * as RCheckbox from "@radix-ui/react-checkbox";
import * as RSwitch from "@radix-ui/react-switch";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/utils/cn";

export function Field({
  label,
  hint,
  error,
  required,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="micro-label">
        {label}
        {required && <span className="text-critical"> *</span>}
      </label>
      {children}
      {hint && !error ? <span className="text-2xs text-ink-muted">{hint}</span> : null}
      {error ? (
        <span className="flex items-center gap-1 text-2xs text-critical" role="alert">
          <X size={11} aria-hidden /> {error}
        </span>
      ) : null}
    </div>
  );
}

const inputBase =
  "h-9.5 w-full rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/75 dark:bg-white/[0.06] backdrop-blur-md px-3.5 text-xs text-ink placeholder:text-ink-muted/70 transition-all shadow-[0_1px_3px_rgba(0,0,0,0.03),inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] hover:border-slate-300 dark:hover:border-white/20 focus-visible:border-accent disabled:cursor-not-allowed disabled:opacity-50";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} aria-invalid={invalid || undefined} className={cn(inputBase, invalid && "border-critical/60", className)} {...rest} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cn(inputBase, "h-auto min-h-20 py-2 leading-relaxed", className)} {...rest} />;
  },
);

/* ---------------- select ---------------- */

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
  disabled?: boolean;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder = "Select…",
  ariaLabel,
  disabled,
  className,
}: {
  value: string | null;
  onValueChange: (v: string) => void;
  options: SelectOption[];
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <RSelect.Root value={value ?? undefined} onValueChange={onValueChange} disabled={disabled}>
      <RSelect.Trigger
        aria-label={ariaLabel}
        className={cn(
          inputBase,
          "group inline-flex items-center justify-between gap-2 text-left",
          "data-[placeholder]:text-ink-muted/70",
          className,
        )}
      >
        <RSelect.Value placeholder={placeholder} />
        <ChevronDown size={14} className="text-ink-muted transition-transform group-data-[state=open]:rotate-180" aria-hidden />
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content
          position="popper"
          sideOffset={4}
          className="z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/95 dark:bg-surface-2 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.12)]"
        >
          <RSelect.Viewport className="p-1">
            {options.map((o) => (
              <RSelect.Item
                key={o.value}
                value={o.value}
                disabled={o.disabled}
                className={cn(
                  "group flex cursor-pointer select-none items-center justify-between gap-4 rounded-lg px-3 py-2 text-xs text-ink outline-none transition-colors",
                  "data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-surface-3 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40",
                )}
              >
                <span className="flex flex-col">
                  <RSelect.ItemText>{o.label}</RSelect.ItemText>
                  {o.hint ? <span className="text-2xs text-ink-muted">{o.hint}</span> : null}
                </span>
                <RSelect.ItemIndicator>
                  <Check size={13} className="text-accent" aria-hidden />
                </RSelect.ItemIndicator>
              </RSelect.Item>
            ))}
          </RSelect.Viewport>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}

/* ---------------- checkbox ---------------- */

export function Checkbox({ checked, onCheckedChange, label, disabled }: { checked: boolean; onCheckedChange: (v: boolean) => void; label?: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2.5 text-xs text-ink", disabled && "cursor-not-allowed opacity-50")}>
      <RCheckbox.Root
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        disabled={disabled}
        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border border-hairline bg-surface-1 transition-colors hover:border-[#33435F] data-[state=checked]:border-accent data-[state=checked]:bg-accent"
      >
        <RCheckbox.Indicator>
          <Check size={12} className="text-canvas" strokeWidth={3} aria-hidden />
        </RCheckbox.Indicator>
      </RCheckbox.Root>
      {label ? <span className="leading-relaxed">{label}</span> : null}
    </label>
  );
}

/* ---------------- switch ---------------- */

export function Switch({ checked, onCheckedChange, label, disabled }: { checked: boolean; onCheckedChange: (v: boolean) => void; label?: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-2.5 text-xs text-ink", disabled && "cursor-not-allowed opacity-50")}>
      <RSwitch.Root
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="relative h-4.5 w-8 shrink-0 rounded-full border border-hairline bg-surface-2 transition-colors data-[state=checked]:border-accent/60 data-[state=checked]:bg-accent/25"
      >
        <RSwitch.Thumb className="block h-3 w-3 translate-x-0.5 rounded-full bg-ink-muted transition-transform data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-accent" />
      </RSwitch.Root>
      {label}
    </label>
  );
}

/* ---------------- segmented control ---------------- */

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  counts,
  ariaLabel,
}: {
  options: { value: T; label: string; tone?: string }[];
  value: T | null;
  onChange: (v: T | null) => void;
  counts?: Partial<Record<T, number>>;
  ariaLabel: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="inline-flex flex-wrap items-center gap-1.5">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? null : o.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 font-mono text-2xs uppercase tracking-[0.08em] transition-colors",
              active
                ? cn("border-current/40 bg-current/15", o.tone ?? "text-accent")
                : cn("border-hairline bg-surface-1 text-ink-muted hover:border-[#33435F] hover:text-ink", o.tone && !active && o.tone),
            )}
          >
            {o.label}
            {counts?.[o.value] !== undefined && <span className="tnum opacity-80">{counts[o.value]}</span>}
          </button>
        );
      })}
    </div>
  );
}
