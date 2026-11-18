import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Blink Retornos — Início" },
      { name: "description", content: "Acesse o controle de devoluções da Blink." },
      { property: "og:title", content: "Blink Retornos" },
      { property: "og:description", content: "Acesse o controle de devoluções da Blink." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/painel" });
  },
});
