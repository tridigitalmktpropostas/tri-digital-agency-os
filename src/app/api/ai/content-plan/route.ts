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
  const requested=body.requested||{};const revise=body.mode==="revise";const context={client:client.data,briefings:briefings.data||[],notes:notes.data||[],strategy:strategy.data||{},recent_content:history.data||[],requested,content_to_revise:revise?body.currentContent:null,revision_instruction:revise?String(body.instruction||""):""};
  if(revise&&!String(body.instruction||"").trim())return NextResponse.json({error:"Escreva o que deseja alterar neste conteúdo."},{status:400});
  const countBreakdown=Object.entries(requested.counts||{}).map(([format,count])=>format+": "+Number(count||0)).join("; ");
  const prompt=revise?"Revise SOMENTE o conteúdo selecionado, preservando seu formato e sua data. Siga a instrução do usuário e mantenha inalterados os demais aspectos que não foram pedidos. Use o contexto da marca e retorne JSON {items:[um único conteúdo], strategic_note:string, notes:[]}. Cada item deve conter format,title,objective,hook,script,caption,cta,pillar,visual_direction. Não invente fatos. CONTEXTO: "+JSON.stringify(context):"Crie um planejamento editorial para redes sociais em português brasileiro, baseado nos dados reais abaixo. A QUANTIDADE É OBRIGATÓRIA: gere exatamente estes números, sem acrescentar nem retirar nenhum: "+countBreakdown+". A soma total precisa ser "+Object.values(requested.counts||{}).reduce((a:any,b:any)=>a+Number(b||0),0)+" itens. Confira a contagem antes de responder. O campo format deve corresponder exatamente ao formato solicitado (reel, post, carousel ou story). Respeite rigorosamente os dias da semana selecionados em daysOfWeek e stories.daysOfWeek; não agende publicações fora deles. Incorpore strategic_instructions como direcionamento prioritário da estratégia deste mês, sem ignorar o posicionamento e o briefing da marca. Cada item deve ter: format, title, objective, hook, script (roteiro/estrutura detalhada), caption (legenda completa), cta, pillar e visual_direction. Não invente informações do negócio. Diferencie ideias e evite repetir conteúdos recentes. Se faltarem dados, use abordagens seguras e registre observações em notes. Retorne JSON {items:[...], strategic_note:string, notes:[string]}. CONTEXTO: "+JSON.stringify(context);
  const response=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.OPENAI_MODEL||"gpt-6.2-astra",max_completion_tokens:24000,reasoning_effort:"high",response_format:{type:"json_object"},messages:[{role:"system",content:"Você é diretora de estratégia e conteúdo de uma agência de marketing digital brasileira. Crie conteúdo original, específico e pronto para revisão humana."},{role:"user",content:prompt}]})});
  if(!response.ok)return NextResponse.json({error:"Erro ao consultar a IA: "+(await response.text()).slice(0,300)},{status:502});
  const result=await response.json();const parsed=JSON.parse(result.choices?.[0]?.message?.content||"{}");
  const expected=revise?1:Object.values(requested.counts||{}).reduce((a:any,b:any)=>a+Number(b||0),0);
  if(!Array.isArray(parsed.items)||parsed.items.length!==expected){const received=Array.isArray(parsed.items)?parsed.items.length:0;return NextResponse.json({error:revise?"A IA não conseguiu revisar este conteúdo. Tente novamente.":`A IA retornou ${received} de ${expected} conteúdos. Reduza a quantidade de Stories por dia ou tente gerar novamente.`},{status:502});}
  return NextResponse.json({plan:parsed,client:client.data});
 }catch(e:any){console.error("AI content planning:",e);return NextResponse.json({error:e.message||"Não foi possível gerar o planejamento."},{status:500});}
}
