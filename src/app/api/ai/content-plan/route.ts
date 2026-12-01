import {NextRequest,NextResponse} from "next/server";
import {supabaseServer} from "@/lib/supabase/server";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 try{
  const sb=await supabaseServer();const {data:{user}}=await sb.auth.getUser();
  if(!user)return NextResponse.json({error:"Faça login para continuar."},{status:401});
  const body=await req.json();const clientId=String(body.clientId||"");
  if(!clientId)return NextResponse.json({error:"Selecione um cliente."},{status:400});
  const {data:membership}=await sb.from("organization_members").select("organization_id").eq("user_id",user.id).limit(1).maybeSingle();
  if(!membership)return NextResponse.json({error:"Workspace não encontrado."},{status:403});
  const orgId=membership.organization_id;
  const [client,briefings,notes,strategy,history]=await Promise.all([
   sb.from("clients").select("id,name,company_name,instagram_handle,website,notes").eq("id",clientId).eq("organization_id",orgId).single(),
   sb.from("client_briefings").select("title,questions,answers,completed_at").eq("client_id",clientId).eq("organization_id",orgId).eq("status","completed").order("completed_at",{ascending:false}),
   sb.from("client_briefing_notes").select("title,content,source_type").eq("client_id",clientId).eq("organization_id",orgId).order("created_at",{ascending:false}),
   sb.from("client_strategies").select("positioning,objectives,audience,tone_of_voice,brand_guidelines,competitors,pillars,strategy_document").eq("client_id",clientId).eq("organization_id",orgId).maybeSingle(),
   sb.from("content_items").select("title,format,scheduled_at").eq("client_id",clientId).eq("organization_id",orgId).order("created_at",{ascending:false}).limit(40)
  ]);
  if(client.error||!client.data)return NextResponse.json({error:"Cliente não encontrado."},{status:404});
  const key=process.env.OPENAI_API_KEY;if(!key)return NextResponse.json({error:"Falta configurar OPENAI_API_KEY nas variáveis de ambiente da Vercel."},{status:503});
  const requested=body.requested||{};const context={client:client.data,briefings:briefings.data||[],notes:notes.data||[],strategy:strategy.data||{},recent_content:history.data||[],requested};
  const prompt="Crie um planejamento editorial para redes sociais em português brasileiro, baseado nos dados reais abaixo. Gere exatamente a quantidade solicitada por formato. Cada item deve ter: format (reel, post, carousel ou story), title, objective, hook, script (roteiro/estrutura detalhada), caption (legenda completa), cta, pillar e visual_direction. Não invente informações do negócio. Diferencie ideias e evite repetir conteúdos recentes. Se faltarem dados, use abordagens seguras e registre observações em notes. Retorne JSON {items:[...], strategic_note:string, notes:[string]}. CONTEXTO: "+JSON.stringify(context);
  const response=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.OPENAI_MODEL||"gpt-4o-mini",response_format:{type:"json_object"},temperature:0.7,messages:[{role:"system",content:"Você é diretora de estratégia e conteúdo de uma agência de marketing digital brasileira. Crie conteúdo original, específico e pronto para revisão humana."},{role:"user",content:prompt}]})});
  if(!response.ok)return NextResponse.json({error:"Erro ao consultar a IA: "+(await response.text()).slice(0,300)},{status:502});
  const result=await response.json();const parsed=JSON.parse(result.choices?.[0]?.message?.content||"{}");
  const expected=Object.values(requested.counts||{}).reduce((a:any,b:any)=>a+Number(b||0),0);
  if(!Array.isArray(parsed.items)||parsed.items.length!==expected)return NextResponse.json({error:"A IA não gerou a quantidade exata de conteúdos. Tente novamente."},{status:502});
  return NextResponse.json({plan:parsed,client:client.data});
 }catch(e:any){console.error("AI content planning:",e);return NextResponse.json({error:e.message||"Não foi possível gerar o planejamento."},{status:500});}
}
