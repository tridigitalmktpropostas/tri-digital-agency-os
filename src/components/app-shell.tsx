"use client";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import {useEffect,useState} from "react";
import {useWorkspace} from "./workspace-provider";
import {supabaseBrowser} from "@/lib/supabase/client";
import {LayoutDashboard,CheckSquare,FolderKanban,Users,FileText,Handshake,CalendarDays,Library,Wallet,ChartNoAxesCombined,Settings,ChevronDown,ChevronRight,LogOut,PanelLeftClose,PanelLeftOpen,BrainCircuit,Send,Clapperboard,ShieldCheck} from "lucide-react";
type NavItem={label:string;href:string;icon:React.ComponentType<any>;soon?:boolean;expand?:boolean};
type NavGroup={title:string;items:NavItem[]};
const groups:NavGroup[]=[
 {title:"Menu",items:[
  {label:"Dashboard",href:"/",icon:LayoutDashboard},
  {label:"Tarefas",href:"/production",icon:CheckSquare},
  {label:"Projetos",href:"/projects",icon:FolderKanban},
  {label:"Clientes",href:"/clients",icon:Users},
   {label:"Acessos dos clientes",href:"/portal",icon:ShieldCheck},
  {label:"Propostas",href:"/proposals",icon:FileText},
  {label:"CRM",href:"/crm",icon:Handshake},
  {label:"Conteúdo",href:"/calendar",icon:CalendarDays},
  {label:"Serviços",href:"/services",icon:Library},
  {label:"Financeiro",href:"/finance",icon:Wallet},
  {label:"Relatórios",href:"/reports",icon:ChartNoAxesCombined,expand:true},
  {label:"Configurações",href:"/settings",icon:Settings}
 ]},
 {title:"Gestão",items:[
  {label:"Estratégia",href:"/strategy",icon:BrainCircuit},
  {label:"Publicações",href:"/publishing",icon:Send},
  {label:"Tri Intelligence",href:"/intelligence",icon:Clapperboard},
  {label:"Equipe",href:"/team",icon:Users}
 ]},
];
const publicPaths=["/login","/signup","/join"];
export default function AppShell({children}:{children:React.ReactNode}){
 const path=usePathname(),router=useRouter();const {user,organization,loading}=useWorkspace();
 const [collapsed,setCollapsed]=useState(false),[reportsOpen,setReportsOpen]=useState(false);
 useEffect(()=>{if(loading)return;if(path.startsWith("/client-access/")||path==="/client-portal"||path.startsWith("/briefing/"))return;let cancelled=false;const routeAuthenticatedUser=async()=>{if(!user)return;let isClient=false;try{const {data}=await supabaseBrowser().from("client_portal_members").select("client_id").eq("user_id",user.id).limit(1).maybeSingle();isClient=!!data?.client_id;}catch{}if(cancelled)return;if(isClient){if(path!=="/client-portal")router.replace("/client-portal");return;}if(!organization){if(path!=="/onboarding")router.replace("/onboarding");return;}if(publicPaths.includes(path)||path==="/onboarding")router.replace("/");};if(publicPaths.includes(path)||path==="/onboarding"||!user||!organization){if(user)routeAuthenticatedUser();else if(!publicPaths.includes(path)&&path!=="/onboarding")router.replace("/login");else if(path==="/onboarding")router.replace("/login");}return()=>{cancelled=true;};},[path,user,organization,loading,router]);
 if(publicPaths.includes(path)||path.startsWith("/briefing/")||path.startsWith("/client-access/")||path==="/client-portal"||path==="/onboarding")return <>{children}</>;
 if(loading||!user||!organization)return <div className="auth-wrap"><div className="muted">Carregando seu workspace...</div></div>;
 const signout=async()=>{await supabaseBrowser().auth.signOut();router.replace("/login");};
 const active=(href:string)=>href==="/" ? path==="/" : path===href||path.startsWith(href+"/");
 return <div className={collapsed?"shell shell-collapsed":"shell"}>
 <aside className="side">
  <div className="side-brand-row"><Link href="/" className="brand">tri<span>digital</span></Link><button className="side-collapse" title={collapsed?"Expandir menu":"Recolher menu"} onClick={()=>setCollapsed(!collapsed)}>{collapsed?<PanelLeftOpen size={17}/>:<PanelLeftClose size={17}/>}</button></div>
  <div className="workspace-switch"><span className="workspace-avatar">T</span><span className="workspace-copy"><b>{organization.name??"Tri Digital"}</b><small>Workspace</small></span><ChevronDown size={14}/></div>
  {groups.map(group=><div className="nav-group" key={group.title}><div className="nav-label">{group.title}</div><nav className="nav">{group.items.map(item=>{const Icon=item.icon;return <div key={item.href}><Link title={collapsed?item.label:undefined} className={active(item.href)?"active":""} href={item.soon?"#":item.href} onClick={e=>{if(item.soon)e.preventDefault();if(item.expand){e.preventDefault();setReportsOpen(!reportsOpen);}}}><Icon size={18}/><span>{item.label}</span>{item.soon?<small className="soon-label">Em breve</small>:item.expand?(reportsOpen?<ChevronDown size={14}/>:<ChevronRight size={14}/>):null}</Link>{item.expand&&reportsOpen&&!collapsed&&<div className="nav-sub"><Link href="/reports">Visão geral</Link><Link href="/reports/clients">Por cliente</Link><Link href="/reports/financial">Financeiro</Link></div>}</div>})}</nav></div>)}
  <div className="side-bottom"><div className="side-user"><span className="user-dot">{(user.email||"T").slice(0,1).toUpperCase()}</span><span className="user-copy"><b>{user.email}</b><small>Conta da agência</small></span></div><button className="text-button side-signout" onClick={signout}><LogOut size={16}/><span>Sair</span></button></div>
 </aside><main className="main">{children}</main></div>
}