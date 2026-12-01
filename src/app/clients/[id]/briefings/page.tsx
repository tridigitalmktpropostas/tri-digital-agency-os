"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useWorkspace } from "@/components/workspace-provider";
import { Plus, Trash2, Copy, Send, ArrowUp, ArrowDown, Eye, CheckCircle2, Clock3, FileEdit, ExternalLink } from "lucide-react";

type QuestionType = "text" | "textarea" | "select" | "multiselect" | "yesno" | "url" | "date";
type Question = { id:string; label:string; type:QuestionType; required:boolean; options?:string[]; help?:string };
type Briefing = { id:string; title:string; status:string; public_token:string; questions:Question[]; answers:Record<string,any>; sent_at:string|null; completed_at:string|null; created_at:string };

const starter:Question[] = [
 {id:"brand_story",label:"Conte um pouco sobre a história da marca e como ela surgiu.",type:"textarea",required:true,help:"Origem, trajetória e momentos importantes."},
 {id:"products_services",label:"Quais são os principais produtos ou serviços oferecidos?",type:"textarea",required:true},
 {id:"differentials",label:"O que diferencia a marca dos concorrentes?",type:"textarea",required:true},
 {id:"audience",label:"Quem é o público que vocês desejam alcançar?",type:"textarea",required:true,help:"Faixa etária, localização, interesses, dores e desejos."},
 {id:"goals",label:"Quais são os principais objetivos com as redes sociais?",type:"multiselect",required:true,options:["Aumentar vendas","Atrair novos clientes","Fortalecer a marca","Aumentar reconhecimento","Gerar autoridade","Criar comunidade","Divulgar produtos/serviços","Aumentar visitas à loja/site"]},
 {id:"tone",label:"Como a marca deve se comunicar?",type:"multiselect",required:true,options:["Descontraída","Sofisticada","Acolhedora","Didática","Técnica","Divertida","Inspiradora","Institucional"]},
 {id:"avoid",label:"Existe algum assunto, abordagem ou palavra que devemos evitar?",type:"textarea",required:false},
 {id:"competitors",label:"Quais marcas ou perfis vocês consideram concorrentes ou referências?",type:"textarea",required:false},
 {id:"references",label:"Compartilhe perfis, marcas ou conteúdos que vocês gostam como referência.",type:"textarea",required:false},
 {id:"priority",label:"Qual produto, serviço ou campanha precisa de mais destaque neste momento?",type:"textarea",required:false},
 {id:"dates",label:"Há datas, eventos ou novidades importantes nos próximos meses?",type:"textarea",required:false},
 {id:"extra",label:"Tem mais alguma informação que considera importante para nossa estratégia?",type:"textarea",required:false}
];

