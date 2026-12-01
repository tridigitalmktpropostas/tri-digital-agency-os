import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { encryptInstagramToken, verifyOAuthState } from "@/lib/instagram/security";

export const runtime = "nodejs";
const STATE_COOKIE = "tri_ig_oauth_state";
const API_VERSION = process.env.INSTAGRAM_GRAPH_API_VERSION || process.env.META_GRAPH_API_VERSION || "v27.0";
const EXPECTED_SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
  "instagram_business_manage_comments",
  "instagram_business_manage_messages"
];

function getRedirectUri(request: NextRequest) {
  return process.env.INSTAGRAM_LOGIN_REDIRECT_URI
    || process.env.INSTAGRAM_REDIRECT_URI
    || process.env.META_REDIRECT_URI
    || new URL("/api/instagram/callback", request.nextUrl.origin).toString();
}

function back(request: NextRequest, clientId: string, status: string) {
  const url = new URL("/clients/" + clientId + "/social", request.nextUrl.origin);
  url.searchParams.set(status === "connected" ? "connected" : "error", status === "connected" ? "1" : status);
  const response = NextResponse.redirect(url);
  response.cookies.delete(STATE_COOKIE);
  return response;
}

function extractTokenPayload(value: any) {
  if (Array.isArray(value?.data)) return value.data[0] || {};
  return value || {};
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")?.replace(/#_$/, "");
  const state = request.nextUrl.searchParams.get("state");
  const providerError = request.nextUrl.searchParams.get("error_description")
    || request.nextUrl.searchParams.get("error_reason")
    || request.nextUrl.searchParams.get("error");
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

    const appId = process.env.INSTAGRAM_LOGIN_APP_ID || process.env.INSTAGRAM_APP_ID;
    const appSecret = process.env.INSTAGRAM_LOGIN_APP_SECRET || process.env.INSTAGRAM_APP_SECRET;
    if (!appId || !appSecret) {
      throw new Error("Credenciais do Instagram Login não configuradas. Confira INSTAGRAM_LOGIN_APP_ID e INSTAGRAM_LOGIN_APP_SECRET na Vercel.");
    }

    const redirectUri = getRedirectUri(request);
    const form = new FormData();
    form.set("client_id", appId);
    form.set("client_secret", appSecret);
    form.set("grant_type", "authorization_code");
    form.set("redirect_uri", redirectUri);
    form.set("code", code);

    const shortResponse = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      body: form,
      cache: "no-store"
    });
    const shortJson = await shortResponse.json();
    const shortTokenData = extractTokenPayload(shortJson);
    if (!shortResponse.ok || !shortTokenData.access_token) {
      throw new Error(shortJson.error_message || shortJson.error?.message || "A Meta não retornou o token inicial do Instagram.");
    }

    const shortToken = String(shortTokenData.access_token);
    const longUrl = new URL("https://graph.instagram.com/access_token");
    longUrl.searchParams.set("grant_type", "ig_exchange_token");
    longUrl.searchParams.set("client_secret", appSecret);
    longUrl.searchParams.set("access_token", shortToken);

    const longResponse = await fetch(longUrl, { cache: "no-store" });
    const longJson = await longResponse.json();
    if (!longResponse.ok || !longJson.access_token) {
      throw new Error(longJson.error_message || longJson.error?.message || "Não foi possível trocar o token por um token de longa duração.");
    }

    const accessToken = String(longJson.access_token);
    const profileUrl = new URL("https://graph.instagram.com/" + API_VERSION + "/me");
    profileUrl.searchParams.set("fields", "id,username");
    profileUrl.searchParams.set("access_token", accessToken);
    const profileResponse = await fetch(profileUrl, { cache: "no-store" });
    const profile = await profileResponse.json();
    if (!profileResponse.ok || !profile.id) {
      throw new Error(profile.error?.message || "Não foi possível identificar o perfil profissional autorizado.");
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

    const granted = typeof shortTokenData.permissions === "string"
      ? shortTokenData.permissions.split(",").map((scope: string) => scope.trim()).filter(Boolean)
      : Array.isArray(shortTokenData.permissions)
        ? shortTokenData.permissions.map((item: any) => typeof item === "string" ? item : item.permission).filter(Boolean)
        : EXPECTED_SCOPES;
    const expiresIn = Number(longJson.expires_in) || 5184000;
    const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
    const encryptedToken = encryptInstagramToken(accessToken);

    const { data: savedAccount, error: saveError } = await supabase
      .from("social_accounts")
      .upsert({
        organization_id: membership.organization_id,
        client_id: clientId,
        platform: "instagram",
        account_name: profile.username ? "@" + profile.username : "Instagram",
        platform_account_id: String(profile.id),
        token_reference: null,
        token_expires_at: expiresAt,
        scopes: granted,
        status: "connected",
        metadata: {
          username: profile.username || null,
          api_version: API_VERSION,
          api_host: "graph.instagram.com",
          login_type: "instagram_login",
          token_type: "instagram_user_long_lived",
          connected_at: new Date().toISOString()
        },
        connected_by: user.id
      }, { onConflict: "client_id,platform,platform_account_id" })
      .select("id")
      .single();

    if (saveError || !savedAccount) throw saveError || new Error("Não foi possível salvar a conta autorizada.");

    const admin = supabaseAdmin();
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

    return back(request, clientId, "connected");
  } catch (error: unknown) {
    // Never log access tokens or full provider response bodies.
    console.error("Instagram Login callback failed:", error instanceof Error ? error.message : "unknown error");
    return back(request, clientId, "connection_error");
  }
}
