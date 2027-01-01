import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

import type { ComponentProps, ReactNode } from "react";

const noticeVariants = cva(
  "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl p-4 sm:px-6 sm:py-5",
  {
    variants: {
      variant: {
        /** Asks people to do something, before anything else on the page. */
        brand: "bg-link-soft/50 ring-1 ring-link/15 ring-inset",
        neutral: "bg-secondary text-secondary-foreground",
        destructive: "bg-destructive/10",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

const iconVariants = cva("grid size-10 shrink-0 place-items-center rounded-lg [&_svg]:size-5", {
  variants: {
    variant: {
      brand: "bg-link/10 text-link",
      neutral: "bg-card text-muted-foreground",
      destructive: "bg-destructive/15 text-destructive",
    },
  },
  defaultVariants: { variant: "neutral" },
});

/** Something people should know, standing out from the content around it. */
export function Notice({
  variant,
  icon,
  title,
  action,
  children,
  className,
  ...props
}: Omit<ComponentProps<"div">, "title"> &
  VariantProps<typeof noticeVariants> & {
    icon: ReactNode;
    title: string;
    action?: ReactNode;
  }) {
  return (
    <div data-slot="notice" className={cn(noticeVariants({ variant }), className)} {...props}>
      <span aria-hidden className={iconVariants({ variant })}>
        {icon}
      </span>
      <div className="min-w-0 flex-1 basis-60 text-pretty">
        <p className="font-heading text-lg leading-snug font-semibold">{title}</p>
        <p className="mt-0.5 text-sm">{children}</p>
      </div>
      {action}
    </div>
  );
}
