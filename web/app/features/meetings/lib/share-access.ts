import { GlobeIcon, LockIcon, UsersIcon } from "lucide-react";

import type { components } from "@generated/api/schema";

type Access = components["schemas"]["Share"]["access"];

/** How the current sharing of a meeting is told to its owner. */
export const SHARE_ACCESS: Record<Access, { label: string; hint: string; Icon: typeof LockIcon }> =
  {
    none: { label: "Soukromé", hint: "Vidíte jen vy", Icon: LockIcon },
    members: { label: "Sdílené v Tl;Af", hint: "Kdo má odkaz a účet", Icon: UsersIcon },
    anyone: { label: "Sdílené odkazem", hint: "Kdokoli, kdo má odkaz", Icon: GlobeIcon },
  };
