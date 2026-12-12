import { supabase } from "@/integrations/supabase/client";

/** Existing members retain access; new accounts must redeem a validated code. */
export async function ensureTeamAccess(userId: string): Promise<boolean> {
  const own = await supabase.from("team_members").select("user_id").eq("user_id", userId).maybeSingle();
  if (own.error) throw own.error;
  if (own.data) return true;
  // The database checks the code provided at sign-up, never a browser-side comparison.
  const joined = await supabase.rpc("join_team");
  if (joined.error) throw joined.error;
  return joined.data === true;
}