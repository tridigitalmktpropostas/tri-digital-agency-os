import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { supabaseServer } from "@/lib/supabase/server";
import { signOAuthState } from "@/lib/instagram/security";

export const runtime = "nodejs";
const STATE_COOKIE = "tri_ig_oauth_state";
const SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
  "instagram_business_manage_comments",
  "instagram_business_manage_messages"
];

function getRedirectUri(request: NextRequest) {
  return process.env.INSTAGRAM_LOGIN_REDIRECT_URI
    || process.env.INSTAGRAM_REDIRECT_URI
    || process.env.META_REDIRECT_URI
    || (process.env.NODE_ENV !== "production"
      ? new URL("/api/instagram/callback", request.nextUrl.origin).toString()
      : null);
}

export async function GET(request: NextRequest) {
  try {
    // Instagram Login uses the Instagram App ID shown in Business Login settings.
    // It is not necessarily the same value as the general Meta App ID.
    const appId = process.env.INSTAGRAM_LOGIN_APP_ID || process.env.INSTAGRAM_APP_ID;
    const redirectUri = getRedirectUri(request);

    if (!appId) {
      return NextResponse.json({
        error: "Instagram Login ainda não está configurado. Adicione INSTAGRAM_LOGIN_APP_ID na Vercel."
      }, { status: 503 });
    }
    if (!redirectUri || !redirectUri.startsWith("https://")) {
      return NextResponse.json({
        error: "Defina INSTAGRAM_LOGIN_REDIRECT_URI na Vercel com a URL HTTPS /api/instagram/callback."
      }, { status: 503 });
    }

    const clientId = request.nextUrl.searchParams.get("client_id");
    if (!clientId) return NextResponse.json({ error: "Cliente não informado." }, { status: 400 });

    const supabase = await supabaseServer();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      const login = new URL("/login", request.url);
      login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
      return NextResponse.redirect(login);
    }

    const { data: membership } = await supabase
      .from("organization_members")
      .select("organization_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!membership) return NextResponse.json({ error: "Usuário sem acesso a um workspace." }, { status: 403 });

    const { data: client, error } = await supabase
      .from("clients")
      .select("id,name")
      .eq("id", clientId)
      .eq("organization_id", membership.organization_id)
      .single();

    if (error || !client) return NextResponse.json({ error: "Cliente não encontrado neste workspace." }, { status: 404 });

    const nonce = randomUUID();
    const signedState = signOAuthState({
      nonce,
      userId: user.id,
      organizationId: membership.organization_id,
      clientId: client.id,
      issuedAt: Date.now()
    });

    const url = new URL("https://www.instagram.com/oauth/authorize");
    url.searchParams.set("client_id", appId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", SCOPES.join(","));
    url.searchParams.set("state", nonce);
    // Keep the flow Instagram-first; do not route clients through Facebook Login.
    url.searchParams.set("enable_fb_login", "false");

    const response = NextResponse.redirect(url);
    response.cookies.set(STATE_COOKIE, signedState, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600
    });
    return response;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Não foi possível iniciar a conexão.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
