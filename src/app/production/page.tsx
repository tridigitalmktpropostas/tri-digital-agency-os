"use client";
import {useEffect,useMemo,useState} from "react";
import {UserRound,Users} from "lucide-react";
import {supabaseBrowser} from "@/lib/supabase/client";
import {useWorkspace} from "@/components/workspace-provider";
const cols=[["backlog","Backlog"],["todo","A fazer"],["in_progress","Em produção"],["review","Em revisão"],["done","Concluído"]];
export default function Production(){
 const {organization,user}=useWorkspace();
 const [tasks,setTasks]=useState<any[]>([]),[clients,setClients]=useState<any[]>([]),[members,setMembers]=useState<any[]>([]);
 const [show,setShow]=useState(false),[filter,setFilter]=useState("mine"),[error,setError]=useState("");
 const [form,setForm]=useState({title:"",client_id:"",description:"",priority:"medium",due_at:"",assigned_to:""});
 const [isAdmin,setIsAdmin]=useState(false);
 const load=async()=>{
  if(!organization||!user)return;
  const sb=supabaseBrowser();
  const [t,c,m]=await Promise.all([
   sb.from("tasks").select("id,title,description,status,priority,due_at,client_id,assigned_to,clients(name)").eq("organization_id",organization.id).order("sort_order"),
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
 const move=async(id:string,status:string)=>{const {error}=await supabaseBrowser().from("tasks").update({status,completed_at:status==="done"?new Date().toISOString():null}).eq("id",id);if(error)setError(error.message);else load();};
 const save=async(e:React.FormEvent)=>{
  e.preventDefault();setError("");
  if(!organization||!user){setError("Não foi possível identificar o workspace ou usuário atual.");return;}
  try{
   const payload={title:form.title.trim(),client_id:form.client_id||null,description:form.description.trim()||null,priority:form.priority,organization_id:organization.id,due_at:form.due_at?new Date(form.due_at).toISOString():null,status:"backlog",assigned_to:form.assigned_to||null,created_by:user.id};
   const {error}=await supabaseBrowser().from("tasks").insert(payload);
   if(error){setError("Não foi possível salvar a tarefa: "+error.message);return;}
   setShow(false);setForm({title:"",client_id:"",description:"",priority:"medium",due_at:"",assigned_to:""});await load();
  }catch(err){setError("Falha de conexão ao salvar a tarefa. "+(err instanceof Error?err.message:String(err)));}
 };
 return <><div className="page-head"><div><div className="eyebrow">Operação / Fluxo de trabalho</div><h1 className="heading">Produção</h1><p className="muted">Kanban da agência, com tarefas vinculadas aos clientes.</p></div><button className="button" onClick={()=>setShow(!show)}>+ Nova tarefa</button></div>
 {show&&<form className="card form-grid" onSubmit={save}><h3>Criar tarefa</h3><label>Título *<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label><label>Cliente<select value={form.client_id} onChange={e=>setForm({...form,client_id:e.target.value})}><option value="">Agência / Geral</option>{clients.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Prioridade<select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}><option value="low">Baixa</option><option value="medium">Média</option><option value="high">Alta</option><option value="urgent">Urgente</option></select></label><label>Prazo<input type="datetime-local" value={form.due_at} onChange={e=>setForm({...form,due_at:e.target.value})}/></label><label>Responsável<select value={form.assigned_to} onChange={e=>setForm({...form,assigned_to:e.target.value})}><option value="">A definir</option>{members.map(m=><option key={m.user_id} value={m.user_id}>{m.profile?.full_name||"Colaborador"}</option>)}</select></label><label className="wide">Descrição<textarea value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label><div className="wide actions"><button className="button">Salvar tarefa</button><button type="button" className="secondary" onClick={()=>setShow(false)}>Cancelar</button></div></form>}
 {isAdmin&&<div className="actions" style={{justifyContent:"flex-end",margin:"12px 0"}}><button type="button" className={filter==="mine"?"button":"secondary"} onClick={()=>setFilter("mine")}><UserRound size={14}/> Minhas tarefas</button><button type="button" className={filter==="all"?"button":"secondary"} onClick={()=>setFilter("all")}><Users size={14}/> Todas da equipe</button></div>}
 <div className="kanban">{cols.map(([key,label])=><section className="kanban-col" key={key}><header><b>{label}</b><span>{visibleTasks.filter(t=>t.status===key).length}</span></header>{visibleTasks.filter(t=>t.status===key).map(t=><article className="card task-card" key={t.id}><strong>{t.title}</strong><small>{t.clients?.name??"Agência"}</small><small>Prioridade: {t.priority}</small><small style={{display:"flex",alignItems:"center",gap:6,marginTop:6}}><UserRound size={14}/>{memberName(t.assigned_to)}</small><select aria-label="Mover tarefa" value={t.status} onChange={e=>move(t.id,e.target.value)}>{cols.map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></article>)}</section>)}</div>{error&&<p className="error">{error}</p>}</>;
}