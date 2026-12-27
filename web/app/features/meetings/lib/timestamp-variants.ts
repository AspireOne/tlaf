import { cva } from "class-variance-authority";

/** Looks the same wherever something leads to a moment of a recording, be it a button or a link. */
export const timestampVariants = cva(
  "rounded-md text-link tabular-nums transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
  {
    variants: {
      variant: {
        chip: "inline-block bg-link-soft px-1.5 py-0.5 text-xs leading-4 font-semibold hover:bg-primary hover:text-primary-foreground",
        /** Where there is one on every line. */
        plain: "text-sm font-medium hover:underline",
      },
    },
    defaultVariants: { variant: "chip" },
  },
);
