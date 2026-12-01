import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { encryptInstagramToken, verifyOAuthState } from "@/lib/instagram/security";

export const runtime = "nodejs";
const STATE_COOKIE = "tri_ig_oauth_state";
const API_VERSION = process.env.META_GRAPH_API_VERSION || "v23.0";
function back(request: NextRequest, clientId: string, status: string) {
  const url = new URL("/clients/" + clientId + "/social", request.nextUrl.origin);
  url.searchParams.set(status === "connected" ? "connected" : "error", status === "connected" ? "1" : status);
  const response = NextResponse.redirect(url);
  response.cookies.delete(STATE_COOKIE);
  return response;
}
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const providerError = request.nextUrl.searchParams.get("error_description") || request.nextUrl.searchParams.get("error");
  const signed = request.cookies.get(STATE_COOKIE)?.value;
  const payload = signed ? verifyOAuthState(signed) : null;
  const clientId = typeof payload?.clientId === "string" ? payload.clientId : "";
  if (providerError || !code || !state || !payload || state !== payload.nonce || Date.now() - Number(payload.issuedAt) > 600000) {
    return clientId ? back(request, clientId, "authorization_failed") : NextResponse.redirect(new URL("/clients", request.url));
  }
  try {
    const supabase = await supabaseServer();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || user.id !== payload.userId) return back(request, clientId, "session_expired");
    const appId = process.env.INSTAGRAM_APP_ID;
    const appSecret = process.env.INSTAGRAM_APP_SECRET;
    const redirectUri = process.env.INSTAGRAM_REDIRECT_URI || new URL("/api/instagram/callback", request.nextUrl.origin).toString();
    if (!appId || !appSecret) throw new Error("Credenciais da Meta não configuradas.");
    const body = new URLSearchParams({ client_id: appId, client_secret: appSecret, grant_type: "authorization_code", redirect_uri: redirectUri, code });
    const tokenResponse = await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, cache: "no-store" });
    const shortToken = await tokenResponse.json();
    if (!tokenResponse.ok || !shortToken.access_token) throw new Error(shortToken.error_message || shortToken.error?.message || "Falha ao trocar o código de autorização.");
    const longUrl = new URL("https://graph.instagram.com/access_token");
    longUrl.searchParams.set("grant_type", "ig_exchange_token");
    longUrl.searchParams.set("client_secret", appSecret);
    longUrl.searchParams.set("access_token", shortToken.access_token);
    const longResponse = await fetch(longUrl, { cache: "no-store" });
    const longToken = await longResponse.json();
    if (!longResponse.ok || !longToken.access_token) throw new Error(longToken.error?.message || "Falha ao obter token de longa duração.");
    const profileUrl = new URL("https://graph.instagram.com/me");
    profileUrl.searchParams.set("fields", "user_id,username");
    profileUrl.searchParams.set("access_token", longToken.access_token);
    const profileResponse = await fetch(profileUrl, { cache: "no-store" });
    const profile = await profileResponse.json();
    if (!profileResponse.ok || !profile.user_id) throw new Error(profile.error?.message || "Não foi possível identificar a conta Instagram.");
    const { data: membership } = await supabase.from("organization_members").select("organization_id").eq("user_id", user.id).eq("organization_id", payload.organizationId).maybeSingle();
    if (!membership) throw new Error("O acesso ao workspace foi alterado durante a autorização.");
    const { data: client } = await supabase.from("clients").select("id").eq("id", clientId).eq("organization_id", membership.organization_id).maybeSingle();
    if (!client) throw new Error("Cliente não encontrado neste workspace.");
    const expiresAt = new Date(Date.now() + Number(longToken.expires_in || 5184000) * 1000).toISOString();
    const { data, error } = await supabase.from("social_accounts").upsert({
      organization_id: membership.organization_id,
      client_id: clientId,
      platform: "instagram",
      account_name: profile.username ? "@" + profile.username : "Instagram",
      platform_account_id: String(profile.user_id),
      token_reference: null,
      token_expires_at: expiresAt,
      scopes: ["instagram_business_basic", "instagram_business_content_publish"],
      status: "connected",
      metadata: { username: profile.username || null, api_version: API_VERSION, login_type: "instagram_business_login" },
      connected_by: user.id,
    }, { onConflict: "client_id,platform,platform_account_id" }).select("id").single();
    if (error || !data) throw error || new Error("Não foi possível salvar a conta conectada.");
    const admin = supabaseAdmin();
    const { error: tokenError } = await admin.from("instagram_tokens").upsert({ social_account_id: data.id, encrypted_access_token: encryptInstagramToken(longToken.access_token), updated_at: new Date().toISOString() }, { onConflict: "social_account_id" });
    if (tokenError) throw tokenError;
    return back(request, clientId, "connected");
  } catch (error: any) {
    console.error("Instagram OAuth callback:", error);
    return back(request, clientId, "connection_error");
  }
}
