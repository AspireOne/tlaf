import { GlobeIcon, LockIcon, UsersIcon } from "lucide-react";

import type { components } from "@generated/api/schema";

type Share = components["schemas"]["Share"];

/** How the current sharing of a meeting is told to its owner. */
export function describeShare({ access, readers }: Share) {
  switch (access) {
    case "anyone":
      return {
        isShared: true,
        label: "Sdílené odkazem",
        hint: "Kdokoli, kdo má odkaz",
        Icon: GlobeIcon,
      };
    case "members":
      return {
        isShared: true,
        label: "Sdílené v Tl;Af",
        hint: "Kdo má odkaz a účet",
        Icon: UsersIcon,
      };
    case "none": {
      const [first, ...others] = readers;
      if (first == null) {
        return { isShared: false, label: "Soukromé", hint: "Vidíte jen vy", Icon: LockIcon };
      }
      const hint = others.length === 0 ? first.name : `${first.name} a další ${others.length}`;
      return { isShared: true, label: "Sdílené s lidmi", hint, Icon: UsersIcon };
    }
  }
}
