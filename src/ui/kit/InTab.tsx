// src/ui/kit/InTab.tsx
// T1.9BZ: Mine saker, Meldinger and Varsler are shown inside the tab bar. A screen wrapped in
// <InTab> knows it is a tab: ScreenHeader and the account-required view leave out the back
// button there, because the tab bar is the way around. The same screens opened on their own
// (old links) keep their back button.
import React, { createContext, useContext } from "react";

const InTabContext = createContext(false);

export function InTab({ children }: { children: React.ReactNode }) {
  return <InTabContext.Provider value={true}>{children}</InTabContext.Provider>;
}

export function useInTab(): boolean {
  return useContext(InTabContext);
}
