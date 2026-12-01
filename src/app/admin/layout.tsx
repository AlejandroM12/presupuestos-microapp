import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { AdminNav } from "@/components/admin/admin-nav";
import { Logo } from "@/components/marketing/logo";
import { requireAdminUser } from "@/server/auth/admin";

export const metadata: Metadata = {
  title: "Administración",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

/**
 * Todo /admin exige rol ADMIN verificado en la base; si no, 404. Cada página, acción y API
 * vuelve a verificarlo: el layout no es la única barrera (los segmentos se renderizan en paralelo).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdminUser();
  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="hidden items-center gap-1 rounded-full bg-ink px-2.5 py-0.5 text-xs font-medium text-white sm:inline-flex">
            <ShieldCheck className="size-3" aria-hidden /> Admin
          </span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span
            className="hidden max-w-56 truncate text-muted-foreground sm:block"
            data-testid="admin-email"
          >
            {admin.email}
          </span>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1 text-xs font-medium text-brand-strong hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden /> Dashboard
          </Link>
        </div>
      </header>
      <div className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-6 pb-16 pt-2 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-10">
        <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
          <AdminNav />
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
