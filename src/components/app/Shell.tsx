import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import blinkLogo from "@/assets/blink-logo.png.asset.json";

const NAV = [
  { to: "/painel", label: "Visão geral", push: false },
  { to: "/devolucoes", label: "Devoluções", push: false },
  { to: "/pudo", label: "PUDO", push: false },
  { to: "/envio", label: "Gerar folha", push: false },
  { to: "/conferencia", label: "Importar SOC", push: false },
  { to: "/historico", label: "Histórico", push: false },
  { to: "/pnr", label: "PNR", push: true },
] as const;

export function Shell({ email, title, subtitle, children }: { email: string; title: string; subtitle?: string; children: ReactNode }) {
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    let refresh: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase.channel(`live-${Math.random().toString(36).slice(2)}`);
    for (const t of ["packages", "pnr_items", "return_batches"]) {
      ch.on("postgres_changes", { event: "*", schema: "public", table: t }, () => {
        if (refresh !== undefined) clearTimeout(refresh);
        refresh = setTimeout(() => { void qc.invalidateQueries(); }, 250);
      });
    }
    ch.subscribe();
    return () => { if (refresh !== undefined) clearTimeout(refresh); void supabase.removeChannel(ch); };
  }, [qc]);

  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getUser().then(({ data }) => {
      if (cancelled || !data.user) return;
      channel = supabase.channel(`imports:${data.user.id}`, { config: { private: true } })
        .on("broadcast", { event: "imports_changed" }, () => { void qc.invalidateQueries(); })
        .subscribe();
    });
    return () => { cancelled = true; if (channel) void supabase.removeChannel(channel); };
  }, [qc]);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen">
      <header className="bg-primary text-primary-foreground">
        <div className="stripe-tape h-1.5" />
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-sm bg-card p-0.5">
              <img src={blinkLogo.url} alt="Blink Logística Inteligente" className="h-full w-full object-contain" />
            </span>
            <div className="leading-tight">
              <div className="font-semibold">Blink Retornos</div>
              <div className="font-mono text-[11px] uppercase tracking-widest text-primary-foreground/60">Base → Simões Filho (SOC)</div>
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden font-mono text-primary-foreground/70 sm:inline">{email}</span>
            <Button size="sm" variant="secondary" onClick={signOut}>Sair</Button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to}
              className={`whitespace-nowrap rounded-t-md px-4 py-2.5 text-sm font-semibold text-primary-foreground/70 hover:text-primary-foreground ${n.push ? "ml-auto border-l border-primary-foreground/20" : ""}`}
              activeProps={{ className: "!bg-background !text-foreground" }}>
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {children}
      </main>
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "dark" | "accent" | undefined }) {
  const cls = tone === "dark" ? "bg-primary text-primary-foreground" : tone === "accent" ? "bg-accent text-accent-foreground" : "bg-card";
  return (
    <div className={`rounded-md border p-4 ${cls}`}>
      <div className="text-xs font-medium opacity-70">{label}</div>
      <div className="mt-1 font-mono text-3xl font-semibold">{value}</div>
    </div>
  );
}

export const CAT_DOT: Record<string, string> = {
  devolucao: "bg-cat-devolucao", pudo: "bg-cat-pudo", duplicado: "bg-cat-duplicado", avaria: "bg-cat-avaria",
};

export function headMeta(title: string, description: string) {
  return {
    meta: [
      { title }, { name: "description", content: description },
      { property: "og:title", content: title }, { property: "og:description", content: description },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    ],
  };
}
