import {NextRequest,NextResponse} from "next/server";
import {supabaseServer} from "@/lib/supabase/server";
import {generateWithGemini} from "@/lib/ai/gemini";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 try{
  const sb=await supabaseServer();
  const {data:{user}}=await sb.auth.getUser();
  if(!user)return NextResponse.json({error:"Faça login para conversar com a IA."},{status:401});
  const body=await req.json();
  const messages=Array.isArray(body.messages)?body.messages:[];
  const clientId=typeof body.clientId==="string"?body.clientId:"";
  if(!messages.length)return NextResponse.json({error:"Envie uma mensagem para começar."},{status:400});
  if(messages.length>40)return NextResponse.json({error:"Esta conversa ficou muito longa. Inicie uma nova conversa."},{status:400});
  const clean=messages.map((m:any)=>({role:m.role==="assistant"?"model":"user",text:String(m.content||"").trim()})).filter((m:any)=>m.text).slice(-30);
  if(!clean.length||clean[clean.length-1].role!=="user")return NextResponse.json({error:"A última mensagem precisa ser sua."},{status:400});
  const {data:membership}=await sb.from("organization_members").select("organization_id").eq("user_id",user.id).limit(1).maybeSingle();
  if(!membership)return NextResponse.json({error:"Workspace não encontrado."},{status:403});
  let context="";
  if(clientId){
   const [client,briefings,notes,strategy]=await Promise.all([
    sb.from("clients").select("name,company_name,instagram_handle,website,notes").eq("id",clientId).eq("organization_id",membership.organization_id).maybeSingle(),
    sb.from("client_briefings").select("title,questions,answers").eq("client_id",clientId).eq("organization_id",membership.organization_id).eq("status","completed").order("completed_at",{ascending:false}).limit(8),
    sb.from("client_briefing_notes").select("title,content").eq("client_id",clientId).eq("organization_id",membership.organization_id).order("created_at",{ascending:false}).limit(15),
    sb.from("client_strategies").select("positioning,objectives,audience,tone_of_voice,brand_guidelines,pillars,strategy_document").eq("client_id",clientId).eq("organization_id",membership.organization_id).maybeSingle()
   ]);
   if(!client.data)return NextResponse.json({error:"Cliente não encontrado."},{status:404});
   context="\n\nCONTEXTO OPCIONAL DO CLIENTE (use quando for relevante, sem limitar o assunto da conversa): "+JSON.stringify({client:client.data,briefings:briefings.data||[],notes:notes.data||[],strategy:strategy.data||{}});
  }
  const system="Você é o Gemini, assistente de IA dentro da plataforma Tri Digital. Converse naturalmente com a pessoa, respondendo ao que ela pedir. Não imponha modelos de resposta, não inicie tarefas por conta própria e não presuma que toda conversa é sobre marketing. Seja útil, claro e direto. Quando receber contexto de cliente, use-o apenas quando for relevante. Responda em português brasileiro, salvo se a pessoa usar outro idioma."+context;
  const prompt=clean.map((m:any)=> (m.role==="model"?"ASSISTENTE":"USUÁRIO")+": "+m.text).join("\n\n")+"\n\nASSISTENTE:";
  const answer=await generateWithGemini({system,prompt,maxOutputTokens:8192,temperature:0.7});
  return NextResponse.json({message:answer});
 }catch(e:any){console.error("Gemini chat:",e);return NextResponse.json({error:e.message||"Não foi possível responder agora."},{status:500});}
}
