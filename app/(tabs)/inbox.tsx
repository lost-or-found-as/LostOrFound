// app/(tabs)/inbox.tsx
// T1.9BZ: Meldinger has its own tab (in place of "+ Registrer"); registering starts on Forside.
import React from "react";
import MessagesScreen from "../messages";
import { InTab } from "../../src/ui/kit";

export default function InboxTab() {
  return (
    <InTab>
      <MessagesScreen />
    </InTab>
  );
}
