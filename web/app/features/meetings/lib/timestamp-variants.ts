import { cva } from "class-variance-authority";

/** Looks the same wherever something leads to a moment of a recording, be it a button or a link. */
export const timestampVariants = cva(
  "rounded-md text-sm font-medium text-link tabular-nums transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
  {
    variants: {
      variant: {
        /** After a sentence, where only the underline tells it from the text. */
        inline: "underline decoration-current/40 underline-offset-4 hover:decoration-current",
        /** Where there is one on every line. */
        plain: "hover:underline",
      },
    },
    defaultVariants: { variant: "inline" },
  },
);
