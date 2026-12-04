import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Filled, rounded buttons. The primary one carries the plum accent and lifts
 * very slightly on hover, which is the whole of its personality: enough to
 * feel responsive, not enough to be a distraction.
 */
const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg",
    "text-sm font-medium transition-all active:scale-[0.97]",
    "disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  ].join(" "),
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-sm hover:-translate-y-px hover:bg-primary/92 hover:shadow-md active:translate-y-0",
        destructive:
          "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline:
          "border border-input bg-card shadow-xs hover:border-primary/40 hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/70",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        /** Tertiary actions that sit inline with text. */
        quiet: "text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
        link: "text-primary underline-offset-4 hover:underline",
        /**
         * The public site's main actions: heavy rounded type and a solid
         * edge underneath that the button presses down into, like a key.
         */
        chunky:
          "rounded-2xl bg-primary font-display font-extrabold tracking-[0.01em] text-primary-foreground shadow-[0_3px_0_0_color-mix(in_oklab,var(--primary)_62%,black)] hover:brightness-110 active:translate-y-[2px] active:scale-100 active:shadow-[0_1px_0_0_color-mix(in_oklab,var(--primary)_62%,black)]",
        chunkyOutline:
          "rounded-2xl border-2 border-border bg-card font-display font-extrabold tracking-[0.01em] text-foreground shadow-[0_3px_0_0_var(--border)] hover:bg-secondary active:translate-y-[2px] active:scale-100 active:shadow-[0_1px_0_0_var(--border)]",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-11 rounded-lg px-6 text-base",
        icon: "size-9",
        /** For chunky buttons: the big one a page is built around. */
        xl: "h-[52px] rounded-2xl px-8 text-[17px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
