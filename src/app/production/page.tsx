"use client";
import {useEffect,useMemo,useState} from "react";
import {UserRound,Users,Repeat,GripVertical,CalendarClock,Plus} from "lucide-react";
import {supabaseBrowser} from "@/lib/supabase/client";
import {useWorkspace} from "@/components/workspace-provider";

const cols=[["backlog","Backlog"],["todo","A fazer"],["in_progress","Em produção"],["review","Em revisão"],["done","Concluído"]] as const;
type Status=typeof cols[number][0];
const nextMonth=(value:string|null)=>{
 const base=value?new Date(value):new Date();
 const day=base.getDate(),target=new Date(base.getFullYear(),base.getMonth()+1,1,base.getHours(),base.getMinutes());
 target.setDate(Math.min(day,new Date(target.getFullYear(),target.getMonth()+1,0).getDate()));
 return target.toISOString();
};
export default function Production(){
 const {organization,user}=useWorkspace();
 const [tasks,setTasks]=useState<any[]>([]),[clients,setClients]=useState<any[]>([]),[members,setMembers]=useState<any[]>([]);
 const [show,setShow]=useState(false),[filter,setFilter]=useState("mine"),[error,setError]=useState(""),[dragging,setDragging]=useState<string|null>(null),[saving,setSaving]=useState(false);
 const [form,setForm]=useState({title:"",client_id:"",description:"",priority:"medium",due_at:"",assigned_to:"",recurrence_enabled:false});
 const [isAdmin,setIsAdmin]=useState(false);
 const load=async()=>{
  if(!organization||!user)return;
  const sb=supabaseBrowser();
  const [t,c,m]=await Promise.all([
   sb.from("tasks").select("id,title,description,status,priority,due_at,client_id,assigned_to,recurrence_enabled,recurrence_interval_months,recurrence_series_id,clients(name)").eq("organization_id",organization.id).order("sort_order"),
   sb.from("clients").select("id,name").eq("organization_id",organization.id).order("name"),
   sb.from("organization_members").select("user_id,role").eq("organization_id",organization.id)
  ]);
  if(t.error)setError(t.error.message);else setTasks(t.data??[]);
  if(c.error)setError(c.error.message);else setClients(c.data??[]);
  if(m.error){setError(m.error.message);return;}
  const rows=m.data??[],ids=rows.map((x:any)=>x.user_id);
  const {data:profiles,error:pe}=ids.length?await sb.from("profiles").select("id,full_name,avatar_url").in("id",ids):{data:[],error:null};
  if(pe)setError(pe.message);
  const byId=new Map((profiles??[]).map((p:any)=>[p.id,p]));
  setMembers(rows.map((x:any)=>({...x,profile:byId.get(x.user_id)})));
  const mine=rows.find((x:any)=>x.user_id===user.id);
  setIsAdmin(["owner","admin"].includes(mine?.role));
 };
 useEffect(()=>{load();},[organization?.id,user?.id]);
 const visibleTasks=useMemo(()=>tasks.filter(t=>!isAdmin||filter==="all"||t.assigned_to===user?.id),[tasks,isAdmin,filter,user?.id]);
 const memberName=(id:string|null)=>members.find(m=>m.user_id===id)?.profile?.full_name||"Sem responsável";
 const move=async(id:string,status:string)=>{
  setError("");
  const task=tasks.find(t=>t.id===id);if(!task||task.status===status)return;
  const {error}=await supabaseBrowser().from("tasks").update({status,completed_at:status==="done"?new Date().toISOString():null}).eq("id",id);
  if(error){setError(error.message);return;}
  if(status==="done"&&task.recurrence_enabled){
   const due=nextMonth(task.due_at);
   const series=task.recurrence_series_id||task.id;
   const {data:existing,error:checkError}=await supabaseBrowser().from("tasks").select("id").eq("organization_id",organization.id).eq("recurrence_series_id",series).eq("due_at",due).limit(1);
   if(checkError){setError("Tarefa concluída, mas não foi possível verificar a próxima recorrência: "+checkError.message);await load();return;}
   if(!existing?.length){
    const {error:insertError}=await supabaseBrowser().from("tasks").insert({organization_id:task.organization_id,client_id:task.client_id,content_id:task.content_id??null,title:task.title,description:task.description,priority:task.priority,assigned_to:task.assigned_to,due_at:due,status:"backlog",sort_order:0,created_by:user.id,recurrence_enabled:true,recurrence_interval_months:task.recurrence_interval_months||1,recurrence_series_id:series});
    if(insertError)setError("Tarefa concluída, mas a próxima ocorrência não foi criada: "+insertError.message);
   }
  }
  await load();
 };
 const save=async(e:React.FormEvent)=>{
  e.preventDefault();setError("");
  if(!organization||!user){setError("Não foi possível identificar o workspace ou usuário atual.");return;}
  setSaving(true);
  try{
   const series=form.recurrence_enabled?crypto.randomUUID():null;
   const payload={title:form.title.trim(),client_id:form.client_id||null,description:form.description.trim()||null,priority:form.priority,organization_id:organization.id,due_at:form.due_at?new Date(form.due_at).toISOString():null,status:"backlog",assigned_to:form.assigned_to||null,created_by:user.id,recurrence_enabled:form.recurrence_enabled,recurrence_interval_months:1,recurrence_series_id:series};
   const {error}=await supabaseBrowser().from("tasks").insert(payload);
   if(error){setError("Não foi possível salvar a tarefa: "+error.message);return;}
   setShow(false);setForm({title:"",client_id:"",description:"",priority:"medium",due_at:"",assigned_to:"",recurrence_enabled:false});await load();
  }catch(err){setError("Falha ao salvar a tarefa. "+(err instanceof Error?err.message:String(err)));}
  finally{setSaving(false);}
 };
 return <><div className="page-head"><div><div className="eyebrow">Operação / Fluxo de trabalho</div><h1 className="heading">Produção</h1><p className="muted">Organize o fluxo da agência. Arraste os cartões para avançar cada tarefa.</p></div><button className="button" onClick={()=>setShow(!show)}><Plus size={15}/> Nova tarefa</button></div>
 {show&&<form className="card form-grid production-form" onSubmit={save}><h3>Nova tarefa</h3><label>Título *<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Ex.: Produzir conteúdos do mês"/></label><label>Cliente<select value={form.client_id} onChange={e=>setForm({...form,client_id:e.target.value})}><option value="">Agência / Geral</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Prioridade<select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}><option value="low">Baixa</option><option value="medium">Média</option><option value="high">Alta</option><option value="urgent">Urgente</option></select></label><label>Prazo<input type="datetime-local" value={form.due_at} onChange={e=>setForm({...form,due_at:e.target.value})}/></label><label>Responsável<select value={form.assigned_to} onChange={e=>setForm({...form,assigned_to:e.target.value})}><option value="">A definir</option>{members.map(m=><option key={m.user_id} value={m.user_id}>{m.profile?.full_name||"Colaborador"}</option>)}</select></label><label className="wide">Descrição<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Detalhes da atividade..."/></label><label className="wide recurrence-option"><input type="checkbox" checked={form.recurrence_enabled} onChange={e=>setForm({...form,recurrence_enabled:e.target.checked})}/><span><b><Repeat size={15}/> Tarefa recorrente mensal</b><small>Ao concluir, uma nova cópia volta para o Backlog com o prazo do mês seguinte.</small></span></label><div className="wide actions"><button className="button" disabled={saving}>{saving?"Salvando...":"Salvar tarefa"}</button><button type="button" className="secondary" onClick={()=>setShow(false)}>Cancelar</button></div></form>}
 {isAdmin&&<div className="actions production-filters"><button type="button" className={filter==="mine"?"button":"secondary"} onClick={()=>setFilter("mine")}><UserRound size={14}/> Minhas tarefas</button><button type="button" className={filter==="all"?"button":"secondary"} onClick={()=>setFilter("all")}><Users size={14}/> Todas da equipe</button></div>}
 <div className="kanban production-kanban">{cols.map(([key,label])=><section className={"kanban-col production-col "+(dragging?"drag-active":"")} key={key} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(dragging)move(dragging,key);setDragging(null);}}><header><b>{label}</b><span>{visibleTasks.filter(t=>t.status===key).length}</span></header><div className="production-col-body">{visibleTasks.filter(t=>t.status===key).map(t=><article className={"card task-card production-task "+(dragging===t.id?"is-dragging":"")} key={t.id} draggable onDragStart={e=>{setDragging(t.id);e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",t.id);}} onDragEnd={()=>setDragging(null)}><div className="task-drag-handle"><GripVertical size={16}/><span>{t.recurrence_enabled&&<Repeat size={13}/>} {t.priority==="urgent"?"Urgente":t.priority==="high"?"Alta":t.priority==="low"?"Baixa":"Média"}</span></div><strong>{t.title}</strong><small>{t.clients?.name??"Agência / Geral"}</small><small className="task-assignee"><UserRound size={14}/>{memberName(t.assigned_to)}</small>{t.due_at&&<small className="task-due"><CalendarClock size={13}/>{new Date(t.due_at).toLocaleDateString("pt-BR",{day:"2-digit",month:"short"})}</small>}<label className="task-status-select"><span>Mover para</span><select aria-label="Mover tarefa" value={t.status} onChange={e=>move(t.id,e.target.value)}>{cols.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label></article>)}</div></section>)}</div>{error&&<p className="error">{error}</p>}</>;
}
