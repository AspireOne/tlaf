import { createFileRoute } from "@tanstack/react-router";

import { ExtensionSection } from "@/shell/extension-section";

export const Route = createFileRoute("/_app/settings/extension")({ component: ExtensionSection });
