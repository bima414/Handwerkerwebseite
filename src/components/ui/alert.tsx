import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const alertVariants = cva("relative w-full rounded-lg border px-4 py-3 text-sm [&>svg]:size-4 flex gap-3 items-start [&>svg]:mt-0.5 [&>svg]:shrink-0", {
  variants: {
    variant: {
      default: "bg-card",
      info: "bg-info-soft border-navy-800/15 text-navy-900",
      warning: "bg-warning-soft border-warning/20 text-warning",
      destructive: "bg-danger-soft border-destructive/20 text-destructive",
      success: "bg-success-soft border-success/20 text-success",
    },
  },
  defaultVariants: { variant: "default" },
});

function Alert({ className, variant, ...props }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}

export { Alert };

function AlertTitle({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="alert-title" className={cn("font-medium", className)} {...props} />;
}

function AlertDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-description" className={cn("text-sm opacity-90", className)} {...props} />;
}

export { AlertTitle, AlertDescription };
