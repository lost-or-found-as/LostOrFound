// app/(tabs)/alerts.tsx
// T1.9BZ: Varsler is shown inside the tab, so the tab bar stays.
import React from "react";
import NotificationsScreen from "../notifications";
import { InTab } from "../../src/ui/kit";

export default function AlertsTab() {
  return (
    <InTab>
      <NotificationsScreen />
    </InTab>
  );
}
