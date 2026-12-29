import { forwardRef } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const VARIANT: Record<Variant, string> = {
  primary: "bg-ink text-canvas hover:opacity-90",
  secondary: "bg-surface-2 text-ink border border-line hover:bg-surface-3 hover:border-line-strong",
  ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink",
  danger: "text-ink-2 hover:bg-nogo/15 hover:text-nogo",
};

const SIZE: Record<Size, string> = {
  sm: "h-8 px-2.5 text-[0.8125rem] gap-1.5",
  md: "h-9 px-3.5 text-sm gap-2",
};

/**
 * With very large text a long one wraps, or it would make the page wider than a phone. The rem of `max-[17rem]` hears only
 * of the browser's own setting, not of Android's nor ours (lib/text-size): under a finger it wraps wherever its line is full.
 */
const BASE =
  "inline-flex max-w-full shrink-0 items-center justify-center rounded-[var(--radius-control)] font-medium whitespace-nowrap transition-colors pointer-coarse:h-auto pointer-coarse:min-h-11 pointer-coarse:whitespace-normal max-[17rem]:h-auto max-[17rem]:py-1 max-[17rem]:whitespace-normal pointer-fine:max-[17rem]:min-h-8";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

/** Rectangular button. Grows to a 44 px touch target on coarse pointers. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        BASE,
        "disabled:pointer-events-none disabled:opacity-40",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    />
  );
});

/** Square icon-only button; `label` is required for screen readers. */
export const IconButton = forwardRef<HTMLButtonElement, Omit<ButtonProps, "children"> & { label: string; children: React.ReactNode }>(
  function IconButton({ label, variant = "ghost", size = "md", className, children, ...rest }, ref) {
    return (
      <Button
        ref={ref}
        variant={variant}
        size={size}
        aria-label={label}
        title={label}
        className={cn(size === "sm" ? "w-8 px-0" : "w-9 px-0", "pointer-coarse:min-w-11", className)}
        {...rest}
      >
        {children}
      </Button>
    );
  },
);

/** A link or button that is only words, on a line of its own: 44 px tall under a finger. */
export const TEXT_LINK = "inline-flex min-h-8 items-center gap-1 text-left text-sm font-semibold text-accent hover:underline pointer-coarse:min-h-11";

/** Shared look for anchors that should read as buttons. */
export function buttonClass(variant: Variant = "secondary", size: Size = "md", className?: string) {
  return cn(
    BASE,
    VARIANT[variant],
    SIZE[size],
    className,
  );
}
