// app/(tabs)/inbox.tsx
// T1.9BZ: Meldinger has its own tab (in place of "+ Registrer"); registering starts on Forside.
import React from "react";
import MessagesScreen from "../messages";
import { InTab } from "../../src/ui/kit";
import { useBackToProfile } from "../../src/lib/useBackToProfile";

export default function InboxTab() {
  // T1.9CF: back to Profile when opened from there.
  const onBack = useBackToProfile();
  return (
    <InTab onBack={onBack}>
      <MessagesScreen />
    </InTab>
  );
}
