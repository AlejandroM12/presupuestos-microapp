"use client";

import {
  CreditCard,
  Gift,
  LayoutDashboard,
  LayoutTemplate,
  Repeat,
  ScrollText,
  Server,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const groups: {
  title: string;
  items: { href: string; label: string; icon: LucideIcon; exact?: boolean }[];
}[] = [
  {
    title: "Negocio",
    items: [
      { href: "/admin", label: "Resumen", icon: LayoutDashboard, exact: true },
      { href: "/admin/usuarios", label: "Usuarios", icon: Users },
      { href: "/admin/suscripciones", label: "Suscripciones", icon: Repeat },
      { href: "/admin/pagos", label: "Pagos", icon: CreditCard },
      { href: "/admin/cortesias", label: "Cortesías", icon: Gift },
    ],
  },
  {
    title: "Producto",
    items: [{ href: "/admin/plantillas", label: "Plantillas", icon: LayoutTemplate }],
  },
  {
    title: "Operación",
    items: [
      { href: "/admin/auditoria", label: "Auditoría", icon: ScrollText },
      { href: "/admin/sistema", label: "Sistema", icon: Server },
    ],
  },
];

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Administración"
      className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-5 lg:overflow-visible"
    >
      {groups.map((group) => (
        <div key={group.title} className="flex gap-1 lg:flex-col">
          <p className="hidden px-3 pb-1 text-[0.68rem] font-semibold uppercase tracking-wider text-muted-foreground lg:block">
            {group.title}
          </p>
          {group.items.map(({ href, label, icon: Icon, exact }) => {
            const active = exact ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-ink text-white"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden /> {label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
