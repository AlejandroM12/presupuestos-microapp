"use client";

import { SectionError } from "@/components/admin/ui";

export default function AdminError({ reset }: { error: Error; reset: () => void }) {
  return <SectionError onRetry={reset} />;
}
