"use client";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Início", match: (p) => p === "/", icon: <path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1Z" /> },
  { href: "/eventos", label: "Calendário", match: (p) => p.startsWith("/eventos") || p.startsWith("/inscricao"), icon: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></> },
  { href: "/avisos", label: "Avisos", match: (p) => p.startsWith("/avisos"), icon: <><path d="m3 11 18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></> },
  { href: "/membro", label: "Membro", match: (p) => p.startsWith("/membro") || p.startsWith("/cobranca"), icon: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></> },
  { href: "/admin", label: "Admin", match: (p) => p.startsWith("/admin"), icon: <><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6Z" /><path d="m9.5 12 2 2 3.5-4" /></> },
];

export default function BottomNav() {
  const pathname = usePathname() || "/";
  return (
    <nav className="bottomnav" aria-label="Navegação principal">
      <div className="bottomnav-in">
        {ITEMS.map((item) => {
          const active = item.match(pathname);
          return (
            <a key={item.href} href={item.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{item.icon}</svg>
              <span>{item.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
