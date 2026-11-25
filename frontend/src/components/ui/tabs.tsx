/**
 * Restyled tabs on Radix (spec item 05). Active underline slides — kept as a
 * simple border state change to stay transform-only and interruption-safe.
 */
import * as RTabs from "@radix-ui/react-tabs";
import { cn } from "@/utils/cn";

export const Tabs = RTabs.Root;

export function TabsList({ children, ariaLabel }: { children: React.ReactNode; ariaLabel: string }) {
  return (
    <RTabs.List aria-label={ariaLabel} className="flex items-center gap-1 hairline-b">
      {children}
    </RTabs.List>
  );
}

export function TabsTrigger({ value, children, count }: { value: string; children: React.ReactNode; count?: number }) {
  return (
    <RTabs.Trigger
      value={value}
      className={cn(
        "group relative inline-flex items-center gap-2 px-3.5 py-2.5 font-display text-xs font-medium tracking-[-0.01em] outline-none",
        "text-ink-muted transition-colors hover:text-ink",
        "data-[state=active]:text-ink",
        "after:absolute after:inset-x-0 after:bottom-[-1px] after:h-[2px] after:bg-accent after:opacity-0 after:transition-opacity data-[state=active]:after:opacity-100",
      )}
    >
      {children}
      {count !== undefined && <span className="rounded-[3px] border border-hairline bg-surface-1 px-1.5 py-0.5 font-mono text-[10px] tnum text-ink-muted">{count}</span>}
    </RTabs.Trigger>
  );
}

export function TabsContent({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) {
  return (
    <RTabs.Content value={value} className={cn("outline-none", className)}>
      {children}
    </RTabs.Content>
  );
}
