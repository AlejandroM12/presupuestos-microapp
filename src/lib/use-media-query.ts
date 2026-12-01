"use client";

import { useSyncExternalStore } from "react";

/** Coincidencia de una media query, sin desfasajes de hidratación (el editor solo se dibuja en el cliente). */
export function useMediaQuery(query: string, serverValue = true): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}
