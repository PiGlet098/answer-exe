import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
Deno.serve(async(req)=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const secret=Deno.env.get("LINE_CHANNEL_SECRET"), token=Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN"), owner=Deno.env.get("LINE_ALLOWED_USER_ID");
 if(!secret||!token||!owner)return new Response("Not configured",{status:503});
 const raw=await req.text();
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 try{const sig=Uint8Array.from(atob(req.headers.get("x-line-signature")||""),c=>c.charCodeAt(0));if(!await crypto.subtle.verify("HMAC",key,sig,new TextEncoder().encode(raw)))return new Response("Invalid signature",{status:401});}catch{return new Response("Invalid signature",{status:401});}
 const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
 try{for(const e of JSON.parse(raw).events||[]){
 if(e.source?.type!=="user"||e.source.userId!==owner||e.type!=="message"||e.message?.type!=="file")continue;
 const m=e.message;if(!/\.pdf$/i.test(m.fileName)||m.fileSize>25*1024*1024)continue;
 const id=String(m.id);if(!/^\d+$/.test(id))continue;
 const res=await fetch("https://api-data.line.me/v2/bot/message/"+id+"/content",{headers:{Authorization:"Bearer "+token}});if(!res.ok)throw Error("LINE content fetch failed");
 const bytes=new Uint8Array(await res.arrayBuffer());if(bytes.length>25*1024*1024||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")continue;
 const path="line/"+id+".pdf";const up=await db.storage.from("answers-private").upload(path,bytes,{contentType:"application/pdf",upsert:true});if(up.error)throw up.error;
 const row=await db.from("line_inbox").upsert({id,name:m.fileName,path},{onConflict:"id",ignoreDuplicates:true});if(row.error)throw row.error;
 }return new Response("OK");}catch(e){console.error("Ingestion failed");return new Response("Retry",{status:500});}
});