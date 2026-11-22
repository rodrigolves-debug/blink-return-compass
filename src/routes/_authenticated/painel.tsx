import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Shell, Stat, headMeta } from "@/components/app/Shell";
import { PUDO_CATS, RETURN_CATS, pnrConfirmed, type Category, type Stage } from "@/lib/returns";
import { fetchByCodes, fetchPnrItems } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => headMeta("Visão geral — Blink Retornos", "Resumo da base: devoluções, PUDO, envios ao SOC e PNR."),
  component: Page,
});

async function count(cats: Category[], stage: Stage, sentToday = false) {
  let q = supabase.from("packages").select("id", { count: "exact", head: true }).is("archived_at", null).in("category", cats).eq("stage", stage);
  if (sentToday) { const d = new Date(); d.setHours(0, 0, 0, 0); q = q.gte("sent_at", d.toISOString()); }
  const { count: n } = await q;
  return n ?? 0;
}

function Page() {
  const { user } = Route.useRouteContext();
  const c = useQuery({
    queryKey: ["overview"],
    queryFn: async () => {
      const [rb, rs, rl, pb, ps, pl] = await Promise.all([
        count(RETURN_CATS, "na_base"), count(RETURN_CATS, "enviado_soc", true), count(RETURN_CATS, "conferencia_legado"),
        count(PUDO_CATS, "na_base"), count(PUDO_CATS, "enviado_soc", true), count(PUDO_CATS, "conferencia_legado"),
      ]);
      const pnrItems = await fetchPnrItems();
      const confirmations = await fetchByCodes(pnrItems.map((r) => r.code), true);
      const pnrSent = pnrItems.filter((r) => pnrConfirmed(r.code, r.carrier, confirmations)).length;
      return { rb, rs, rl, pb, ps, pl, pnr: pnrItems.length - pnrSent, pnrSent };
    },
  });
  const d = c.data;
  return (
    <Shell email={user.email ?? ""} title="Visão geral" subtitle="Cada módulo tem seus próprios números. Nada é somado entre eles.">
      <Module title="Devoluções" to="/devolucoes" stats={[["Na base", d?.rb], ["Enviados hoje", d?.rs], ["Em conferência", d?.rl]]} />
      <Module title="PUDO" to="/pudo" stats={[["Na base", d?.pb], ["Enviados hoje", d?.ps], ["Em conferência", d?.pl]]} />
      <Module title="PNR · Paguei e não recebi" to="/pnr" stats={[["Pendente", d?.pnr], ["Já enviado ao SOC · Resolvido", d?.pnrSent]]} />
    </Shell>
  );
}

function Module({ title, to, stats }: { title: string; to: "/devolucoes" | "/pudo" | "/pnr"; stats: [string, number | undefined][] }) {
  return (
    <section className="rounded-md border bg-card p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{title}</h2>
        <Link to={to} className="text-sm font-semibold underline underline-offset-4">Abrir</Link>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map(([l, v], i) => <Stat key={l} label={l} value={v ?? "–"} tone={i === 0 ? "dark" : undefined} />)}
      </div>
    </section>
  );
}
