/** The title for those who cannot change it. */
export function TitleHeading({ title }: { title: string }) {
  return (
    <h1 className="text-3xl leading-tight font-bold text-balance sm:text-4xl workspace:text-2xl">
      {title}
    </h1>
  );
}
