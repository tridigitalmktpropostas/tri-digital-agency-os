import {NextRequest,NextResponse} from "next/server";
import {supabaseServer} from "@/lib/supabase/server";
import {generateWithGemini} from "@/lib/ai/gemini";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 try{
  const sb=await supabaseServer();const {data:{user}}=await sb.auth.getUser();
  if(!user)return NextResponse.json({error:"Faça login para continuar."},{status:401});
  const body=await req.json();const clientId=String(body.clientId||"");const messages=Array.isArray(body.messages)?body.messages:[];
  if(!clientId||!messages.length)return NextResponse.json({error:"Conversa ou cliente não encontrados."},{status:400});
  const {data:membership}=await sb.from("organization_members").select("organization_id").eq("user_id",user.id).limit(1).maybeSingle();
  if(!membership)return NextResponse.json({error:"Workspace não encontrado."},{status:403});
  const [client,briefings,notes,strategy]=await Promise.all([
   sb.from("clients").select("id,name,company_name,instagram_handle,website,notes").eq("id",clientId).eq("organization_id",membership.organization_id).maybeSingle(),
   sb.from("client_briefings").select("title,questions,answers").eq("client_id",clientId).eq("organization_id",membership.organization_id).eq("status","completed").order("completed_at",{ascending:false}).limit(8),
   sb.from("client_briefing_notes").select("title,content").eq("client_id",clientId).eq("organization_id",membership.organization_id).order("created_at",{ascending:false}).limit(15),
   sb.from("client_strategies").select("positioning,objectives,audience,tone_of_voice,brand_guidelines,competitors,pillars,strategy_document").eq("client_id",clientId).eq("organization_id",membership.organization_id).maybeSingle()
  ]);
  if(!client.data)return NextResponse.json({error:"Cliente não encontrado."},{status:404});
  if(!process.env.GEMINI_API_KEY)return NextResponse.json({error:"Falta configurar GEMINI_API_KEY na Vercel."},{status:503});
  const conversation=messages.slice(-40).map((m:any)=>(m.role==="assistant"?"GEMINI":"USUÁRIO")+": "+String(m.content||"").slice(0,12000)).join("\n\n");
  const prompt="Transforme a conversa abaixo em conteúdos editoriais prontos para revisão e inclusão no calendário deste cliente. Extraia somente conteúdos/ideias que tenham sido pedidos ou desenvolvidos na conversa; não invente fatos nem complete lacunas com suposições. Se a conversa tiver uma campanha ou planejamento com vários dias, crie um item por publicação. Se não houver ideias suficientemente concretas, retorne items vazio e explique em message. Máximo de 30 itens. Formatos aceitos: reel, post, carousel, story. Cada item precisa conter format,title,objective,hook,script,caption,cta,pillar,visual_direction. Retorne exclusivamente JSON válido no formato {items:[...],message:string}. CONTEXTO DO CLIENTE: "+JSON.stringify({client:client.data,briefings:briefings.data||[],notes:notes.data||[],strategy:strategy.data||{}})+"\n\nCONVERSA:\n"+conversation;
  const raw=await generateWithGemini({system:"Você é uma assistente de estratégia e conteúdo. Converta a conversa em registros estruturados sem alterar a intenção do usuário. Responda apenas JSON.",prompt,maxOutputTokens:20000,temperature:0.35,json:true});
  const parsed=JSON.parse(raw.trim().replace(/^\x60{3}json\s*/i,"").replace(/\s*\x60{3}$/,""));
  if(!Array.isArray(parsed.items))throw new Error("A resposta da IA não trouxe uma lista de conteúdos.");
  const allowed=["reel","post","carousel","story"];
  const items=parsed.items.slice(0,30).filter((p:any)=>allowed.includes(p.format)&&String(p.title||"").trim()).map((p:any)=>({format:p.format,title:String(p.title||""),objective:String(p.objective||""),hook:String(p.hook||""),script:String(p.script||""),caption:String(p.caption||""),cta:String(p.cta||""),pillar:String(p.pillar||""),visual_direction:String(p.visual_direction||"")}));
  return NextResponse.json({items,message:String(parsed.message||"")});
 }catch(e:any){console.error("Gemini chat conversion:",e);return NextResponse.json({error:e.message||"Não foi possível transformar a conversa em conteúdos."},{status:500});}
}