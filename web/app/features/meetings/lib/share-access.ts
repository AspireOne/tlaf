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
        label: "Sdílené odkazem (jen Tl;Af)",
        hint: "Kdo má odkaz a účet",
        Icon: UsersIcon,
      };
    case "none": {
      const [first, ...others] = readers;
      if (first == null) {
        return { isShared: false, label: "Soukromé", hint: "Vidíte jen vy", Icon: LockIcon };
      }
      const hint = others.length === 0 ? first.name : `${first.name} a další ${others.length}`;
      return {
        isShared: true,
        label: `Sdílené ${withPeople(readers.length)} v Tl;Af`,
        hint,
        Icon: UsersIcon,
      };
    }
  }
}

/** Numbers that Czech says with "se": "se 3 lidmi", but "s 5 lidmi". */
const WITH_SE = /^(?:[23467]|1[467]|[467]\d|1\d\d)$/u;

const withPeople = (count: number) =>
  count === 1 ? "s 1 člověkem" : `${WITH_SE.test(String(count)) ? "se" : "s"} ${count} lidmi`;
