// app/(tabs)/cases.tsx
// T1.9BZ: Mine saker is shown inside the tab, so the tab bar stays.
import React from "react";
import MyReportsScreen from "../my-reports";
import { InTab } from "../../src/ui/kit";
import { useBackToProfile } from "../../src/lib/useBackToProfile";

export default function CasesTab() {
  // T1.9CF: back to Profile when opened from there.
  const onBack = useBackToProfile();
  return (
    <InTab onBack={onBack}>
      <MyReportsScreen />
    </InTab>
  );
}
