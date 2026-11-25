/**
 * Overlays on Radix primitives, restyled: Dialog, ConfirmDialog, right-side
 * Drawer (shared-layout morph target), Tooltip, Popover, DropdownMenu.
 * Focus trapping comes from Radix; springs come from utils/motion.
 */
import { useState } from "react";
import * as RDialog from "@radix-ui/react-dialog";
import * as RTooltip from "@radix-ui/react-tooltip";
import * as RPopover from "@radix-ui/react-popover";
import * as RMenu from "@radix-ui/react-dropdown-menu";
import { X } from "lucide-react";
import { cn } from "@/utils/cn";
import { Button } from "./button";

/* ---------------- dialog ---------------- */

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = "max-w-lg",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-[#02060E]/70 backdrop-blur-[2px]" />
        <RDialog.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-[6px] border border-hairline bg-surface-3 shadow-[0_24px_64px_rgba(0,0,0,0.6)] outline-none",
            width,
          )}
        >
          <div className="flex items-start justify-between gap-6 border-b border-hairline px-6 py-4">
            <div>
              <RDialog.Title className="font-display text-lg font-medium text-ink tracking-[-0.02em]">{title}</RDialog.Title>
              {description ? <RDialog.Description className="mt-1 text-2xs text-ink-muted">{description}</RDialog.Description> : null}
            </div>
            <RDialog.Close asChild>
              <button aria-label="Close" className="rounded-[3px] p-1.5 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink">
                <X size={14} aria-hidden />
              </button>
            </RDialog.Close>
          </div>
          {children ? <div className="max-h-[70vh] overflow-y-auto px-6 py-4">{children}</div> : null}
          {footer ? <div className="flex items-center justify-end gap-2 border-t border-hairline px-6 py-3">{footer}</div> : null}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  busy,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  busy?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      width="max-w-md"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-xs leading-relaxed text-ink-muted">{body}</p>
    </Dialog>
  );
}

/* ---------------- drawer (right side) ---------------- */

export function Drawer({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
  footer,
  width = "max-w-xl",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-[#02060E]/70 backdrop-blur-[2px]" />
        <RDialog.Content
          className={cn(
            "fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-hairline bg-sidebar shadow-[-24px_0_64px_rgba(0,0,0,0.55)] outline-none",
            width,
          )}
        >
          <div className="flex items-start justify-between gap-6 border-b border-hairline px-6 py-4">
            <div className="min-w-0">
              <RDialog.Title className="font-display text-xl font-medium text-ink tracking-[-0.02em]">{title}</RDialog.Title>
              {subtitle ? <RDialog.Description className="mt-1 text-2xs text-ink-muted">{subtitle}</RDialog.Description> : null}
            </div>
            <RDialog.Close asChild>
              <button aria-label="Close drawer" className="rounded-[3px] p-1.5 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink">
                <X size={14} aria-hidden />
              </button>
            </RDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto">{children}</div>
          {footer ? <div className="flex items-center justify-between gap-2 border-t border-hairline px-6 py-3">{footer}</div> : null}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/* ---------------- tooltip ---------------- */

export function TooltipRoot({ children }: { children: React.ReactNode }) {
  return (
    <RTooltip.Provider delayDuration={250} skipDelayDuration={100}>
      {children}
    </RTooltip.Provider>
  );
}

export function Tooltip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content
          side={side}
          sideOffset={6}
          className="z-50 max-w-72 rounded-[4px] border border-hairline bg-surface-3 px-3 py-2 text-2xs leading-relaxed text-ink shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
        >
          {content}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

/* ---------------- popover ---------------- */

export function Popover({ trigger, children, align = "end", className }: { trigger: React.ReactNode; children: React.ReactNode; align?: "start" | "center" | "end"; className?: string }) {
  return (
    <RPopover.Root>
      <RPopover.Trigger asChild>{trigger}</RPopover.Trigger>
      <RPopover.Portal>
        <RPopover.Content align={align} sideOffset={6} className={cn("z-50 w-80 rounded-[5px] border border-hairline bg-surface-2 shadow-[0_12px_40px_rgba(0,0,0,0.55)] outline-none", className)}>
          {children}
        </RPopover.Content>
      </RPopover.Portal>
    </RPopover.Root>
  );
}

/* ---------------- dropdown menu ---------------- */

export const Menu = RMenu.Root;
export const MenuTrigger = RMenu.Trigger;

export function MenuContent({ children, align = "end", width }: { children: React.ReactNode; align?: "start" | "center" | "end"; width?: string }) {
  return (
    <RMenu.Portal>
      <RMenu.Content
        align={align}
        sideOffset={6}
        className={cn("z-50 min-w-48 overflow-hidden rounded-[5px] border border-hairline bg-surface-2 p-1 shadow-[0_12px_40px_rgba(0,0,0,0.55)] outline-none", width)}
      >
        {children}
      </RMenu.Content>
    </RMenu.Portal>
  );
}

export function MenuItem({ children, onSelect, danger, disabled }: { children: React.ReactNode; onSelect?: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <RMenu.Item
      onSelect={onSelect}
      disabled={disabled}
      className={cn(
        "flex cursor-pointer select-none items-center gap-2.5 rounded-[3px] px-3 py-2 text-xs outline-none transition-colors",
        "data-[highlighted]:bg-surface-3",
        danger ? "text-critical" : "text-ink",
        disabled && "cursor-not-allowed opacity-40",
      )}
    >
      {children}
    </RMenu.Item>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-3 pb-1 pt-2 micro-label">{children}</div>;
}

export function MenuSeparator() {
  return <RMenu.Separator className="my-1 h-px bg-hairline" />;
}

export function useConfirm() {
  const [state, setState] = useState<{ open: boolean; action: (() => void) | null; title: string; body: string; confirmLabel: string; danger: boolean }>({
    open: false,
    action: null,
    title: "",
    body: "",
    confirmLabel: "Confirm",
    danger: false,
  });
  const confirm = (opts: { title: string; body: string; confirmLabel: string; danger?: boolean; action: () => void }) =>
    setState({ open: true, danger: false, ...opts });
  const element = (
    <ConfirmDialog
      open={state.open}
      onOpenChange={(o) => setState((s) => ({ ...s, open: o }))}
      title={state.title}
      body={state.body}
      confirmLabel={state.confirmLabel}
      danger={state.danger}
      busy={false}
      onConfirm={() => {
        state.action?.();
        setState((s) => ({ ...s, open: false }));
      }}
    />
  );
  return { confirm, element };
}
