import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { supabaseServer } from "@/lib/supabase/server";
import { signOAuthState } from "@/lib/instagram/security";

export const runtime = "nodejs";
const STATE_COOKIE = "tri_ig_oauth_state";

function getRedirectUri(request: NextRequest) {
  if (process.env.META_REDIRECT_URI) return process.env.META_REDIRECT_URI;
  if (process.env.NODE_ENV !== "production") {
    return process.env.INSTAGRAM_REDIRECT_URI
      || new URL("/api/instagram/callback", request.nextUrl.origin).toString();
  }
  return null;
}

export async function GET(request: NextRequest) {
  try {
    const appId = process.env.META_APP_ID || "1822956025422470";
    const configId = process.env.META_LOGIN_CONFIG_ID || "1462080312793481";
    const redirectUri = getRedirectUri(request);

    if (!appId || !configId) {
      return NextResponse.json({
        error: "Instagram ainda não está configurado. Adicione META_APP_ID e META_LOGIN_CONFIG_ID na Vercel."
      }, { status: 503 });
    }
    if (!redirectUri || !redirectUri.startsWith("https://")) {
      return NextResponse.json({
        error: "Defina META_REDIRECT_URI na Vercel com o domínio fixo de produção e a rota /api/instagram/callback."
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

    // Unified Login is Facebook Login for Business with a saved Meta config_id.
    // The config itself defines assets and permissions; do not send legacy Instagram scopes.
    const url = new URL("https://www.facebook.com/dialog/oauth");
    url.searchParams.set("client_id", appId);
    url.searchParams.set("config_id", configId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", nonce);
    url.searchParams.set("display", "popup");
    url.searchParams.set("prompt", "login");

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
