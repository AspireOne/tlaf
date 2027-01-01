import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

import type { ComponentProps, ReactNode } from "react";

const pageVariants = cva(
  "mx-auto flex w-full flex-col gap-6 px-4 py-6 sm:px-6 lg:gap-8 lg:px-10 lg:py-10",
  {
    variants: {
      size: {
        default: "max-w-page",
        /** For two columns of text next to each other. */
        wide: "max-w-page-wide",
        /** For one long text. */
        narrow: "max-w-3xl",
      },
    },
    defaultVariants: { size: "default" },
  },
);

/** The space every page keeps around itself, so that nothing jumps between pages. */
export function Page({
  className,
  size,
  ...props
}: ComponentProps<"div"> & VariantProps<typeof pageVariants>) {
  return <div className={cn(pageVariants({ size }), className)} {...props} />;
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  /** What people can do with the whole page. */
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div>
        <h1 className="text-3xl font-bold text-balance sm:text-4xl">{title}</h1>
        {description != null && <p className="mt-2 text-muted-foreground">{description}</p>}
      </div>
      {children}
    </header>
  );
}
