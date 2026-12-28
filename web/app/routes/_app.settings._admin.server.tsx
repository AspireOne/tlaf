import { createFileRoute } from "@tanstack/react-router";

import { ServerSettings } from "@/features/administration/ui/server-settings";

export const Route = createFileRoute("/_app/settings/_admin/server")({ component: ServerSettings });
