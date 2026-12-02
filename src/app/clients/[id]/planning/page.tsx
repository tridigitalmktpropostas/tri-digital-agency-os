"use client";
import Link from "next/link";
import {useParams} from "next/navigation";
import {useEffect,useMemo,useState} from "react";
import {supabaseBrowser} from "@/lib/supabase/client";
import {useWorkspace} from "@/components/workspace-provider";
import {ArrowLeft,BrainCircuit,CalendarDays,CheckCircle2,LoaderCircle,Sparkles,MessageCircle,Send,Trash2} from "lucide-react";
type Idea={format:string;title:string;objective:string;hook:string;script:string;caption:string;cta:string;pillar:string;visual_direction:string;scheduled_at?:string;review?:"pending"|"approved"|"rejected";dialogue?:string[];instruction?:string;refining?:boolean};
const labels:any={reel:"Reels",post:"Posts",carousel:"Carrosséis",story:"Stories"};
const formatList=["reel","post","carousel","story"];
function localDate(d:Date){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
export default function AIPlanningPage(){
 const {id}=useParams<{id:string}>();const {organization,user}=useWorkspace();
 const [client,setClient]=useState<any>(null),[briefings,setBriefings]=useState<any[]>([]),[notes,setNotes]=useState<any[]>([]);
 const [counts,setCounts]=useState({reel:4,post:4,carousel:2});const [start,setStart]=useState(localDate(new Date()));const [end,setEnd]=useState(localDate(new Date(Date.now()+29*86400000)));
 const weekdayOptions=[{value:1,label:"Seg"},{value:2,label:"Ter"},{value:3,label:"Qua"},{value:4,label:"Qui"},{value:5,label:"Sex"},{value:6,label:"Sáb"},{value:0,label:"Dom"}];
 const [publishDays,setPublishDays]=useState<number[]>([1,2,3,4,5]),[storyWeekdays,setStoryWeekdays]=useState<number[]>([1,2,3,4,5]),[storiesPerDay,setStoriesPerDay]=useState(3);
 const [feedTime,setFeedTime]=useState("18:00"),[storyTime,setStoryTime]=useState("09:00");
 const [plan,setPlan]=useState<Idea[]>([]),[strategicNote,setStrategicNote]=useState(""),[notesAI,setNotesAI]=useState<string[]>([]),[strategicInstructions,setStrategicInstructions]=useState("");
 const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[stage,setStage]=useState<"feed"|"stories">("feed"),[storiesGenerated,setStoriesGenerated]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const [chatOpen,setChatOpen]=useState(false),[chatMessages,setChatMessages]=useState<{role:"user"|"assistant";content:string}[]>([]),[chatInput,setChatInput]=useState(""),[chatBusy,setChatBusy]=useState(false),[chatError,setChatError]=useState(""),[convertBusy,setConvertBusy]=useState(false);
 useEffect(()=>{if(!organization||!id)return;(async()=>{const sb=supabaseBrowser();const [c,b,n]=await Promise.all([
  sb.from("clients").select("id,name,company_name,instagram_handle,website,notes").eq("id",id).eq("organization_id",organization.id).single(),
  sb.from("client_briefings").select("title,questions,answers,completed_at,status").eq("client_id",id).eq("organization_id",organization.id).eq("status","completed").order("completed_at",{ascending:false}),
  sb.from("client_briefing_notes").select("title,content").eq("client_id",id).eq("organization_id",organization.id).order("created_at",{ascending:false})
 ]);if(c.error)setError(c.error.message);else setClient(c.data);setBriefings(b.data||[]);setNotes(n.data||[]);})();},[organization?.id,id]);
 const days=useMemo(()=>{const a=new Date(start+"T12:00:00"),b=new Date(end+"T12:00:00");return Math.max(1,Math.floor((b.getTime()-a.getTime())/86400000)+1);},[start,end]);
 const countDays=(selected:number[])=>{let n=0;for(let d=new Date(start+"T12:00:00");d<=new Date(end+"T12:00:00");d.setDate(d.getDate()+1))if(selected.includes(d.getDay()))n++;return n;};
 const storyCount=countDays(storyWeekdays)*storiesPerDay;
 const total=counts.reel+counts.post+counts.carousel+storyCount;
 async function generate(nextStage:"feed"|"stories"=stage){
  if(nextStage==="feed"&&(counts.reel+counts.post+counts.carousel)>0&&publishDays.length===0){setError("Selecione pelo menos um dia da semana para as publicações do feed.");return;}
  if(nextStage==="stories"&&storyCount>0&&storyWeekdays.length===0){setError("Selecione pelo menos um dia da semana para os Stories.");return;}
  setStage(nextStage);setLoading(true);setError("");setSuccess("");if(nextStage==="feed"){setPlan([]);setStoriesGenerated(false);}
  try{
   const requested={counts:nextStage==="feed"?{...counts,story:0}:{reel:0,post:0,carousel:0,story:storyCount},period:{start,end,days},daysOfWeek:publishDays,stories:{daysOfWeek:storyWeekdays,perDay:storiesPerDay,time:storyTime},feedTime,strategic_instructions:strategicInstructions,stage:nextStage};
   const res=await fetch("/api/ai/content-plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId:id,requested})});
   const data=await res.json();if(!res.ok)throw new Error(data.error||"Não foi possível gerar.");
   const ideas:Idea[]=data.plan.items;
   const from=new Date(start+"T12:00:00"),to=new Date(end+"T12:00:00");
   const eligible:Date[]=[];for(let d=new Date(from);d<=to;d.setDate(d.getDate()+1)){if(publishDays.includes(d.getDay()))eligible.push(new Date(d));}
   let feedIndex=0,storyIndex=0;
   const storyDates:Date[]=[];for(let d=new Date(from);d<=to;d.setDate(d.getDate()+1)){if(storyWeekdays.includes(d.getDay()))storyDates.push(new Date(d));}
   const scheduled=ideas.map((idea,i)=>{
    let d:Date;let time:string;
    if(idea.format==="story"){d=storyDates[Math.floor(storyIndex/storiesPerDay)%Math.max(1,storyDates.length)]||from;time=storyTime;storyIndex++;}
    else{d=eligible[feedIndex%Math.max(1,eligible.length)]||from;time=feedTime;feedIndex++;}
    const [h,m]=time.split(":").map(Number);d.setHours(h,m,0,0);
    return {...idea,scheduled_at:d.toISOString(),review:"pending" as const,dialogue:[]};
   });
   if(nextStage==="feed"){setPlan(scheduled);setStoriesGenerated(false);}else{setPlan(old=>[...old,...scheduled]);setStoriesGenerated(true);}setStrategicNote(data.plan.strategic_note||"");setNotesAI(old=>[...old,...(data.plan.notes||[])]);
  }catch(e:any){setError(e.message||"Erro ao gerar planejamento.");}finally{setLoading(false);}
 }
 async function saveToCalendar(items:Idea[]=plan){
  if(!organization||!user||!items.length)return;setSaving(true);setError("");setSuccess("");
  const sb=supabaseBrowser();
  const rows=items.map((p,i)=>({organization_id:organization.id,client_id:id,title:p.title,objective:p.objective,format:p.format,social_network:"instagram",workflow:"flow",status:"in_review",caption:p.caption,hashtags:[],scheduled_at:p.scheduled_at,metadata:{ai_generated:true,script:p.script,hook:p.hook,cta:p.cta,pillar:p.pillar,visual_direction:p.visual_direction,ai_strategic_note:strategicNote,ai_strategic_instructions:strategicInstructions,objective:p.objective},created_by:user.id,sort_order:i}));
  const {data,error:insertError}=await sb.from("content_items").insert(rows).select("id");
  if(insertError){setError(insertError.message);setSaving(false);return;}
  const steps=(data||[]).flatMap((row:any,i:number)=>{const p=items[i];return [["theme",p.title],["script",p.script],["media",p.visual_direction],["caption",p.caption]].map(([key,body],j)=>({organization_id:organization.id,content_id:row.id,step_key:key,title:["Tema","Roteiro","Mídia","Legenda"][j],body,status:"pending",sort_order:j}));});
  const {error:stepError}=await sb.from("content_workflow_steps").insert(steps);
  if(stepError)setError("Os conteúdos foram criados, mas houve falha ao criar etapas: "+stepError.message);
  else{setSuccess(items.length+" conteúdo(s) adicionado(s) ao calendário como “Em aprovação”.");setPlan(current=>current.filter(p=>!items.includes(p)));}
  setSaving(false);
 }
 async function sendChat(e?:React.FormEvent){
  e?.preventDefault();const text=chatInput.trim();if(!text||chatBusy)return;
  const next=[...chatMessages,{role:"user" as const,content:text}];setChatMessages(next);setChatInput("");setChatBusy(true);setChatError("");
  try{const res=await fetch("/api/ai/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId:id,messages:next})});const data=await res.json();if(!res.ok)throw new Error(data.error||"Não foi possível enviar a mensagem.");setChatMessages(old=>[...old,{role:"assistant",content:data.message}]);}
  catch(err:any){setChatError(err.message||"Falha ao conversar com o Gemini.");setChatMessages(old=>old.slice(0,-1));setChatInput(text);}
  finally{setChatBusy(false);}
 }
 async function convertChatToPlan(){
  if(!chatMessages.length||convertBusy)return;setConvertBusy(true);setChatError("");
  try{
   const res=await fetch("/api/ai/chat/to-plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId:id,messages:chatMessages})});
   const data=await res.json();if(!res.ok)throw new Error(data.error||"Não foi possível transformar a conversa.");
   if(!data.items?.length)throw new Error(data.message||"Não encontrei conteúdos concretos nessa conversa. Peça ao Gemini para organizar as ideias em publicações antes de tentar novamente.");
   const from=new Date(start+"T12:00:00"),to=new Date(end+"T12:00:00");const eligible:Date[]=[];
   for(let d=new Date(from);d<=to;d.setDate(d.getDate()+1)){if(!publishDays.length||publishDays.includes(d.getDay()))eligible.push(new Date(d));}
   const imported=data.items.map((p:any,i:number)=>{const d=new Date(eligible[i%Math.max(1,eligible.length)]||from);const time=p.format==="story"?storyTime:feedTime;const [h,m]=time.split(":").map(Number);d.setHours(h,m,0,0);return {...p,scheduled_at:d.toISOString(),review:"pending" as const,dialogue:[]};});
   setPlan(old=>[...old,...imported]);setStrategicNote("Conteúdos extraídos da conversa com Gemini. Revise as datas e os detalhes antes de adicionar ao calendário.");setChatOpen(false);setSuccess(imported.length+" conteúdo(s) trazido(s) do chat para a prévia do planejamento.");
  }catch(e:any){setChatError(e.message||"Falha ao transformar a conversa.");}finally{setConvertBusy(false);}
 }
 async function updateReview(index:number,review:"approved"|"rejected"){setPlan(current=>current.map((p,i)=>i===index?{...p,review}:p));}
 async function regenerateIdea(index:number){
  const idea=plan[index];if(!idea||!idea.instruction?.trim())return;
  const instruction=idea.instruction.trim();setPlan(current=>current.map((p,i)=>i===index?{...p,refining:true}:p));setError("");
  try{
   const res=await fetch("/api/ai/content-plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId:id,mode:"revise",currentContent:idea,instruction})});
   const data=await res.json();if(!res.ok)throw new Error(data.error||"Não foi possível refazer este conteúdo.");
   const revised=data.plan.items?.[0];if(!revised)throw new Error("A IA não retornou uma nova versão.");
   setPlan(current=>current.map((p,i)=>i===index?{...p,...revised,scheduled_at:p.scheduled_at,review:"pending",dialogue:[...(p.dialogue||[]),"Você: "+instruction,"IA: Nova versão gerada. Revise os campos atualizados."],instruction:"",refining:false}:p));
  }catch(e:any){setError(e.message||"Erro ao conversar com a IA.");setPlan(current=>current.map((p,i)=>i===index?{...p,refining:false}:p));}
 }
 return <div className="module-page">
  <div className="client-breadcrumb"><Link href={"/clients/"+id+"/calendar"}>Calendário editorial</Link><span>›</span><strong>Planejamento com IA</strong></div>
  <header className="page-head"><div><div className="eyebrow">Estratégia e produção</div><h1 className="heading"><BrainCircuit size={26} style={{verticalAlign:"-5px",marginRight:8}}/>Planejamento com IA</h1><p className="muted">{client?.name||"Cliente"} · A IA considera briefing respondido, informações complementares, estratégia e conteúdos recentes.</p></div><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="secondary" onClick={()=>setChatOpen(true)}><MessageCircle size={16}/> Chat com Gemini</button><Link className="secondary" href={"/clients/"+id+"/calendar"}><ArrowLeft size={15}/> Voltar ao calendário</Link></div></header>
  {error&&<p className="error">{error}</p>}{success&&<p className="status">{success} <Link href={"/clients/"+id+"/calendar"}>Ver calendário</Link></p>}
  <section className="module-panel" style={{marginBottom:18}}><div className="briefing-editor-head"><div><h3><Sparkles size={18} style={{verticalAlign:"-3px",marginRight:7}}/>Configurar planejamento</h3><p className="muted">Escolha o volume de cada formato e o período que a IA deve preencher.</p></div><span className="briefing-status completed">{briefings.length} briefing(s) · {notes.length} nota(s)</span></div>
   <div className="form-grid" style={{marginTop:16}}>
    <label className="wide">Direcionamento estratégico deste mês<textarea rows={4} value={strategicInstructions} onChange={e=>setStrategicInstructions(e.target.value)} placeholder="Ex.: neste mês queremos fortalecer autoridade, divulgar a nova unidade, priorizar vídeos com bastidores, evitar posts promocionais e trabalhar a campanha de matrículas..."/></label>
    <div className="wide"><b>Dias de publicação do feed</b><p className="muted">A IA vai distribuir os conteúdos somente nos dias selecionados.</p><div className="actions" style={{flexWrap:"wrap"}}>{weekdayOptions.map(d=><label key={d.value} className="option-row"><input type="checkbox" checked={publishDays.includes(d.value)} onChange={e=>setPublishDays(old=>e.target.checked?[...old,d.value]:old.filter(x=>x!==d.value))}/>{d.label}</label>)}</div></div>
    <label>Início do planejamento<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Fim do planejamento<input type="date" min={start} value={end} onChange={e=>setEnd(e.target.value)}/></label>
    {formatList.slice(0,3).map(f=><label key={f}>{labels[f]} no período<input type="number" min="0" max="60" value={(counts as any)[f]} onChange={e=>setCounts(old=>({...old,[f]:Math.max(0,Math.min(60,Number(e.target.value)||0))}))}/></label>)}
    <div className="wide" style={{border:"1px solid var(--border,#e5e7eb)",borderRadius:12,padding:15,display:"grid",gap:12}}>
     <h4 style={{margin:0}}>Stories</h4><b>Dias da semana para stories</b><div className="actions" style={{flexWrap:"wrap"}}>{weekdayOptions.map(d=><label key={d.value} className="option-row"><input type="checkbox" checked={storyWeekdays.includes(d.value)} onChange={e=>setStoryWeekdays(old=>e.target.checked?[...old,d.value]:old.filter(x=>x!==d.value))}/>{d.label}</label>)}</div>
     <label>Quantidade de stories por dia<input type="number" min="1" max="10" value={storiesPerDay} onChange={e=>setStoriesPerDay(Math.max(1,Math.min(10,Number(e.target.value)||1)))}/></label>
     <p className="muted" style={{margin:0}}>Estimativa: {storyCount} stories no período.</p>
    </div>
    <label>Horário padrão do feed<input type="time" value={feedTime} onChange={e=>setFeedTime(e.target.value)}/></label><label>Horário padrão dos stories<input type="time" value={storyTime} onChange={e=>setStoryTime(e.target.value)}/></label>
   </div>
   <div className="briefing-actions" style={{marginTop:16}}><button className="button" onClick={()=>generate("feed")} disabled={loading||counts.reel+counts.post+counts.carousel===0}>{loading&&stage==="feed"?<><LoaderCircle size={16}/> Criando conteúdos do feed...</>:<><Sparkles size={16}/> 1. Gerar conteúdos do feed · {counts.reel+counts.post+counts.carousel}</>}</button></div>
   {loading&&<div role="status" aria-live="polite" style={{marginTop:16,padding:16,border:"1px solid var(--border,#e5e7eb)",borderRadius:12}}><div style={{display:"flex",alignItems:"center",gap:10,fontWeight:600}}><LoaderCircle size={20} className="animate-spin"/>{stage==="feed"?"A IA está analisando a estratégia e criando os conteúdos do feed...":"A IA está criando os Stories com base no planejamento já gerado..."}</div><p className="muted" style={{margin:"8px 0 0"}}>Isso pode levar alguns instantes. Não feche esta página.</p><progress style={{width:"100%",marginTop:12}}/></div>}
   {!!plan.length&&!storiesGenerated&&<div className="briefing-completed-note" style={{marginTop:16,display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><span><CheckCircle2 size={17} style={{verticalAlign:"-3px",marginRight:6}}/>Conteúdos do feed gerados: {plan.length}. Agora você pode criar os Stories em uma segunda etapa.</span><button className="button" onClick={()=>generate("stories")} disabled={loading||storyCount===0}><Sparkles size={16}/> 2. Gerar Stories · {storyCount}</button></div>}
   {storiesGenerated&&<p className="status" style={{marginTop:14}}><CheckCircle2 size={17} style={{verticalAlign:"-3px",marginRight:6}}/>Feed e Stories gerados! Revise tudo abaixo e adicione ao calendário.</p>}
   {!briefings.length&&<p className="muted">Este cliente ainda não tem briefing respondido. A IA também considera as informações complementares e a estratégia cadastrada.</p>}
  </section>
  {!!plan.length&&<section className="module-panel"><div className="briefing-editor-head"><div><h3>Prévia do planejamento gerado</h3><p className="muted">{plan.length} conteúdos · {plan.filter(p=>p.review==="approved").length} aprovados · {plan.filter(p=>p.review==="rejected").length} para refazer · escolha individualmente o que vai para o calendário.</p></div><button className="button" onClick={()=>saveToCalendar(plan.filter(p=>p.review!=="rejected"))} disabled={saving||!plan.some(p=>p.review!=="rejected")}>{saving?"Salvando...":"Adicionar todos (exceto não aprovados)"}</button></div>
   {strategicNote&&<div className="briefing-completed-note"><CheckCircle2 size={17}/>{strategicNote}</div>}
   {notesAI.length>0&&<ul>{notesAI.map((n,i)=><li key={i}>{n}</li>)}</ul>}
   <div style={{display:"grid",gap:12,marginTop:14}}>{plan.map((p,i)=><article className="briefing-question" key={i} style={{border:p.review==="approved"?"1px solid #86d6ae":p.review==="rejected"?"1px solid #f0a4a4":"1px solid var(--border,#e5e7eb)",background:p.review==="approved"?"rgba(34,197,94,.045)":p.review==="rejected"?"rgba(239,68,68,.035)":"var(--panel, white)"}}>
    <div className="briefing-question-tools"><span>{labels[p.format]||p.format} · {new Date(p.scheduled_at!).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</span><span>{p.pillar}</span></div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><h4 style={{margin:"8px 0"}}>{p.title}</h4><span className="briefing-status" style={{background:p.review==="approved"?"#dcfce7":p.review==="rejected"?"#fee2e2":"#fff4d6",color:p.review==="approved"?"#166534":p.review==="rejected"?"#991b1b":"#946200",padding:"5px 10px",borderRadius:20,fontSize:12,fontWeight:700}}>{p.review==="approved"?"Aprovado":p.review==="rejected"?"Não aprovado · refazer":"Aguardando sua avaliação"}</span></div>
    <p><b>Objetivo:</b> {p.objective}</p><p><b>Gancho:</b> {p.hook}</p><p style={{whiteSpace:"pre-wrap"}}><b>Roteiro / estrutura:</b> {p.script}</p><p style={{whiteSpace:"pre-wrap"}}><b>Legenda:</b> {p.caption}</p><p><b>CTA:</b> {p.cta}</p><p><b>Direção visual:</b> {p.visual_direction}</p>
    <div className="briefing-actions" style={{marginTop:12}}>
      <button className="button" onClick={()=>updateReview(i,"approved")} disabled={p.refining}><CheckCircle2 size={15}/> Aprovar conteúdo</button>
      <button className="secondary" onClick={()=>{updateReview(i,"rejected");setPlan(current=>current.map((x,j)=>j===i?{...x,review:"rejected"}:x));}} disabled={p.refining}>Não aprovar / pedir nova versão</button>
      {p.review==="approved"&&<button className="secondary" onClick={()=>saveToCalendar([p])} disabled={saving}>Adicionar este ao calendário</button>}
    </div>
    {p.review==="rejected"&&<div style={{marginTop:14,padding:14,border:"1px solid var(--border,#e5e7eb)",borderRadius:12,background:"rgba(99,102,241,.035)"}}>
      <b><Sparkles size={16} style={{verticalAlign:"-3px",marginRight:6}}/>Converse com a IA sobre este conteúdo</b>
      {(p.dialogue||[]).map((line,j)=><p key={j} className="muted" style={{margin:"8px 0"}}>{line}</p>)}
      <textarea rows={3} value={p.instruction||""} onChange={e=>setPlan(current=>current.map((x,j)=>j===i?{...x,instruction:e.target.value}:x))} placeholder="Ex.: não gostei do gancho. Quero algo mais provocativo, com uma situação real do dia a dia e sem repetir a ideia anterior." style={{width:"100%",marginTop:8}}/>
      <button className="button" style={{marginTop:8}} onClick={()=>regenerateIdea(i)} disabled={p.refining||!p.instruction?.trim()}>{p.refining?<><LoaderCircle size={15}/> Gerando nova versão...</>:<><Sparkles size={15}/> Enviar para a IA e refazer só este</>}</button>
    </div>}
  </article>)}</div>
   <div className="briefing-actions"><button className="button" onClick={()=>saveToCalendar(plan.filter(p=>p.review==="approved"))} disabled={saving||!plan.some(p=>p.review==="approved")}>{saving?"Salvando...":`Adicionar ${plan.filter(p=>p.review==="approved").length} aprovado(s) ao calendário`}</button><button className="secondary" onClick={()=>setPlan([])}>Descartar prévia</button></div>
  </section>}
  {chatOpen&&<div role="dialog" aria-modal="true" aria-label="Chat com Gemini" style={{position:"fixed",inset:0,zIndex:1000,background:"rgba(8,12,24,.48)",display:"flex",justifyContent:"flex-end"}} onMouseDown={e=>{if(e.target===e.currentTarget)setChatOpen(false);}}>
   <section style={{width:"min(560px,100%)",height:"100%",background:"var(--panel, #fff)",display:"flex",flexDirection:"column",boxShadow:"-12px 0 40px rgba(0,0,0,.18)"}}>
    <header style={{padding:"18px 20px",borderBottom:"1px solid var(--border,#e5e7eb)",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}>
     <div style={{display:"flex",alignItems:"center",gap:10}}><span style={{width:38,height:38,borderRadius:12,display:"grid",placeItems:"center",background:"rgba(99,102,241,.12)",color:"var(--primary,#6257d9)"}}><BrainCircuit size={21}/></span><div><b>Gemini</b><div className="muted" style={{fontSize:12}}>Conversa livre · {client?.name||"Tri Digital"}</div></div></div>
     <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="button" onClick={convertChatToPlan} disabled={!chatMessages.length||convertBusy||chatBusy}>{convertBusy?<><LoaderCircle size={15}/> Organizando...</>:<><CalendarDays size={15}/> Levar para planejamento</>}</button><button className="secondary" title="Nova conversa" onClick={()=>{setChatMessages([]);setChatError("");setChatInput("");}}><Trash2 size={15}/> Limpar</button><button className="secondary" aria-label="Fechar chat" onClick={()=>setChatOpen(false)}>×</button></div>
    </header>
    <div style={{flex:1,overflowY:"auto",padding:18,display:"flex",flexDirection:"column",gap:14}}>
     {chatMessages.length===0&&<div style={{margin:"auto",textAlign:"center",maxWidth:340}}><BrainCircuit size={34} style={{color:"var(--primary,#6257d9)",marginBottom:12}}/><h3 style={{margin:"0 0 8px"}}>Converse com o Gemini</h3><p className="muted">Comece uma conversa do zero. Pergunte, explore ideias ou desenvolva qualquer assunto no seu próprio ritmo.</p></div>}
     {chatMessages.map((m,i)=><div key={i} style={{alignSelf:m.role==="user"?"flex-end":"stretch",maxWidth:m.role==="user"?"88%":"100%",padding:"12px 14px",borderRadius:14,background:m.role==="user"?"var(--primary,#6257d9)":"var(--surface,rgba(127,127,127,.09))",color:m.role==="user"?"white":"inherit",whiteSpace:"pre-wrap",lineHeight:1.55}}>{m.content}</div>)}
     {chatBusy&&<div className="muted" style={{display:"flex",alignItems:"center",gap:8}}><LoaderCircle size={16} className="animate-spin"/> Gemini está respondendo...</div>}
     {chatError&&<p className="error">{chatError}</p>}
    </div>
    <form onSubmit={sendChat} style={{padding:14,borderTop:"1px solid var(--border,#e5e7eb)",display:"flex",gap:8,alignItems:"flex-end"}}>
     <textarea value={chatInput} onChange={e=>setChatInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendChat();}}} placeholder="Envie uma mensagem ao Gemini..." rows={2} style={{flex:1,resize:"none",minHeight:54,maxHeight:140}}/>
     <button className="button" type="submit" disabled={!chatInput.trim()||chatBusy} aria-label="Enviar mensagem" style={{height:48,minWidth:48}}>{chatBusy?<LoaderCircle size={17}/>:<Send size={17}/>}</button>
    </form>
    <div className="muted" style={{fontSize:11,textAlign:"center",padding:"0 12px 10px"}}>Enter para enviar · Shift + Enter para pular linha</div>
   </section>
  </div>}
 </div>;
}
