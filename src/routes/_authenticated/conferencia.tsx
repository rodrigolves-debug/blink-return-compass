import { createFileRoute } from "@tanstack/react-router";
import { Shell, headMeta } from "@/components/app/Shell";
import { SheetImport } from "@/components/app/SheetImport";

export const Route = createFileRoute("/_authenticated/conferencia")({
  head: () => headMeta("Confirmar folha SOC — Blink Retornos", "Concilie a folha confirmada do SOC e registre apenas os pacotes correspondentes, preservando divergências e legado."),
  component: Page,
});
function Page() {
  const { user } = Route.useRouteContext();
  return <Shell email={user.email ?? ""} title="Importar folha confirmada do SOC" subtitle="Confirmação de envio · Simões Filho">
    <SheetImport kind="soc" />
  </Shell>;
}
