"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Vuelve a consultar el estado: recarga la página, que verifica contra Mercado Pago.
 * No crea pagos ni suscripciones nuevas.
 */
export function RefreshStatusButton({
  label = "Volver a consultar el estado",
}: {
  label?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className="mt-4 h-11"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      <RefreshCw className={pending ? "size-4 animate-spin" : "size-4"} aria-hidden />
      {pending ? "Consultando…" : label}
    </Button>
  );
}
