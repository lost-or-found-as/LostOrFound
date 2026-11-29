// app/(tabs)/cases.tsx
// T1.9BZ: Mine saker is shown inside the tab, so the tab bar stays.
import React from "react";
import MyReportsScreen from "../my-reports";
import { InTab } from "../../src/ui/kit";

export default function CasesTab() {
  return (
    <InTab>
      <MyReportsScreen />
    </InTab>
  );
}
