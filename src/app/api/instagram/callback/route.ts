import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { encryptInstagramToken, verifyOAuthState } from "@/lib/instagram/security";

export const runtime = "nodejs";
const STATE_COOKIE = "tri_ig_oauth_state";
const API_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";

function back(request: NextRequest, clientId: string, status: string) {
  const url = new URL("/clients/" + clientId + "/social", request.nextUrl.origin);
  url.searchParams.set(status === "connected" ? "connected" : "error", status === "connected" ? "1" : status);
  const response = NextResponse.redirect(url);
  response.cookies.delete(STATE_COOKIE);
  return response;
}

function getRedirectUri(request: NextRequest) {
  if (process.env.META_REDIRECT_URI) return process.env.META_REDIRECT_URI;
  if (process.env.NODE_ENV !== "production") {
    return process.env.INSTAGRAM_REDIRECT_URI
      || new URL("/api/instagram/callback", request.nextUrl.origin).toString();
  }
  return null;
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

    const appId = process.env.META_APP_ID || process.env.INSTAGRAM_APP_ID;
    const appSecret = process.env.META_APP_SECRET || process.env.INSTAGRAM_APP_SECRET;
    if (!appId || !appSecret) throw new Error("Credenciais da Meta não configuradas. Confira META_APP_ID e META_APP_SECRET na Vercel.");

    const redirectUri = getRedirectUri(request);
    if (!redirectUri || !redirectUri.startsWith("https://")) {
      throw new Error("META_REDIRECT_URI não configurada com a URL HTTPS de callback usada no login.");
    }

    // Unified Login requires the same redirect_uri used to obtain the authorization code.
    const tokenUrl = new URL("https://graph.facebook.com/" + API_VERSION + "/oauth/access_token");
    tokenUrl.searchParams.set("client_id", appId);
    tokenUrl.searchParams.set("client_secret", appSecret);
    tokenUrl.searchParams.set("redirect_uri", redirectUri);
    tokenUrl.searchParams.set("code", code);

    const tokenResponse = await fetch(tokenUrl, { cache: "no-store" });
    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || "A Meta não retornou um token de integração empresarial.");
    }

    const accessToken = String(tokenData.access_token);
    const graphBase = "https://graph.facebook.com/" + API_VERSION;

    // In Unified Login, /me identifies the business integration user.
    const businessUrl = new URL(graphBase + "/me");
    businessUrl.searchParams.set("fields", "id,client_business_id");
    businessUrl.searchParams.set("access_token", accessToken);
    const businessResponse = await fetch(businessUrl, { cache: "no-store" });
    const businessData = await businessResponse.json();
    if (!businessResponse.ok) {
      throw new Error(businessData.error?.message || "Não foi possível identificar o portfólio empresarial que autorizou a integração.");
    }

    // The client explicitly shares the Instagram professional account(s) in Meta's onboarding screen.
    const accountsUrl = new URL(graphBase + "/me/assigned_instagram_accounts");
    accountsUrl.searchParams.set("fields", "id,username");
    accountsUrl.searchParams.set("access_token", accessToken);
    const accountsResponse = await fetch(accountsUrl, { cache: "no-store" });
    const accountsData = await accountsResponse.json();
    if (!accountsResponse.ok) {
      throw new Error(accountsData.error?.message || "Não foi possível listar as contas do Instagram autorizadas.");
    }

    const accounts = Array.isArray(accountsData.data) ? accountsData.data : [];
    if (accounts.length === 0) {
      throw new Error("A Meta não compartilhou nenhuma conta profissional. Volte ao login e selecione uma conta do Instagram no portfólio empresarial.");
    }

    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", user.id)
      .eq("organization_id", payload.organizationId)
      .maybeSingle();

    if (!membership) throw new Error("O acesso ao workspace foi alterado durante a autorização.");

    const { data: client } = await supabase
      .from("clients")
      .select("id")
      .eq("id", clientId)
      .eq("organization_id", membership.organization_id)
      .maybeSingle();

    if (!client) throw new Error("Cliente não encontrado neste workspace.");

    const admin = supabaseAdmin();
    const scopes = [
      "instagram_basic",
      "instagram_content_publish",
      "instagram_manage_comments",
      "instagram_manage_messages"
    ];
    const encryptedToken = encryptInstagramToken(accessToken);
    let savedCount = 0;

    for (const account of accounts) {
      if (!account?.id) continue;
      const { data: savedAccount, error: saveError } = await supabase
        .from("social_accounts")
        .upsert({
          organization_id: membership.organization_id,
          client_id: clientId,
          platform: "instagram",
          account_name: account.username ? "@" + account.username : "Instagram",
          platform_account_id: String(account.id),
          token_reference: null,
          token_expires_at: null,
          scopes,
          status: "connected",
          metadata: {
            username: account.username || null,
            api_version: API_VERSION,
            login_type: "instagram_unified_login",
            config_id: process.env.META_LOGIN_CONFIG_ID || null,
            token_type: "business_integration_system_user",
            client_business_id: businessData.client_business_id || null
          },
          connected_by: user.id
        }, { onConflict: "client_id,platform,platform_account_id" })
        .select("id")
        .single();

      if (saveError || !savedAccount) throw saveError || new Error("Não foi possível salvar a conta autorizada.");

      const { error: tokenError } = await admin
        .from("instagram_tokens")
        .upsert({
          social_account_id: savedAccount.id,
          encrypted_access_token: encryptedToken,
          updated_at: new Date().toISOString()
        }, { onConflict: "social_account_id" });

      if (tokenError) {
        await supabase.from("social_accounts")
          .update({ status: "connection_error" })
          .eq("id", savedAccount.id)
          .eq("organization_id", membership.organization_id);
        throw tokenError;
      }
      savedCount += 1;
    }

    if (savedCount === 0) throw new Error("Nenhuma conta válida do Instagram foi retornada pela Meta.");
    return back(request, clientId, "connected");
  } catch (error: unknown) {
    console.error("Instagram Unified Login callback:", error);
    return back(request, clientId, "connection_error");
  }
}
