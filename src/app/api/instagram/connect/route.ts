import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { supabaseServer } from "@/lib/supabase/server";
import { signOAuthState } from "@/lib/instagram/security";

export const runtime = "nodejs";
const STATE_COOKIE = "tri_ig_oauth_state";
export async function GET(request: NextRequest) {
  try {
    const appId = process.env.INSTAGRAM_APP_ID;
    const redirectUri = process.env.INSTAGRAM_REDIRECT_URI || new URL("/api/instagram/callback", request.nextUrl.origin).toString();
    if (!appId) return NextResponse.json({ error: "Instagram ainda não está configurado. Adicione INSTAGRAM_APP_ID na Vercel." }, { status: 503 });
    const clientId = request.nextUrl.searchParams.get("client_id");
    if (!clientId) return NextResponse.json({ error: "Cliente não informado." }, { status: 400 });
    const supabase = await supabaseServer();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.redirect(new URL("/login", request.url));
    const { data: membership } = await supabase.from("organization_members").select("organization_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (!membership) return NextResponse.json({ error: "Usuário sem acesso a um workspace." }, { status: 403 });
    const { data: client, error } = await supabase.from("clients").select("id,name").eq("id", clientId).eq("organization_id", membership.organization_id).single();
    if (error || !client) return NextResponse.json({ error: "Cliente não encontrado neste workspace." }, { status: 404 });
    const nonce = randomUUID();
    const state = signOAuthState({ nonce, userId: user.id, organizationId: membership.organization_id, clientId: client.id, issuedAt: Date.now() });
    const url = new URL("https://www.instagram.com/oauth/authorize");
    url.searchParams.set("client_id", appId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "instagram_business_basic,instagram_business_content_publish");
    url.searchParams.set("state", nonce);
    url.searchParams.set("enable_fb_login", "0");
    url.searchParams.set("force_authentication", "1");
    const response = NextResponse.redirect(url);
    response.cookies.set(STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
    return response;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Não foi possível iniciar a conexão." }, { status: 500 });
  }
}
