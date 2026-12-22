import { useState } from "react";

import { $api } from "@/shared/api/client";

export const UNTITLED = "Schůzka bez názvu";

/** The meeting's name, which its owner edits in place. */
export function TitleField({ meetingId, title }: { meetingId: string; title: string | null }) {
  const [draft, setDraft] = useState<string | null>(null);
  const rename = $api.useMutation("put", "/api/meetings/{meetingId}/title");

  function save() {
    const next = draft?.trim() ?? "";
    if (next === "" || next === title) {
      setDraft(null);
      return;
    }
    rename.mutate(
      { params: { path: { meetingId } }, body: { title: next } },
      // The draft stays until the new name has been read back.
      { onSettled: () => setDraft(null) },
    );
  }

  return (
    <h1 className="-mx-2 min-w-0 flex-1 text-2xl font-semibold sm:text-3xl">
      <textarea
        aria-label="Název schůzky"
        rows={1}
        maxLength={200}
        value={draft ?? title ?? ""}
        placeholder={UNTITLED}
        onChange={(event) => setDraft(event.target.value.replaceAll("\n", " "))}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(null);
        }}
        className="field-sizing-content w-full resize-none rounded-lg px-2 py-0.5 leading-tight outline-none hover:bg-muted focus:bg-card focus:ring-3 focus:ring-ring/50"
      />
    </h1>
  );
}
