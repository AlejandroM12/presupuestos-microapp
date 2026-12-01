"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/fields";

/**
 * Revocar exige un segundo paso explícito: primero se pide el motivo y luego se confirma.
 * La acción de servidor vuelve a validar rol, motivo y estado de la cortesía.
 */
export function RevokeBenefitForm({
  action,
  benefitId,
  label,
}: {
  action: (form: FormData) => void | Promise<void>;
  benefitId: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="lg"
        onClick={() => setOpen(true)}
        aria-label={`Revocar ${label}`}
      >
        Revocar
      </Button>
    );
  }
  return (
    <form action={action} className="flex min-w-64 flex-col gap-2" data-testid="revoke-confirm">
      <input type="hidden" name="benefitId" value={benefitId} />
      <p className="text-xs font-medium text-red-800">
        Se cortará el acceso de {label} de inmediato. Esta acción queda auditada.
      </p>
      <Input
        name="reason"
        required
        minLength={5}
        maxLength={300}
        placeholder="Motivo de la revocación"
        aria-label="Motivo de la revocación"
      />
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" size="lg">
          Confirmar revocación
        </Button>
        <Button type="button" variant="ghost" size="lg" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
