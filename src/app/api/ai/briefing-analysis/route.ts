import {NextRequest,NextResponse} from "next/server";
import {supabaseServer} from "@/lib/supabase/server";
import {analyzeClientBriefing} from "@/lib/ai/briefing-analysis";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 try{
  const sb=await supabaseServer();const {data:{user}}=await sb.auth.getUser();if(!user)return NextResponse.json({error:"Faça login para continuar."},{status:401});
  const {clientId}=await req.json();if(!clientId)return NextResponse.json({error:"Cliente não informado."},{status:400});
  const {data:member}=await sb.from("organization_members").select("organization_id").eq("user_id",user.id).limit(1).maybeSingle();if(!member)return NextResponse.json({error:"Workspace não encontrado."},{status:403});
  const org=member.organization_id;
  const [client,briefings,notes,strategy]=await Promise.all([
   sb.from("clients").select("name").eq("id",clientId).eq("organization_id",org).single(),
   sb.from("client_briefings").select("title,questions,answers,completed_at").eq("client_id",clientId).eq("organization_id",org).eq("status","completed").order("completed_at",{ascending:false}),
   sb.from("client_briefing_notes").select("title,content").eq("client_id",clientId).eq("organization_id",org),
   sb.from("client_strategies").select("id,strategy_document").eq("client_id",clientId).eq("organization_id",org).maybeSingle()
  ]);
  if(!client.data)return NextResponse.json({error:"Cliente não encontrado."},{status:404});
  const analysis=await analyzeClientBriefing({clientName:client.data.name,briefings:briefings.data||[],notes:notes.data||[],strategy:strategy.data||{}});
  const now=new Date().toISOString();const doc={...(strategy.data?.strategy_document||{}),ai_briefing_analysis:analysis,ai_analysis_updated_at:now};
  const saved=strategy.data?.id?await sb.from("client_strategies").update({strategy_document:doc,updated_at:now}).eq("id",strategy.data.id):await sb.from("client_strategies").insert({organization_id:org,client_id:clientId,strategy_document:doc});
  if(saved.error)throw saved.error;return NextResponse.json({analysis});
 }catch(e:any){return NextResponse.json({error:e.message||"Não foi possível analisar o briefing."},{status:500});}
}
