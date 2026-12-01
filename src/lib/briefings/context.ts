export type BriefingQuestion = { id:string; label:string; type?:string };
export type CompletedBriefing = { title:string; questions:BriefingQuestion[]; answers:Record<string,unknown>; completed_at?:string|null };

// Reusable, client-scoped source context for future AI planning and content-generation prompts.
export function formatBriefingsForAI(briefings:CompletedBriefing[]):string {
 return briefings.filter(b=>b&&Array.isArray(b.questions)).map(briefing=>{
  const lines=briefing.questions.map(q=>{
   const value=briefing.answers?.[q.id];
   const answer=Array.isArray(value)?value.join(", "):typeof value==="string"?value: value==null?"Não informado":JSON.stringify(value);
   return answer==="Não informado"?"":`- ${q.label}: ${answer}`;
  }).filter(Boolean);
  return lines.length?`BRIEFING: ${briefing.title}\n${lines.join("\n")}`:"";
 }).filter(Boolean).join("\n\n");
}
