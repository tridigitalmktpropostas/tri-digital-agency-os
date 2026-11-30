"use client";import {useEffect,useState} from "react";import {useRouter} from "next/navigation";import {supabaseBrowser} from "@/lib/supabase/client";import {useWorkspace} from "@/components/workspace-provider";
export default function Onboarding(){const [name,setName]=useState("Tri Digital"),[error,setError]=useState(""),[busy,setBusy]=useState(false);const router=useRouter();const {user,organization,loading,refresh}=useWorkspace();
useEffect(()=>{if(loading)return;if(!user){router.replace("/login");return;}if(organization){router.replace("/");return;}},[user,organization,loading,router]);
const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");try{const sb=supabaseBrowser();const {data:{user:u},error:ue}=await sb.auth.getUser();if(ue)throw ue;if(!u)throw new Error("Sua sessão expirou. Entre novamente.");
// Reutiliza o workspace já criado se o cadastro foi concluído antes.
const {data:membership,error:me}=await sb.from("organization_members").select("organization_id").eq("user_id",u.id).limit(1).maybeSingle();if(me)throw me;if(membership){await refresh();router.replace("/");return;}
const slugBase=name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"")||"agencia";
const slug=slugBase+"-"+u.id;
const {data:owned,error:oe}=await sb.from("organizations").select("id").eq("owner_id",u.id).limit(1).maybeSingle();if(oe)throw oe;
let orgId=owned?.id;
if(!orgId){const {data:org,error:ce}=await sb.from("organizations").insert({name,slug,owner_id:u.id}).select("id").single();if(ce)throw ce;orgId=org.id;}
const {error:memberError}=await sb.from("organization_members").insert({organization_id:orgId,user_id:u.id,role:"owner"});if(memberError&&memberError.code!=="23505")throw memberError;
await sb.from("profiles").upsert({id:u.id,full_name:u.user_metadata?.full_name??name});
await refresh();router.replace("/");
}catch(err:any){setError(err.message||"Não foi possível configurar o workspace.");}finally{setBusy(false);}};
return <div className="auth-wrap"><form className="auth-card" onSubmit={submit}><h1>Configure seu workspace</h1><p className="muted">Este será o espaço independente da sua agência.</p><label>Nome da agência<input required value={name} onChange={e=>setName(e.target.value)}/></label>{error&&<p className="error">{error}</p>}<button className="button" disabled={busy||loading}>{busy?"Verificando...":"Criar workspace"}</button><a href="/login">Voltar ao login</a></form></div>}