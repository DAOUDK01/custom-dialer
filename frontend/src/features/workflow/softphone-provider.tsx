"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { useSoftphone } from "@/features/calling/use-softphone";

type Softphone = ReturnType<typeof useSoftphone> & { active: boolean; activate: () => void };

const SoftphoneContext = createContext<Softphone | null>(null);

/**
 * Keeps one SignalWire connection while the SDR moves from lead to lead, so
 * "Save & next" does not reconnect the phone line each time. It connects only
 * once a lead screen asks for it; leaving the lead pages disconnects (and
 * ends any call in progress).
 */
export function SoftphoneProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState(false);
  const phone = useSoftphone({ enabled: active });
  const { audioRef } = phone;
  const activate = useCallback(() => setActive(true), []);
  return (
    <SoftphoneContext.Provider value={{ ...phone, active, activate }}>
      {children}
      {/* Remote audio of the current call. */}
      <audio ref={audioRef} autoPlay hidden />
    </SoftphoneContext.Provider>
  );
}

export function useSharedSoftphone(): Softphone {
  const ctx = useContext(SoftphoneContext);
  if (!ctx) throw new Error("useSharedSoftphone must be used inside SoftphoneProvider");
  return ctx;
}
