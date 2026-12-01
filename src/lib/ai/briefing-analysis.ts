export async function analyzeClientBriefing(input:{clientName:string;briefings:any[];notes:any[];strategy?:any}) {
 const key=process.env.OPENAI_API_KEY;
 if(!key) throw new Error("A IA ainda não está configurada. Adicione OPENAI_API_KEY nas variáveis da Vercel.");
 const context=[
  "CLIENTE: "+input.clientName,
  "BRIEFINGS RESPONDIDOS:\n"+input.briefings.map(b=>{const qs=Array.isArray(b.questions)?b.questions:[];return b.title+"\n"+qs.map((q:any)=>{const v=b.answers?.[q.id];return v==null?"":q.label+": "+(Array.isArray(v)?v.join(", "):String(v));}).filter(Boolean).join("\n");}).join("\n\n"),
  "INFORMAÇÕES COMPLEMENTARES:\n"+input.notes.map(n=>n.title+": "+n.content).join("\n\n"),
  "ESTRATÉGIA ATUAL:\n"+JSON.stringify(input.strategy??{})
 ].join("\n\n");
 const response=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.OPENAI_MODEL||"gpt-4o-mini",response_format:{type:"json_object"},temperature:0.55,messages:[{role:"system",content:"Você é estrategista sênior de uma agência brasileira de marketing digital. Analise somente as informações fornecidas. Não invente fatos; sinalize lacunas. Responda em português brasileiro, de forma prática e estratégica. Retorne JSON com: resumo (string), diagnostico (string), pontos_fortes (array strings), oportunidades (array strings), posicionamento_sugerido (string), pilares_de_conteudo (array strings), direcionamento (array strings), informacoes_faltantes (array strings)."},{"role":"user",content:context}]})});
 if(!response.ok) throw new Error("Falha na IA: "+(await response.text()).slice(0,500));
 const data=await response.json();const raw=data.choices?.[0]?.message?.content;
 if(!raw)throw new Error("A IA não retornou uma análise.");
 return JSON.parse(raw);
}
