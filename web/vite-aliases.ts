import { fileURLToPath, URL } from "node:url";

export const viteAliases = {
  "@": fileURLToPath(new URL("./app", import.meta.url)),
  "@generated": fileURLToPath(new URL("./generated", import.meta.url)),
};
