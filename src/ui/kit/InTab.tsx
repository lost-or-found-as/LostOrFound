// src/ui/kit/InTab.tsx
// T1.9BZ: Mine saker, Meldinger and Varsler are shown inside the tab bar. A screen wrapped in
// <InTab> knows it is a tab: ScreenHeader and the account-required view leave out the back
// button there, because the tab bar is the way around. The same screens opened on their own
// (old links) keep their back button.
// T1.9CF: a tab opened from Profile gets a back button that returns to Profile (onBack).
import React, { createContext, useContext } from "react";

const InTabContext = createContext(false);
const TabBackContext = createContext<(() => void) | undefined>(undefined);

export function InTab({ children, onBack }: { children: React.ReactNode; onBack?: () => void }) {
  return (
    <InTabContext.Provider value={true}>
      <TabBackContext.Provider value={onBack}>{children}</TabBackContext.Provider>
    </InTabContext.Provider>
  );
}

/** The way back when this tab was opened from another screen (Profile), otherwise undefined. */
export function useTabBack(): (() => void) | undefined {
  return useContext(TabBackContext);
}

export function useInTab(): boolean {
  return useContext(InTabContext);
}