export default function ClientBriefingsPage(){
 const {id}=useParams<{id:string}>();
 const {organization}=useWorkspace();
 const [client,setClient]=useState<any>(null);
 const [rows,setRows]=useState<Briefing[]>([]);
 const [selected,setSelected]=useState<Briefing|null>(null);
 const [title,setTitle]=useState("Briefing estratégico");
 const [questions,setQuestions]=useState<Question[]>(starter);
 const [answersOpen,setAnswersOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [newLabel,setNewLabel]=useState("");
 const [newType,setNewType]=useState<QuestionType>("textarea");

 async function load(){
  if(!organization||!id)return;
  const sb=supabaseBrowser();
  const [c,b]=await Promise.all([
   sb.from("clients").select("id,name,logo_url").eq("id",id).eq("organization_id",organization.id).single(),
   sb.from("client_briefings").select("*").eq("client_id",id).eq("organization_id",organization.id).order("created_at",{ascending:false})
  ]);
  if(c.error){setError(c.error.message);return;}
  setClient(c.data);
  if(b.error){setError(b.error.message);return;}
  setRows((b.data||[]) as Briefing[]);
 }
 useEffect(()=>{load();},[organization?.id,id]);

 const publicUrl=useMemo(()=>selected?.public_token&&typeof window!=="undefined"?window.location.origin+"/briefing/"+selected.public_token:"",[selected?.public_token]);
 function edit(row:Briefing){
  setSelected(row);setTitle(row.title);setQuestions(Array.isArray(row.questions)?row.questions:[]);setAnswersOpen(false);setNotice("");setError("");
 }
 function fresh(){
  setSelected(null);setTitle("Briefing estratégico");setQuestions(starter.map(q=>({...q,options:q.options?[...q.options]:undefined})));setAnswersOpen(false);setNotice("");setError("");
 }
 function addQuestion(){
  if(!newLabel.trim())return;
  setQuestions(old=>[...old,{id:crypto.randomUUID(),label:newLabel.trim(),type:newType,required:false,options:["select","multiselect"].includes(newType)?["Opção 1","Opção 2"]:undefined}]);
  setNewLabel("");
 }
 function updateQuestion(index:number,patch:Partial<Question>){
  setQuestions(old=>old.map((q,i)=>i===index?{...q,...patch}:q));
 }
 function moveQuestion(index:number,delta:number){
  setQuestions(old=>{const next=[...old],target=index+delta;if(target<0||target>=next.length)return old;[next[index],next[target]]=[next[target],next[index]];return next;});
 }
 async function save(status:"draft"|"sent"= "draft"){
  if(!organization||!id)return;
  if(!title.trim()){setError("Dê um título ao briefing.");return;}
  if(!questions.length){setError("Adicione pelo menos uma pergunta.");return;}
  if(questions.some(q=>!q.label.trim())){setError("Preencha o texto de todas as perguntas.");return;}
  setBusy(true);setError("");setNotice("");
  const sb=supabaseBrowser();
  const payload:any={organization_id:organization.id,client_id:id,title:title.trim(),questions,status};
  if(status==="sent")payload.sent_at=new Date().toISOString();
  const result=selected
   ? await sb.from("client_briefings").update(payload).eq("id",selected.id).eq("organization_id",organization.id).select("*").single()
   : await sb.from("client_briefings").insert(payload).select("*").single();
  if(result.error){setError(result.error.message);setBusy(false);return;}
  const saved=result.data as Briefing;
  setSelected(saved);
  setNotice(status==="sent"?"Briefing enviado! Copie o link e compartilhe com o cliente.":"Briefing salvo como rascunho.");
  await load();
  setBusy(false);
 }
 async function copyLink(){
  if(!selected)return;
  const url=window.location.origin+"/briefing/"+selected.public_token;
  await navigator.clipboard.writeText(url);
  setNotice("Link copiado. Agora é só enviar ao cliente pelo WhatsApp ou e-mail.");
 }
 async function removeBriefing(){
  if(!selected||!organization)return;
  if(!confirm("Excluir este briefing e as respostas recebidas?"))return;
  setBusy(true);
  const {error}=await supabaseBrowser().from("client_briefings").delete().eq("id",selected.id).eq("organization_id",organization.id);
  if(error)setError(error.message);else{setNotice("Briefing excluído.");fresh();await load();}
  setBusy(false);
 }
 const statusLabel=(s:string)=>s==="completed"?"Respondido":s==="sent"?"Enviado":"Rascunho";
 return <div className="module-page">
  <div className="client-breadcrumb"><Link href="/clients">Clientes</Link><span>›</span><Link href={"/clients/"+id}>{client?.name||"Cliente"}</Link><span>›</span><strong>Briefings</strong></div>
  <header className="client-hero"><div className="client-brand">{client?.logo_url?<img className="client-module-logo" src={client.logo_url} alt=""/>:<div className="client-logo-wrap">{client?.name?.slice(0,2).toUpperCase()}</div>}<div><div className="client-name-line"><h1>{client?.name||"Cliente"}</h1></div><p>Briefings e informações estratégicas</p></div></div><Link className="secondary" href={"/clients/"+id}>Voltar ao perfil</Link></header>
  <nav className="client-profile-tabs">{[["Visão geral",""],["Serviços","services"],["Projetos","projects"],["Tarefas","production"],["Conteúdos","calendar"],["Redes sociais","social"],["Estratégia","strategy"],["Briefings","briefings"]].map(([label,key])=><Link key={key} className={key==="briefings"?"selected":""} href={key===""?"/clients/"+id:"/clients/"+id+"/"+key}>{label}</Link>)}</nav>
  <div className="module-top"><div><div className="eyebrow">Relacionamento / Coleta de informações</div><h1>Briefings</h1><p>Crie questionários personalizados e reúna as informações que orientam o trabalho estratégico.</p></div><button className="button" onClick={fresh}><Plus size={15}/> Novo briefing</button></div>
  {notice&&<p className="status" style={{padding:12,borderRadius:9}}>{notice}</p>}{error&&<p className="error">{error}</p>}
  <div className="briefing-layout">
   <aside className="module-panel briefing-list"><h3>Briefings deste cliente</h3>{rows.length===0?<p className="muted">Nenhum briefing criado ainda.</p>:rows.map(row=><button key={row.id} className={"briefing-list-item "+(selected?.id===row.id?"active":"")} onClick={()=>edit(row)}><span><b>{row.title}</b><small>{new Date(row.created_at).toLocaleDateString("pt-BR")}</small></span><em className={"briefing-status "+row.status}>{statusLabel(row.status)}</em></button>)}</aside>
   <section className="module-panel briefing-editor">
    <div className="briefing-editor-head"><div><h3>{selected?"Editar briefing":"Novo briefing"}</h3><p className="muted">Personalize as perguntas para este cliente.</p></div>{selected&&<button className="secondary" onClick={fresh}>Novo</button>}</div>
    <label>Título do briefing<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Ex.: Briefing estratégico inicial"/></label>
    {selected?.status==="completed"&&<div className="briefing-completed-note"><CheckCircle2 size={17}/> Cliente respondeu em {selected.completed_at?new Date(selected.completed_at).toLocaleString("pt-BR"):"data não informada"}</div>}
    <div className="briefing-question-list">{questions.map((q,i)=><article className="briefing-question" key={q.id}>
     <div className="briefing-question-tools"><span>PERGUNTA {String(i+1).padStart(2,"0")}</span><div><button type="button" title="Mover para cima" disabled={i===0} onClick={()=>moveQuestion(i,-1)}><ArrowUp size={14}/></button><button type="button" title="Mover para baixo" disabled={i===questions.length-1} onClick={()=>moveQuestion(i,1)}><ArrowDown size={14}/></button><button type="button" title="Remover pergunta" onClick={()=>setQuestions(old=>old.filter((_,n)=>n!==i))}><Trash2 size={14}/></button></div></div>
     <label>Enunciado<input value={q.label} onChange={e=>updateQuestion(i,{label:e.target.value})}/></label>
     <div className="briefing-question-meta"><label>Tipo de resposta<select value={q.type} onChange={e=>updateQuestion(i,{type:e.target.value as QuestionType,options:["select","multiselect"].includes(e.target.value)?(q.options?.length?q.options:["Opção 1","Opção 2"]):undefined})}><option value="text">Resposta curta</option><option value="textarea">Resposta longa</option><option value="select">Escolha uma opção</option><option value="multiselect">Múltipla escolha</option><option value="yesno">Sim ou não</option><option value="url">Link / URL</option><option value="date">Data</option></select></label><label className="briefing-required"><input type="checkbox" checked={q.required} onChange={e=>updateQuestion(i,{required:e.target.checked})}/> Obrigatória</label></div>
     {["select","multiselect"].includes(q.type)&&<label>Opções (uma por linha)<textarea rows={3} value={(q.options||[]).join("\n")} onChange={e=>updateQuestion(i,{options:e.target.value.split("\n").map(v=>v.trim()).filter(Boolean)})}/></label>}
     <label>Orientação para o cliente (opcional)<input value={q.help||""} onChange={e=>updateQuestion(i,{help:e.target.value})} placeholder="Ex.: Seja o mais específico possível."/></label>
    </article>)}</div>
    <div className="briefing-add-question"><h4><Plus size={16}/> Adicionar pergunta</h4><div className="briefing-add-row"><input value={newLabel} onChange={e=>setNewLabel(e.target.value)} placeholder="Digite a nova pergunta"/><select value={newType} onChange={e=>setNewType(e.target.value as QuestionType)}><option value="textarea">Resposta longa</option><option value="text">Resposta curta</option><option value="select">Escolha uma opção</option><option value="multiselect">Múltipla escolha</option><option value="yesno">Sim ou não</option><option value="url">Link / URL</option><option value="date">Data</option></select><button type="button" className="secondary" onClick={addQuestion}><Plus size={14}/> Adicionar</button></div></div>
    <div className="briefing-actions"><button className="secondary" disabled={busy} onClick={()=>save("draft")}><FileEdit size={15}/> Salvar rascunho</button><button className="button" disabled={busy} onClick={()=>save("sent")}><Send size={15}/> {busy?"Salvando...":"Salvar e preparar envio"}</button>{selected&&<button className="secondary danger-text" disabled={busy} onClick={removeBriefing}><Trash2 size={15}/> Excluir</button>}</div>
    {selected?.status!=="draft"&&selected&&<div className="briefing-share"><div><b>Link para o cliente</b><p className="muted">Compartilhe este endereço para o cliente responder sem precisar acessar o workspace da agência.</p><code>{publicUrl}</code></div><div className="actions"><button className="secondary" onClick={copyLink}><Copy size={14}/> Copiar link</button><a className="secondary" href={publicUrl} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Visualizar</a></div></div>}
    {selected?.status==="completed"&&<div className="briefing-answers"><button className="briefing-answers-toggle" onClick={()=>setAnswersOpen(!answersOpen)}><Eye size={16}/> {answersOpen?"Ocultar respostas":"Ver respostas do cliente"}</button>{answersOpen&&questions.map((q,i)=><div className="briefing-answer" key={q.id}><b>{i+1}. {q.label}</b><p>{Array.isArray(selected.answers?.[q.id])?selected.answers[q.id].join(", "):selected.answers?.[q.id]||"Não respondida"}</p></div>)}</div>}
   </section>
  </div>
 </div>;
}
