import { createFileRoute } from "@tanstack/react-router";

import { ConnectedApps } from "@/features/connected-apps/ui/connected-apps";

export const Route = createFileRoute("/_app/settings/apps")({ component: ConnectedApps });
