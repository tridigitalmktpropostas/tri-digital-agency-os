import { createBrowserClient } from "@supabase/ssr";
let client: ReturnType<typeof createBrowserClient> | null = null;
export function supabaseBrowser(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url || !key) throw new Error("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY na Vercel.");
 // Persistent auth cookies keep the user signed in on this browser for 30 days.
 // Supabase refreshes the access token automatically while the refresh token remains valid.
 if(!client) client=createBrowserClient(url,key,{cookieOptions:{maxAge:60*60*24*30,sameSite:"lax",secure:process.env.NODE_ENV==="production"}});
 return client;
}