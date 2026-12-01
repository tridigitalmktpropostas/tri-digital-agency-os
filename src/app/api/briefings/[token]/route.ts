import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
export const runtime = "nodejs";
type Question={id:string;label:string;type:string;required?:boolean};
export async function GET(_request:NextRequest,context:{params:Promise<{token:string}>}){
 try{
  const {token}=await context.params;
  if(!/^[a-f0-9]{24,64}$/i.test(token))return NextResponse.json({error:"Link de briefing inválido."},{status:404});
  const admin=supabaseAdmin();
  const {data:briefing,error}=await admin.from("client_briefings").select("id,title,status,questions,answers,completed_at,client_id").eq("public_token",token).maybeSingle();
  if(error||!briefing||!["sent","completed"].includes(briefing.status))return NextResponse.json({error:"Este briefing não foi encontrado ou não está mais disponível."},{status:404});
  const {data:client}=await admin.from("clients").select("name,logo_url").eq("id",briefing.client_id).maybeSingle();
  return NextResponse.json({briefing:{id:briefing.id,title:briefing.title,status:briefing.status,questions:briefing.questions||[],completed_at:briefing.completed_at},client});
 }catch(error){console.error("Briefing public GET:",error);return NextResponse.json({error:"Não foi possível carregar o briefing."},{status:500});}
}
export async function POST(request:NextRequest,context:{params:Promise<{token:string}>}){
 try{
  const {token}=await context.params;
  if(!/^[a-f0-9]{24,64}$/i.test(token))return NextResponse.json({error:"Link de briefing inválido."},{status:404});
  const body=await request.json();
  const answers=body?.answers;
  if(!answers||typeof answers!=="object"||Array.isArray(answers))return NextResponse.json({error:"Respostas inválidas."},{status:400});
  const admin=supabaseAdmin();
  const {data:briefing,error}=await admin.from("client_briefings").select("id,status,questions").eq("public_token",token).maybeSingle();
  if(error||!briefing)return NextResponse.json({error:"Este briefing não foi encontrado."},{status:404});
  if(briefing.status==="completed")return NextResponse.json({error:"Este briefing já foi respondido."},{status:409});
  if(briefing.status!=="sent")return NextResponse.json({error:"Este briefing ainda não foi enviado pelo atendimento."},{status:409});
  const questions=(Array.isArray(briefing.questions)?briefing.questions:[]) as Question[];
  const clean:Record<string,unknown>={};
  for(const q of questions){
   const value=answers[q.id];
   const empty=value===undefined||value===null||value===""||(Array.isArray(value)&&value.length===0);
   if(q.required&&empty)return NextResponse.json({error:"Responda à pergunta: "+q.label},{status:400});
   if(!empty)clean[q.id]=value;
  }
  const {error:updateError}=await admin.from("client_briefings").update({answers:clean,status:"completed",completed_at:new Date().toISOString()}).eq("id",briefing.id);
  if(updateError)throw updateError;
  return NextResponse.json({ok:true});
 }catch(error){console.error("Briefing public POST:",error);return NextResponse.json({error:"Não foi possível salvar as respostas."},{status:500});}
}
