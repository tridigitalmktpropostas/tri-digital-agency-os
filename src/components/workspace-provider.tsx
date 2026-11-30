"use client";
import {createContext,useContext,useEffect,useState} from "react";
import {supabaseBrowser} from "@/lib/supabase/client";
type Workspace={user:any;organization:any;loading:boolean;refresh:()=>Promise<void>};
const Ctx=createContext<Workspace>({user:null,organization:null,loading:true,refresh:async()=>{}});
export function WorkspaceProvider({children}:{children:React.ReactNode}){
 const [user,setUser]=useState<any>(null),[organization,setOrganization]=useState<any>(null),[loading,setLoading]=useState(true);
 const refresh=async()=>{try{const sb=supabaseBrowser();const {data:{user:u}}=await sb.auth.getUser();setUser(u);if(u){const {data}=await sb.from("organization_members").select("organization_id, role, organizations(*)").eq("user_id",u.id).limit(1).maybeSingle();setOrganization((data as any)?.organizations??null);}else setOrganization(null);}catch(e){console.error(e);setOrganization(null);}finally{setLoading(false);}};
 useEffect(()=>{refresh();let sub:any;try{const sb=supabaseBrowser();const {data}=sb.auth.onAuthStateChange(()=>{refresh()});sub=data.subscription;}catch{}return()=>sub?.unsubscribe?.();},[]);
 return <Ctx.Provider value={{user,organization,loading,refresh}}>{children}</Ctx.Provider>;
}
export const useWorkspace=()=>useContext(Ctx);