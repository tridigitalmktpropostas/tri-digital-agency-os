import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const supabase = await supabaseServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const { accountId } = await request.json();
  if (!accountId) return NextResponse.json({ error: "Conta não informada." }, { status: 400 });
  const { data: membership } = await supabase.from("organization_members").select("organization_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (!membership) return NextResponse.json({ error: "Sem acesso ao workspace." }, { status: 403 });
  const { data: account, error: lookupError } = await supabase.from("social_accounts").select("id").eq("id", accountId).eq("organization_id", membership.organization_id).maybeSingle();
  if (lookupError || !account) return NextResponse.json({ error: lookupError?.message || "Conta não encontrada." }, { status: 404 });
  const admin = supabaseAdmin();
  const { error: tokenError } = await admin.from("instagram_tokens").delete().eq("social_account_id", accountId);
  if (tokenError) return NextResponse.json({ error: tokenError.message }, { status: 400 });
  const { error } = await supabase.from("social_accounts").update({ status: "disconnected", token_reference: null, token_expires_at: null }).eq("id", accountId).eq("organization_id", membership.organization_id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
