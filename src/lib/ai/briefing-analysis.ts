import {generateWithGemini} from "@/lib/ai/gemini";
export async function analyzeClientBriefing(input:{clientName:string;briefings:any[];notes:any[];strategy?:any}) {
 const context=[
  "CLIENTE: "+input.clientName,
  "BRIEFINGS RESPONDIDOS:\\n"+input.briefings.map(b=>{const qs=Array.isArray(b.questions)?b.questions:[];return b.title+"\\n"+qs.map((q:any)=>{const v=b.answers?.[q.id];return v==null?"":q.label+": "+(Array.isArray(v)?v.join(", "):String(v));}).filter(Boolean).join("\\n");}).join("\\n\\n"),
  "INFORMAÇÕES COMPLEMENTARES:\\n"+input.notes.map(n=>n.title+": "+n.content).join("\\n\\n"),
  "ESTRATÉGIA ATUAL:\\n"+JSON.stringify(input.strategy??{})
 ].join("\\n\\n");
 const raw=await generateWithGemini({system:"Você é estrategista sênior de uma agência brasileira de marketing digital. Analise somente as informações fornecidas. Não invente fatos; sinalize lacunas. Responda em português brasileiro, de forma prática e estratégica. Retorne JSON com: resumo (string), diagnostico (string), pontos_fortes (array strings), oportunidades (array strings), posicionamento_sugerido (string), pilares_de_conteudo (array strings), direcionamento (array strings), informacoes_faltantes (array strings).",prompt:context,json:true,temperature:0.55,maxOutputTokens:8192});
 try{return JSON.parse(raw.replace(/^\`\`\`(?:json)?\\s*/i,"").replace(/\\s*\`\`\`$/,""));}catch{throw new Error("O Gemini retornou uma análise fora do formato JSON.");}
}
