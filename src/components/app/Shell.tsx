import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { LayoutDashboard, PackageOpen, MapPin, FileDown, FileUp, History, ChartNoAxesCombined, ClipboardList, Menu, PanelLeftClose, PanelLeftOpen, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import blinkLogo from "@/assets/blink-logo.png.asset.json";

const NAV = [
  { group: "Operação", items: [
    { to: "/painel", label: "Visão geral", icon: LayoutDashboard },
    { to: "/devolucoes", label: "Devoluções", icon: PackageOpen },
    { to: "/pudo", label: "PUDO", icon: MapPin },
  ] },
  { group: "Movimentação", items: [
    { to: "/envio", label: "Gerar folha", icon: FileDown },
    { to: "/conferencia", label: "Importar SOC", icon: FileUp },
    { to: "/historico", label: "Histórico", icon: History },
  ] },
  { group: "Análise", items: [{ to: "/relatorios", label: "Relatórios", icon: ChartNoAxesCombined }] },
  { group: "PNR", items: [{ to: "/pnr", label: "PNR", icon: ClipboardList }] },
] as const;

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return <div className={`flex items-center gap-3 ${collapsed ? "justify-center" : ""}`}>
    <img src={blinkLogo.url} alt="Blink Logística Inteligente" className={`${collapsed ? "h-10 w-10" : "h-12 w-20"} shrink-0 object-contain`} />
    {!collapsed && <span className="text-sm font-semibold text-sidebar-foreground">Blink<br /><span className="font-normal text-muted-foreground">Retornos</span></span>}
  </div>;
}

function Navigation({ collapsed = false, onChoose }: { collapsed?: boolean; onChoose?: () => void }) {
  return <nav aria-label="Navegação principal" className="flex-1 space-y-7 overflow-y-auto px-3 py-5">
    {NAV.map((group) => <section key={group.group} aria-label={group.group} className={group.group === "PNR" ? "border-t border-sidebar-border pt-5" : ""}>
      <h2 className={collapsed ? "sr-only" : "mb-2 px-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground"}>{group.group}</h2>
      <div className="space-y-1">
        {group.items.map((item) => <Button asChild variant="ghost" key={item.to} className={`h-11 w-full text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground ${collapsed ? "justify-center px-0" : "justify-start gap-3 px-3"}`}>
          <Link to={item.to} onClick={onChoose} title={collapsed ? item.label : undefined} aria-label={collapsed ? item.label : undefined}
            activeOptions={{ exact: true }} activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground font-semibold", "aria-current": "page" }}>
            <item.icon aria-hidden="true" className="size-4 shrink-0" />
            {!collapsed && <span>{item.label}</span>}
          </Link>
        </Button>)}
      </div>
    </section>)}
  </nav>;
}

export function Shell({ email, title, subtitle, children }: { email: string; title: string; subtitle?: string; children: ReactNode }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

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
      <aside aria-label="Menu lateral" className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar md:flex ${collapsed ? "w-20" : "w-60"}`}>
        <div className="flex h-24 shrink-0 items-center border-b border-sidebar-border px-4"><Brand collapsed={collapsed} /></div>
        <Navigation collapsed={collapsed} />
        <div className="shrink-0 border-t border-sidebar-border p-3">
          {!collapsed && <p className="truncate px-3 pb-2 text-xs text-muted-foreground" title={email}>{email}</p>}
          <Button variant="ghost" onClick={signOut} aria-label="Sair da conta" title="Sair da conta" className={`h-11 w-full text-sidebar-foreground ${collapsed ? "px-0" : "justify-start gap-3 px-3"}`}><LogOut aria-hidden="true" />{!collapsed && "Sair"}</Button>
        </div>
      </aside>
      <div className={collapsed ? "md:pl-20" : "md:pl-60"}>
        <header className="border-b bg-background">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Button variant="ghost" size="icon" className="hidden min-h-11 min-w-11 md:inline-flex" onClick={() => setCollapsed((v) => !v)} aria-label={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"} title={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"}>
              {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
            </Button>
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild><Button variant="outline" className="min-h-11 md:hidden"><Menu aria-hidden="true" />Menu</Button></SheetTrigger>
              <SheetContent side="left" className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-0 bg-sidebar p-0 motion-reduce:animate-none motion-reduce:transition-none">
                <SheetTitle className="sr-only">Menu Blink Retornos</SheetTitle>
                <SheetDescription className="sr-only">Navegação entre as áreas do Blink Retornos</SheetDescription>
                <div className="flex h-24 shrink-0 items-center border-b border-sidebar-border px-5"><Brand /></div>
                <Navigation onChoose={() => setMenuOpen(false)} />
                <div className="shrink-0 border-t border-sidebar-border p-4">
                  <p className="truncate pb-2 text-xs text-muted-foreground">{email}</p>
                  <Button variant="ghost" onClick={signOut} className="min-h-11 w-full justify-start"><LogOut aria-hidden="true" />Sair</Button>
                </div>
              </SheetContent>
            </Sheet>
            <span className="text-xs text-muted-foreground">Base <span aria-hidden="true">→</span> Simões Filho (SOC)</span>
            <img src={blinkLogo.url} alt="Blink" className="ml-auto h-9 w-16 object-contain md:hidden" />
          </div>
        </header>
        <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div>
            <h1 className="text-2xl font-bold">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {children}
        </main>
      </div>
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
