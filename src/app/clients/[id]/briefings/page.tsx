"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useWorkspace } from "@/components/workspace-provider";
import { Plus, Trash2, Copy, Send, ArrowUp, ArrowDown, Eye, CheckCircle2, FileEdit, ExternalLink, FileUp, BookOpen, Pencil, X, Save } from "lucide-react";

type QuestionType = "text" | "textarea" | "select" | "multiselect" | "yesno" | "url" | "date";
type Question = { id:string; label:string; type:QuestionType; required:boolean; options?:string[]; help?:string };
type Briefing = { id:string; title:string; status:string; public_token:string; questions:Question[]; answers:Record<string,any>; sent_at:string|null; completed_at:string|null; created_at:string };
type KnowledgeNote = { id:string; title:string; content:string; source_type:"manual"|"import"; source_filename:string|null; created_at:string };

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
 const {organization,user}=useWorkspace();
 const [client,setClient]=useState<any>(null);
 const [rows,setRows]=useState<Briefing[]>([]);
 const [notes,setNotes]=useState<KnowledgeNote[]>([]);
 const [selected,setSelected]=useState<Briefing|null>(null);
 const [title,setTitle]=useState("Briefing estratégico");
 const [questions,setQuestions]=useState<Question[]>(starter);
 const [answersOpen,setAnswersOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [newLabel,setNewLabel]=useState("");
 const [newType,setNewType]=useState<QuestionType>("textarea");
 const [noteTitle,setNoteTitle]=useState("");
 const [noteContent,setNoteContent]=useState("");
 const [noteSource,setNoteSource]=useState<"manual"|"import">("manual");
 const [noteFilename,setNoteFilename]=useState("");
 const [editingNote,setEditingNote]=useState<string|null>(null);
 const [noteBusy,setNoteBusy]=useState(false);

 async function load(){
  if(!organization||!id)return;
  const sb=supabaseBrowser();
  const [c,b,n]=await Promise.all([
   sb.from("clients").select("id,name,logo_url").eq("id",id).eq("organization_id",organization.id).single(),
   sb.from("client_briefings").select("*").eq("client_id",id).eq("organization_id",organization.id).order("created_at",{ascending:false}),
   sb.from("client_briefing_notes").select("*").eq("client_id",id).eq("organization_id",organization.id).order("created_at",{ascending:false})
  ]);
  if(c.error){setError(c.error.message);return;}
  setClient(c.data);
  if(b.error){setError(b.error.message);return;}
  if(n.error){setError(n.error.message);return;}
  setRows((b.data||[]) as Briefing[]);
  setNotes((n.data||[]) as KnowledgeNote[]);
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
 async function save(status:"draft"|"sent"="draft"){
  if(!organization||!id)return;
  if(!title.trim()){setError("Dê um título ao briefing.");return;}
  if(!questions.length){setError("Adicione pelo menos uma pergunta.");return;}
  if(questions.some(q=>!q.label.trim())){setError("Preencha o texto de todas as perguntas.");return;}
  setBusy(true);setError("");setNotice("");
  const sb=supabaseBrowser();
  const effectiveStatus:selected&&selected.status!=="draft"?selected.status:status;\n  const payload:any={organization_id:organization.id,client_id:id,title:title.trim(),questions,status:effectiveStatus};
  if(effectiveStatus==="sent"&&!selected?.sent_at)payload.sent_at=new Date().toISOString();
  const result=selected
   ? await sb.from("client_briefings").update(payload).eq("id",selected.id).eq("organization_id",organization.id).select("*").single()
   : await sb.from("client_briefings").insert(payload).select("*").single();
  if(result.error){setError(result.error.message);setBusy(false);return;}
  const saved=result.data as Briefing;
  setSelected(saved);
  setNotice(effectiveStatus==="sent"?"Briefing publicado. Copie o link para compartilhar com o cliente.":effectiveStatus==="completed"?"Formulário atualizado. As respostas já recebidas foram preservadas.":"Briefing salvo. Você pode continuar editando quando quiser.");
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
 function resetNote(){setNoteTitle("");setNoteContent("");setNoteSource("manual");setNoteFilename("");setEditingNote(null);}
 async function importFile(file?:File){
  if(!file)return;
  const ext=file.name.split(".").pop()?.toLowerCase()||"";
  if(!["txt","md","csv"].includes(ext)){
   setError("Por enquanto, importe arquivos .txt, .md ou .csv. Você também pode copiar e colar o conteúdo de um PDF ou Word no campo de texto.");
   return;
  }
  const text=await file.text();
  setNoteTitle(file.name.replace(/\.[^.]+$/,""));
  setNoteContent(text);
  setNoteSource("import");
  setNoteFilename(file.name);
  setEditingNote(null);
  setNotice("Arquivo carregado. Revise o conteúdo e clique em salvar para anexá-lo ao histórico estratégico do cliente.");
  setError("");
 }
 async function saveNote(){
  if(!organization||!id)return;
  if(!noteTitle.trim()||!noteContent.trim()){setError("Preencha o título e o conteúdo da informação.");return;}
  setNoteBusy(true);setError("");setNotice("");
  const payload={organization_id:organization.id,client_id:id,title:noteTitle.trim(),content:noteContent.trim(),source_type:noteSource,source_filename:noteFilename||null,created_by:user?.id||null,updated_at:new Date().toISOString()};
  const sb=supabaseBrowser();
  const result=editingNote
   ? await sb.from("client_briefing_notes").update(payload).eq("id",editingNote).eq("organization_id",organization.id)
   : await sb.from("client_briefing_notes").insert(payload);
  if(result.error)setError(result.error.message);
  else{setNotice(editingNote?"Informação atualizada e salva no histórico do cliente.":"Informação adicionada ao histórico estratégico do cliente.");resetNote();await load();}
  setNoteBusy(false);
 }
 function editNote(note:KnowledgeNote){setEditingNote(note.id);setNoteTitle(note.title);setNoteContent(note.content);setNoteSource(note.source_type);setNoteFilename(note.source_filename||"");setError("");setNotice("");}
 async function deleteNote(note:KnowledgeNote){
  if(!organization||!confirm("Excluir esta informação do histórico do cliente?"))return;
  const {error}=await supabaseBrowser().from("client_briefing_notes").delete().eq("id",note.id).eq("organization_id",organization.id);
  if(error)setError(error.message);else{setNotice("Informação excluída.");if(editingNote===note.id)resetNote();await load();}
 }
 const statusLabel=(s:string)=>s==="completed"?"Respondido":s==="sent"?"Enviado":"Rascunho";
 return <div className="module-page">
  <div className="client-breadcrumb"><Link href="/clients">Clientes</Link><span>›</span><Link href={"/clients/"+id}>{client?.name||"Cliente"}</Link><span>›</span><strong>Briefings</strong></div>
  <header className="client-hero"><div className="client-brand">{client?.logo_url?<img className="client-module-logo" src={client.logo_url} alt=""/>:<div className="client-logo-wrap">{client?.name?.slice(0,2).toUpperCase()}</div>}<div><div className="client-name-line"><h1>{client?.name||"Cliente"}</h1></div><p>Briefings e informações estratégicas</p></div></div><Link className="secondary" href={"/clients/"+id}>Voltar ao perfil</Link></header>
  <nav className="client-profile-tabs">{[["Visão geral",""],["Serviços","services"],["Projetos","projects"],["Tarefas","production"],["Conteúdos","calendar"],["Redes sociais","social"],["Estratégia","strategy"],["Briefings","briefings"]].map(([label,key])=><Link key={key} className={key==="briefings"?"selected":""} href={key===""?"/clients/"+id:"/clients/"+id+"/"+key}>{label}</Link>)}</nav>
  <div className="module-top"><div><div className="eyebrow">Relacionamento / Coleta de informações</div><h1>Briefings</h1><p>Monte formulários no estilo Google Forms, guarde briefings antigos e complemente o contexto de cada cliente.</p></div><button className="button" onClick={fresh}><Plus size={15}/> Novo formulário</button></div>
  {notice&&<p className="status" style={{padding:12,borderRadius:9}}>{notice}</p>}{error&&<p className="error">{error}</p>}
  <div className="briefing-layout">
   <aside className="module-panel briefing-list"><h3>Formulários deste cliente</h3>{rows.length===0?<p className="muted">Nenhum formulário criado ainda.</p>:rows.map(row=><button key={row.id} className={"briefing-list-item "+(selected?.id===row.id?"active":"")} onClick={()=>edit(row)}><span><b>{row.title}</b><small>{new Date(row.created_at).toLocaleDateString("pt-BR")}</small></span><em className={"briefing-status "+row.status}>{statusLabel(row.status)}</em></button>)}</aside>
   <section className="module-panel briefing-editor">
    <div className="briefing-editor-head"><div><h3>{selected?"Editar formulário":"Criar formulário"}</h3><p className="muted">Adicione perguntas, escolha o tipo de resposta e personalize as opções.</p></div>{selected&&<button className="secondary" onClick={fresh}>Novo</button>}</div>
    <label>Título do formulário<input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Ex.: Briefing estratégico inicial"/></label>
    {selected?.status==="completed"&&<div className="briefing-completed-note"><CheckCircle2 size={17}/> Cliente respondeu em {selected.completed_at?new Date(selected.completed_at).toLocaleString("pt-BR"):"data não informada"}. As respostas originais continuam salvas.</div>}
    <div className="briefing-question-list">{questions.map((q,i)=><article className="briefing-question" key={q.id}>
     <div className="briefing-question-tools"><span>PERGUNTA {String(i+1).padStart(2,"0")}</span><div><button type="button" title="Mover para cima" disabled={i===0} onClick={()=>moveQuestion(i,-1)}><ArrowUp size={14}/></button><button type="button" title="Mover para baixo" disabled={i===questions.length-1} onClick={()=>moveQuestion(i,1)}><ArrowDown size={14}/></button><button type="button" title="Remover pergunta" onClick={()=>setQuestions(old=>old.filter((_,n)=>n!==i))}><Trash2 size={14}/></button></div></div>
     <label>Pergunta<input value={q.label} onChange={e=>updateQuestion(i,{label:e.target.value})}/></label>
     <div className="briefing-question-meta"><label>Tipo de resposta<select value={q.type} onChange={e=>updateQuestion(i,{type:e.target.value as QuestionType,options:["select","multiselect"].includes(e.target.value)?(q.options?.length?q.options:["Opção 1","Opção 2"]):undefined})}><option value="text">Resposta curta</option><option value="textarea">Parágrafo / resposta longa</option><option value="select">Lista suspensa</option><option value="multiselect">Caixas de seleção</option><option value="yesno">Sim ou não</option><option value="url">Link / URL</option><option value="date">Data</option></select></label><label className="briefing-required"><input type="checkbox" checked={q.required} onChange={e=>updateQuestion(i,{required:e.target.checked})}/> Obrigatória</label></div>
     {["select","multiselect"].includes(q.type)&&<label>Opções (uma por linha)<textarea rows={3} value={(q.options||[]).join("\n")} onChange={e=>updateQuestion(i,{options:e.target.value.split("\n").map(v=>v.trim()).filter(Boolean)})}/></label>}
     <label>Descrição ou orientação (opcional)<input value={q.help||""} onChange={e=>updateQuestion(i,{help:e.target.value})} placeholder="Explique ao cliente como responder."/></label>
    </article>)}</div>
    <div className="briefing-add-question"><h4><Plus size={16}/> Adicionar pergunta</h4><div className="briefing-add-row"><input value={newLabel} onChange={e=>setNewLabel(e.target.value)} placeholder="Digite o enunciado da pergunta"/><select value={newType} onChange={e=>setNewType(e.target.value as QuestionType)}><option value="textarea">Parágrafo</option><option value="text">Resposta curta</option><option value="select">Lista suspensa</option><option value="multiselect">Caixas de seleção</option><option value="yesno">Sim ou não</option><option value="url">Link / URL</option><option value="date">Data</option></select><button type="button" className="secondary" onClick={addQuestion}><Plus size={14}/> Adicionar</button></div></div>
    <div className="briefing-actions"><button className="secondary" disabled={busy} onClick={()=>save("draft")}><FileEdit size={15}/> Salvar rascunho</button><button className="button" disabled={busy} onClick={()=>save("sent")}><Send size={15}/> {busy?"Salvando...":"Publicar e gerar link"}</button>{selected&&<button className="secondary danger-text" disabled={busy} onClick={removeBriefing}><Trash2 size={15}/> Excluir formulário</button>}</div>
    {selected?.status!=="draft"&&selected&&<div className="briefing-share"><div><b>Link para o cliente responder</b><p className="muted">Compartilhe por WhatsApp ou e-mail. O cliente não precisa entrar no workspace da agência.</p><code>{publicUrl}</code></div><div className="actions"><button className="secondary" onClick={copyLink}><Copy size={14}/> Copiar link</button><a className="secondary" href={publicUrl} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Visualizar formulário</a></div></div>}
    {selected?.status==="completed"&&<div className="briefing-answers"><button className="briefing-answers-toggle" onClick={()=>setAnswersOpen(!answersOpen)}><Eye size={16}/> {answersOpen?"Ocultar respostas":"Ver respostas do cliente"}</button>{answersOpen&&questions.map((q,i)=><div className="briefing-answer" key={q.id}><b>{i+1}. {q.label}</b><p>{Array.isArray(selected.answers?.[q.id])?selected.answers[q.id].join(", "):selected.answers?.[q.id]||"Não respondida"}</p></div>)}</div>}
   </section>
  </div>

  <section className="module-panel" style={{marginTop:22}}>
   <div className="briefing-editor-head"><div><h3><BookOpen size={18} style={{verticalAlign:"middle",marginRight:7}}/> Biblioteca de informações do cliente</h3><p className="muted">Importe briefings antigos ou registre informações que a equipe já conhece. Tudo fica salvo no perfil e disponível como contexto para a IA.</p></div><span className="briefing-status completed">{notes.length} registro(s)</span></div>
   <div className="briefing-layout" style={{gridTemplateColumns:"minmax(230px,.8fr) minmax(0,1.6fr)",marginTop:16}}>
    <div className="briefing-add-question">
     <h4><FileUp size={16}/> Importar briefing antigo</h4>
     <p className="muted" style={{fontSize:12,lineHeight:1.5}}>Envie um arquivo de texto ou cole o conteúdo de um briefing antigo. O material será salvo como referência histórica, sem alterar os formulários enviados ao cliente.</p>
     <label className="secondary" style={{display:"inline-flex",alignItems:"center",gap:7,cursor:"pointer"}}><FileUp size={15}/> Selecionar arquivo<input type="file" accept=".txt,.md,.csv,text/plain,text/markdown,text/csv" style={{display:"none"}} onChange={e=>{void importFile(e.target.files?.[0]);e.currentTarget.value="";}}/></label>
     <p className="muted" style={{fontSize:11,marginTop:9}}>Formatos aceitos: TXT, MD e CSV. Para PDF ou Word, copie o texto e cole ao lado.</p>
    </div>
    <div style={{display:"grid",gap:10}}>
     <div className="briefing-editor-head"><div><h4 style={{margin:0}}>{editingNote?"Editar informação salva":"Adicionar informação manual"}</h4><p className="muted">Notas internas, histórico, preferências, alinhamentos e detalhes que não precisam virar perguntas.</p></div>{editingNote&&<button className="secondary" onClick={resetNote}><X size={14}/> Cancelar edição</button>}</div>
     <label>Título<input value={noteTitle} onChange={e=>setNoteTitle(e.target.value)} placeholder="Ex.: Histórico da marca / Reunião de alinhamento"/></label>
     <label>Conteúdo<textarea rows={7} value={noteContent} onChange={e=>setNoteContent(e.target.value)} placeholder="Digite ou cole aqui as informações que devemos considerar na estratégia deste cliente..."/></label>
     {noteFilename&&<p className="muted" style={{fontSize:11}}>Arquivo de origem: {noteFilename}</p>}
     <div className="briefing-actions"><button className="button" disabled={noteBusy} onClick={saveNote}><Save size={15}/>{noteBusy?"Salvando...":editingNote?"Salvar alterações":"Adicionar ao histórico do cliente"}</button></div>
    </div>
   </div>
   <div style={{marginTop:18}}>
    <h4>Informações já salvas</h4>
    {!notes.length?<p className="muted">Nenhuma informação complementar cadastrada ainda.</p>:<div style={{display:"grid",gap:9}}>{notes.map(note=><article key={note.id} className="briefing-question" style={{padding:13}}>
     <div className="briefing-question-tools"><span>{note.source_type==="import"?"BRIEFING IMPORTADO":"ANOTAÇÃO INTERNA"}{note.source_filename?" · "+note.source_filename:""}</span><div><button title="Editar" onClick={()=>editNote(note)}><Pencil size={14}/></button><button title="Excluir" onClick={()=>deleteNote(note)}><Trash2 size={14}/></button></div></div>
     <b>{note.title}</b><p style={{whiteSpace:"pre-wrap",fontSize:13,lineHeight:1.6,color:"#626b79",margin:0}}>{note.content.length>900?note.content.slice(0,900)+"…":note.content}</p>
     <small className="muted">Adicionado em {new Date(note.created_at).toLocaleDateString("pt-BR")}</small>
    </article>)}</div>}
   </div>
  </section>
 </div>;
}
