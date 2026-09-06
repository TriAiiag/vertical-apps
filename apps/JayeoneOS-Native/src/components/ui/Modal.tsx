/**
 * 🔐 SECURITY FIX (P0-ID: A11Y-1): Accessible Modal Primitive
 *
 * Drop into: apps/JayeoneOS-Native/src/components/ui/Modal.tsx
 *
 * Problem
 * -------
 * Existing screens (AuthScreen, ResultPanel, ProfileScreen, etc.) use raw
 * `<div className="fixed inset-0 ...">` overlays for confirmations, error
 * banners and detail panes. These divs:
 *   - have no role="dialog" / aria-modal → screen readers don't trap focus
 *     and read underlying screen content through the overlay
 *   - don't restore focus to the trigger on close → keyboard users are
 *     dropped at the top of the document
 *   - don't respond to Escape → users must tap a tiny close X with a thumb
 *   - don't scroll-lock the background → iOS Safari double-scrolls
 *
 * Fix
 * ---
 * Wrap @radix-ui/react-dialog, which gives us for free:
 *   - role="dialog" + aria-modal="true" on the content
 *   - focus trap (Tab/Shift-Tab cycles inside the modal)
 *   - focus restore on unmount
 *   - Esc to close (cancellable via onOpenChange)
 *   - scroll lock on <body>
 *   - portal to document.body (escapes parent transforms / overflow:hidden)
 *
 * Install:
 *   cd vertical-apps/apps/JayeoneOS-Native
 *   npm install @radix-ui/react-dialog@^1.1.0
 *
 * Style: matches the existing JayeoneOS-Native design tokens defined in
 * `src/index.css` (`.card`, `.btn`, `--color-ink`, `--color-cream-200`, …).
 *
 * Usage
 * -----
 * ```tsx
 * <Modal open={showConfirm} onOpenChange={setShowConfirm}
 *        title="డిలీట్ చేయాలా?" description="ఈ చిత్రం శాశ్వతంగా తొలగించబడుతుంది.">
 *   <ModalFooter>
 *     <Button variant="ghost" onClick={() => setShowConfirm(false)}>రద్దు</Button>
 *     <Button variant="danger" onClick={handleDelete}>డిలీట్</Button>
 *   </ModalFooter>
 * </Modal>
 * ```
 */
"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

/* ───────────────────────────── primitives ───────────────────────────── */

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** Disable Esc & overlay-click close (use for irreversible confirm flows). */
  dismissible?: boolean;
  className?: string;
}

/**
 * Top-level Modal. Renders nothing when `open` is false (Radix handles the
 * portal mount/unmount, so no stray DOM lingers).
 */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  dismissible = true,
  className,
}: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] data-[state=open]:animate-[modal-fade-in_120ms_ease-out] data-[state=closed]:animate-[modal-fade-out_80ms_ease-in]"
          // Clicking the overlay closes only when dismissible.
          onClick={dismissible ? undefined : (e) => e.preventDefault()}
        />
        <Dialog.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2",
            "card card-hero rounded-[20px] p-5 outline-none",
            "data-[state=open]:animate-[modal-pop-in_140ms_cubic-bezier(0.16,1,0.3,1)]",
            "data-[state=closed]:animate-[modal-pop-out_80ms_ease-in]",
            className
          )}
          onEscapeKeyDown={dismissible ? undefined : (e) => e.preventDefault()}
          onPointerDownOutside={
            dismissible ? undefined : (e) => e.preventDefault()
          }
          // Radix sets role="dialog" aria-modal="true" automatically — no
          // need to re-assert, but we add aria-describedby only when a
          // description is supplied so screen readers don't read "undefined".
          aria-describedby={description ? "modal-desc" : undefined}
        >
          {/* Close affordance — always present, even when dismissible=false,
              so a screen-reader user has an explicit way out (the close
              itself is gated by onOpenChange). */}
          <Dialog.Close
            className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-ink-muted hover:bg-cream-200 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald"
            aria-label="మూసివేయి (Close)"
          >
            <X className="h-4 w-4" />
          </Dialog.Close>

          {title && (
            <Dialog.Title className="mb-1 pr-8 text-[17px] font-bold leading-tight text-ink">
              {title}
            </Dialog.Title>
          )}

          {description && (
            <Dialog.Description
              id="modal-desc"
              className="mb-3 text-[12px] leading-relaxed text-ink-muted"
            >
              {description}
            </Dialog.Description>
          )}

          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * Footer slot with consistent button-row layout.
 */
export function ModalFooter({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mt-4 flex justify-end gap-2", className)}>
      {children}
    </div>
  );
}

/**
 * AlertDialog variant — for destructive confirmations. Forces an explicit
 * choice (Esc & overlay-click disabled by default), so a motor-impaired
 * user can't accidentally dismiss-and-delete.
 */
export function ConfirmModal(
  props: Omit<ModalProps, "dismissible"> & { confirmLabel?: string }
) {
  const { children, confirmLabel = "నిర్ధారించండి", ...rest } = props;
  return (
    <Modal {...rest} dismissible={false}>
      {children}
    </Modal>
  );
}

/* ───────────────────────────── keyframes ──────────────────────────────
   Injected once via a module-level <style> tag so the modal works even
   before global CSS loads. Radix data-[state=open|closed] attributes drive
   the animation; keyframes are defined here to avoid a hard dep on Tailwind
   plugin config in the host project.
   ──────────────────────────────────────────────────────────────────── */
if (typeof document !== "undefined" && !document.getElementById("modal-kf")) {
  const style = document.createElement("style");
  style.id = "modal-kf";
  style.textContent = `
    @keyframes modal-fade-in  { from { opacity: 0 } to { opacity: 1 } }
    @keyframes modal-fade-out { from { opacity: 1 } to { opacity: 0 } }
    @keyframes modal-pop-in   { from { opacity: 0; transform: translate(-50%, -48%) scale(0.96) }
                                 to   { opacity: 1; transform: translate(-50%, -50%) scale(1) } }
    @keyframes modal-pop-out  { from { opacity: 1; transform: translate(-50%, -50%) scale(1) }
                                 to   { opacity: 0; transform: translate(-50%, -48%) scale(0.96) } }
  `;
  document.head.appendChild(style);
}
