/** The mark from the logo, in the color of the text around it. Only decorates. */
export function Semicolon({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="46 26 36 89" className={className}>
      <circle cx="64" cy="42" r="16" className="fill-live" />
      <path d="M48 76h32v10c0 14-8 24-22 29l-6-9c8-3 12-8 12-14H48z" fill="currentColor" />
    </svg>
  );
}
