import { useState } from "react";

import { UNTITLED } from "@/features/meetings/lib/meeting-name";
import { $api } from "@/shared/api/client";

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
      // The draft stays until the new name has been read back, or for another try if saving fails.
      { onSuccess: () => setDraft(null) },
    );
  }

  return (
    <h1 className="-mx-2 text-3xl font-bold sm:text-4xl workspace:text-2xl">
      <textarea
        aria-label="Název schůzky"
        rows={1}
        maxLength={200}
        value={draft ?? title ?? ""}
        placeholder={UNTITLED}
        // Saving ends by dropping the draft.
        readOnly={rename.isPending}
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
