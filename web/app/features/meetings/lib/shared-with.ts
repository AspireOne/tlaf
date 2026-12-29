import type { components } from "@generated/api/schema";

type Meeting = Pick<components["schemas"]["MeetingListItem"], "ownerId" | "ownerName" | "share">;

/**
 * The name of somebody else, if they shared this meeting with the signed-in person or the other way
 * round. Other readers of a colleague's meeting are not known here: only its owner learns them.
 */
export function sharedWith(
  { ownerId, ownerName, share }: Meeting,
  personId: number,
): string | undefined {
  if (share == null) return ownerId === personId ? ownerName : undefined;
  return share.readers.find(({ id }) => id === personId)?.name;
}
