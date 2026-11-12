import { ensureActionQueryData } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { SettingsPaneHeader } from "../../../components/ui/settings-layout.js";
import { DeliveryCard, KindsCard } from "../../../features/notifications/settings.js";

export const Route = createFileRoute("/_org/_shell/settings/notifications")({
  staticData: {
    description:
      "Your notifications, the same in every organization and site: where they go (Tallyo on the web always; your phones once Tallyo is on their home screen) " +
      "and which kinds you get (new orders, goals, returning customers, new sources, a source's first order, traffic surges, records, members joining).",
  },
  loader: ({ context }) => ensureActionQueryData(context, "getNotificationSettings", {}),
  component: Notifications,
});

function Notifications() {
  return (
    <>
      <SettingsPaneHeader title="通知" description="網站一有好消息就告訴你。套用到你所有組織的所有網站。" />
      <DeliveryCard />
      <KindsCard />
    </>
  );
}
