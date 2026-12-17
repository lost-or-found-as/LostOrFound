// src/ui/SolvedCelebration.tsx
// T1.9FE: a solved case is a happy moment for both sides. Confetti once per case on this phone:
// for the owner in the case details, for the helper in the conversation. Paw prints for an
// animal (T1.9DJ, same key as before so nobody gets it twice). Only for fun; storage errors are
// ignored, and Confetti itself is skipped when the phone asks for reduced motion.
import React, { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Confetti } from "./Confetti";
import { pawConfettiKey, solvedConfettiKey } from "../lib/easterEggs";

export function SolvedCelebration({ caseId, animal = false }: { caseId: string | null; animal?: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!caseId) return;
    let live = true;
    const key = animal ? pawConfettiKey(caseId) : solvedConfettiKey(caseId);
    void AsyncStorage.getItem(key)
      .then(async (seen) => {
        if (seen || !live) return;
        await AsyncStorage.setItem(key, "1");
        if (live) setShow(true);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [caseId, animal]);
  return show ? <Confetti variant={animal ? "paws" : "pieces"} onDone={() => setShow(false)} /> : null;
}
