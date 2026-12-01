import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { decryptInstagramToken } from "@/lib/instagram/security";

export const runtime = "nodejs";

type GraphError = { error?: { message?: string } };

async function graphGet(url: URL) {
  const response = await fetch(url, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) {
    const message = (data as GraphError)?.error?.message;
    throw new Error(message || "A API do Instagram não conseguiu retornar os dados.");
  }
  return data;
}

export async function GET(_request: NextRequest, context: { params: Promise<{ accountId: string }> }) {
  try {
    const { accountId } = await context.params;
    const supabase = await supabaseServer();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sua sessão expirou. Entre novamente." }, { status: 401 });

    const { data: membership, error: membershipError } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();
    if (membershipError || !membership) return NextResponse.json({ error: "Você não tem acesso a um workspace." }, { status: 403 });

    const { data: account, error: accountError } = await supabase
      .from("social_accounts")
      .select("id,organization_id,client_id,platform,platform_account_id,status,account_name")
      .eq("id", accountId)
      .eq("organization_id", membership.organization_id)
      .eq("platform", "instagram")
      .maybeSingle();
    if (accountError || !account) return NextResponse.json({ error: "Conta do Instagram não encontrada neste workspace." }, { status: 404 });
    if (account.status !== "connected") return NextResponse.json({ error: "Esta conta não está conectada." }, { status: 409 });

    const admin = supabaseAdmin();
    const { data: tokenRow, error: tokenError } = await admin
      .from("instagram_tokens")
      .select("encrypted_access_token")
      .eq("social_account_id", account.id)
      .maybeSingle();
    if (tokenError || !tokenRow?.encrypted_access_token) {
      return NextResponse.json({ error: "Não foi possível localizar o token seguro desta conta. Reconecte o Instagram." }, { status: 409 });
    }

    const accessToken = decryptInstagramToken(tokenRow.encrypted_access_token);
    const version = process.env.META_GRAPH_API_VERSION || "v27.0";
    const base = "https://graph.facebook.com/" + version + "/" + encodeURIComponent(account.platform_account_id);
    const profileUrl = new URL(base);
    profileUrl.searchParams.set("fields", "id,username,name,profile_picture_url,biography,website,followers_count,follows_count,media_count");
    profileUrl.searchParams.set("access_token", accessToken);
    const profile = await graphGet(profileUrl);

    const mediaUrl = new URL(base + "/media");
    mediaUrl.searchParams.set("fields", "id,caption,media_type,media_url,permalink,thumbnail_url,timestamp,like_count,comments_count");
    mediaUrl.searchParams.set("limit", "12");
    mediaUrl.searchParams.set("access_token", accessToken);

    let media: any[] = [];
    let mediaError: string | null = null;
    try {
      const mediaData = await graphGet(mediaUrl);
      media = Array.isArray(mediaData.data) ? mediaData.data : [];
    } catch (error) {
      mediaError = error instanceof Error ? error.message : "Falha ao carregar publicações.";
    }

    return NextResponse.json({ profile, media, mediaError });
  } catch (error) {
    console.error("Instagram profile/media read:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Não foi possível consultar os dados do Instagram."
    }, { status: 502 });
  }
}
