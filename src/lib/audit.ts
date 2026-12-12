/** Never attribute an update to the original scanner or a previous SOC sender. */
export function packageEventEmail(event: {
  action: string;
  actor_email?: string | null;
  snapshot: { created_by_email?: string | null };
}): string {
  return event.actor_email || (event.action === "insert" ? event.snapshot.created_by_email : null) || "E-mail não registrado";
}