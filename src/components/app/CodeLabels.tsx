import { useQuery } from "@tanstack/react-query";
import { labelsQuery } from "@/lib/labels.data";
import { labelDot } from "@/lib/labels";
import { normalizeCode } from "@/lib/returns";

/** Etiquetas (com a pasta) em que um código está marcado. */
export function CodeLabels({ code, empty }: { code: string; empty?: string }) {
  const q = useQuery(labelsQuery);
  const c = normalizeCode(code);
  const data = q.data;
  if (!c || !data) return null;
  const hits = data.codes.filter((x) => x.code === c).flatMap((x) => {
    const label = data.labels.find((l) => l.id === x.label_id);
    const folder = label && data.folders.find((f) => f.id === label.folder_id);
    return label && folder ? [{ id: x.id, label, folder }] : [];
  });
  if (!hits.length) return empty ? <p className="text-xs text-muted-foreground">{empty}</p> : null;
  return <ul aria-label={`Etiquetas de ${c}`} className="flex flex-wrap gap-1.5">
    {hits.map((h) => <li key={h.id} className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-xs">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${labelDot(h.label.color)}`} />
      <span className="text-muted-foreground">{h.folder.name} /</span><span className="font-medium">{h.label.name}</span>
    </li>)}
  </ul>;
}
