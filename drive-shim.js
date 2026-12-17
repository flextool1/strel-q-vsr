/* STREL-Q VSR — Google Drive storage layer.
   Gives the page the same db / assets / downloads / user API it had when hosted on Claude,
   but backed by the FlexTool Google Drive folder "FlexTool VSR". No data is stored in this repo. */
(function(){
"use strict";
const CFG=window.VSR_CONFIG={
  CLIENT_ID:"858562824659-0i09rah61rpmomlpjk6e76cbd3f9c2n6.apps.googleusercontent.com",
  API_KEY:"AIzaSyBQtd6f_zxulf3b6_VFj36J0doyjc0syVs",
  ROOT:"FlexTool VSR",
  PUBLIC_BASE:"https://flextool1.github.io/strel-q-vsr/",
  ADMIN_GOOGLE:["flextool@vibrantindia.com"],   /* only these Google accounts may do first-time setup */
  ZOHO_PROXY:""                                   /* set when the Zoho proxy is deployed */
};
const SCOPE="https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/userinfo.email";
const API="https://www.googleapis.com/drive/v3/",UP="https://www.googleapis.com/upload/drive/v3/";
const FOLDER="application/vnd.google-apps.folder";
let token="",tokenExp=0,tc=null,email="",root=null;const fold={};
const q=s=>String(s).replace(/\\/g,"\\\\").replace(/'/g,"\\'");

function gsi(){return new Promise((res,rej)=>{if(window.google&&google.accounts&&google.accounts.oauth2)return res();
  const s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";s.async=true;s.onload=()=>res();s.onerror=()=>rej(new Error("Couldn't load Google sign-in. Check your internet connection."));document.head.append(s)})}
function askToken(prompt){return new Promise((res,rej)=>{
  const t=setTimeout(()=>rej(new Error("Google sign-in timed out.")),60000);
  tc.callback=r=>{clearTimeout(t);if(r&&r.access_token){token=r.access_token;tokenExp=Date.now()+(r.expires_in-120)*1000;res(token)}else rej(new Error((r&&r.error_description)||(r&&r.error)||"Google sign-in failed."))};
  tc.error_callback=e=>{clearTimeout(t);rej(new Error((e&&e.type)||"Google sign-in was closed."))};
  tc.requestAccessToken({prompt})})}
async function signIn(){await gsi();tc=tc||google.accounts.oauth2.initTokenClient({client_id:CFG.CLIENT_ID,scope:SCOPE,callback:()=>{}});
  await askToken("select_account");
  const r=await fetch("https://www.googleapis.com/oauth2/v3/userinfo",{headers:{Authorization:"Bearer "+token}});const u=await r.json();email=(u.email||"").toLowerCase();return email}
const offErr=()=>Object.assign(new Error("You're offline."),{offline:true});
async function auth(){if(token&&Date.now()<tokenExp)return token;if(!tc)throw new Error("Not signed in to Google.");if(!navigator.onLine)throw offErr();
  try{return await askToken("")}catch(e){window.dispatchEvent(new Event("drive-expired"));throw new Error("Your Google session expired. Sign in again.")}}
async function api(path,opt){opt=opt||{};const t=await auth();let r;try{r=await fetch(path.startsWith("http")?path:API+path,{...opt,headers:{Authorization:"Bearer "+t,...(opt.headers||{})}})}catch(e){throw offErr()}
  if(!r.ok){let tx="";try{tx=await r.text()}catch(e){}throw new Error("Drive error "+r.status+(tx?": "+tx.slice(0,160):""))}return r}
async function list(query,fields){const out=[];let pt="";do{const r=await api("files?supportsAllDrives=true&includeItemsFromAllDrives=true&pageSize=200&fields=nextPageToken,files("+(fields||"id,name,appProperties")+")&q="+encodeURIComponent(query)+(pt?"&pageToken="+pt:""));const j=await r.json();out.push(...(j.files||[]));pt=j.nextPageToken||""}while(pt);return out}
async function mkFolder(name,parent){const r=await api("files?supportsAllDrives=true&fields=id",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,mimeType:FOLDER,...(parent?{parents:[parent]}:{})})});return(await r.json()).id}
async function folder(name,parent,create){const k=(parent||"")+"/"+name;if(fold[k])return fold[k];
  const f=await list("name='"+q(name)+"' and mimeType='"+FOLDER+"' and trashed=false"+(parent?" and '"+parent+"' in parents":""));
  if(f.length)return fold[k]=f[0].id;if(!create)return null;return fold[k]=await mkFolder(name,parent)}
async function multipart(meta,blob,id){const bd="b"+Math.random().toString(36).slice(2);const mt=blob.type||"application/octet-stream";
  const body=new Blob(["--"+bd+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(meta)+"\r\n--"+bd+"\r\nContent-Type: "+mt+"\r\n\r\n",blob,"\r\n--"+bd+"--"]);
  const r=await api(UP+"files"+(id?"/"+id:"")+"?uploadType=multipart&supportsAllDrives=true&fields=id,version",{method:id?"PATCH":"POST",headers:{"Content-Type":"multipart/related; boundary="+bd},body});return r.json()}

/* ---- setup: find (or, for the admin Google account, create) the root folder ---- */
async function setup(){
  root=await folder(CFG.ROOT,null,false);
  if(!root){if(CFG.ADMIN_GOOGLE.includes(email))root=await folder(CFG.ROOT,null,true);
    else throw new Error("The Google Drive folder “"+CFG.ROOT+"” isn't shared with "+email+". Ask the admin to share it with you as Editor.")}
  for(const n of["Data","Assets","Verify","Certificates","Backups"])await folder(n,root,true);
  return root}
const isAdminGoogle=()=>CFG.ADMIN_GOOGLE.includes(email);

/* ---- collections: one JSON file per collection in /Data ---- */
const cols={};let chain=Promise.resolve();
const subs={};
const lock=fn=>{const p=chain.then(fn,fn);chain=p.catch(()=>{});return p};
async function loadCol(name,force){let c=cols[name];
  const data=await folder("Data",root,true);
  if(!c){const f=await list("name='col_"+name+".json' and '"+data+"' in parents and trashed=false","id,name,version");
    if(f.length)c=cols[name]={id:f[0].id,ver:"",data:{}};
    else{const r=await multipart({name:"col_"+name+".json",parents:[data]},new Blob(["{}"],{type:"application/json"}));c=cols[name]={id:r.id,ver:r.version,data:{}}}}
  const m=await(await api("files/"+c.id+"?supportsAllDrives=true&fields=version")).json();
  if(force||m.version!==c.ver){const t=await(await api("files/"+c.id+"?alt=media&supportsAllDrives=true")).text();try{c.data=JSON.parse(t||"{}")}catch(e){c.data={}}c.ver=m.version;return true}
  return false}
async function writeCol(name,mut){return lock(async()=>{await loadCol(name,true);const c=cols[name];mut(c.data);
  const r=await multipart({},new Blob([JSON.stringify(c.data)],{type:"application/json"}),c.id);c.ver=r.version;notify(name)})}
function snapOf(name){const c=cols[name];return{docs:Object.keys(c.data).map(id=>({id,data:()=>c.data[id]})),size:Object.keys(c.data).length}}
function notify(name){setTimeout(()=>(subs[name]||[]).forEach(s=>{try{s()}catch(e){console.error(e)}}),0)}
function watch(name,cb,err){(subs[name]=subs[name]||[]).push(()=>cb(snapOf(name)));
  const tick=async force=>{try{const ch=await loadCol(name,force);if(ch||force)cb(snapOf(name))}catch(e){if(err)err(e)}};
  tick(true);const iv=setInterval(()=>tick(false),20000);return()=>clearInterval(iv)}

/* ---- public verification files: one per certificate, anyone-with-link can read ---- */
async function verifyFile(certId,obj){
  await loadCol("verifymap");const map=cols.verifymap.data;let fid=map[certId]&&map[certId].fid;
  const blob=new Blob([JSON.stringify(obj)],{type:"application/json"});
  if(fid){await multipart({},blob,fid)}
  else{const vf=await folder("Verify",root,true);const r=await multipart({name:"verify_"+certId+".json",parents:[vf]},blob);fid=r.id;
    await api("files/"+fid+"/permissions?supportsAllDrives=true",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:"reader",type:"anyone"})});
    await writeCol("verifymap",d=>{d[certId]={fid}})}
  return fid}
const verifyId=certId=>{const m=cols.verifymap&&cols.verifymap.data[certId];return m?m.fid:""};

/* ---- offline queue (drafts only; issuing needs a connection) ---- */
const QK="vsr_offline_q";
const qget=()=>{try{return JSON.parse(localStorage.getItem(QK)||"[]")}catch(e){return[]}};
const qset=a=>{try{localStorage.setItem(QK,JSON.stringify(a))}catch(e){}window.dispatchEvent(new Event("drive-queue"))};
function enqueue(col,id,obj,del){const q=qget();const exist=cols[col]&&cols[col].data[id]!==undefined;q.push({col,id,obj:obj||null,del:!!del,isNew:!exist,at:Date.now()});qset(q);
  if(cols[col]){if(del)delete cols[col].data[id];else cols[col].data[id]=obj;notify(col)}}
let flushing=false;
async function flush(){if(flushing||!navigator.onLine||!token&&!tc)return;const q=qget();if(!q.length)return;flushing=true;
  try{while(q.length){const op=q[0];let id=op.id,obj=op.obj;
    await writeCol(op.col,d=>{if(op.del){delete d[id];return}
      if(op.isNew&&d[id]!==undefined&&JSON.stringify((d[id].log||[])[0]||{})!==JSON.stringify(((obj&&obj.log)||[])[0]||{})){const nid=id+"-offline-"+Math.random().toString(36).slice(2,5);obj={...obj,certNo:(obj.certNo||"")+"-OFFLINE"};window.dispatchEvent(new CustomEvent("drive-conflict",{detail:obj.certNo}));id=nid}
      d[id]=obj});
    q.shift();qset(q)}}catch(e){/* try again later */}finally{flushing=false}}
window.addEventListener("online",()=>setTimeout(flush,800));setInterval(flush,30000);
const db={
  collection:name=>({onSnapshot:(cb,err)=>watch(name,cb,err)}),
  doc:path=>{const i=path.indexOf("/"),col=path.slice(0,i),id=path.slice(i+1);
    return{
      set:async obj=>{if(col==="verify"){await verifyFile(id,obj);return}
        const clean=JSON.parse(JSON.stringify(obj));
        if(!navigator.onLine){enqueue(col,id,clean,false);return}
        try{await writeCol(col,d=>{d[id]=clean})}catch(e){if(e&&e.offline){enqueue(col,id,clean,false);return}throw e}},
      delete:async()=>{if(col==="verify")return;if(!navigator.onLine){enqueue(col,id,null,true);return}try{await writeCol(col,d=>{delete d[id]})}catch(e){if(e&&e.offline){enqueue(col,id,null,true);return}throw e}},
      get:async()=>{if(col==="verify"){const f=verifyId(id);if(!f)return{exists:false,data:()=>null};const r=await api("files/"+f+"?alt=media&supportsAllDrives=true");return{exists:true,data:()=>r.json()}}
        await loadCol(col);const v=cols[col].data[id];return{exists:v!==undefined,data:()=>v}},
      onSnapshot:(cb,err)=>watch(col,s=>{const x=s.docs.find(d=>d.id===id);cb({exists:!!x,data:()=>x?x.data():undefined})},err)}}
};

/* ---- images (signature, graphs) ---- */
const blobCache={},blobPend={};
const PH="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
function blobReady(id){if(blobCache[id])return Promise.resolve(blobCache[id]);
  return blobPend[id]||(blobPend[id]=(async()=>{const b=await(await api("files/"+id+"?alt=media&supportsAllDrives=true")).blob();const u=URL.createObjectURL(b);blobCache[id]=u;
    document.querySelectorAll('img[src*="#bid:'+id+'"]').forEach(i=>i.src=u);return u})())}
window.BLOB=id=>{if(blobCache[id])return blobCache[id];blobReady(id).catch(()=>{});return PH+"#bid:"+id};
window.blobReady=blobReady;
const assets={upload:async(blob,o)=>{if(!navigator.onLine)throw new Error("offline — graphs and photos upload when you save again online");const af=await folder("Assets",root,true);const ext=(o&&o.type||"").includes("png")?"png":"jpg";
  const r=await multipart({name:"img_"+Date.now()+"."+ext,parents:[af]},blob);blobCache[r.id]=URL.createObjectURL(blob);return{id:r.id}}};

/* ---- downloads: normal browser download, or filing into Drive client folders ---- */
const clean=s=>String(s||"").replace(/[\\/:*?"<>|#%]+/g," ").replace(/\s+/g," ").trim().slice(0,80)||"Unnamed";
async function fileToDrive(clientName,filename,blob){const cf=await folder("Certificates",root,true);const sub=await folder(clean(clientName),cf,true);
  const ex=await list("name='"+q(filename)+"' and '"+sub+"' in parents and trashed=false","id");
  await multipart(ex.length?{}:{name:filename,parents:[sub]},blob,ex.length?ex[0].id:undefined);return clean(clientName)+" / "+filename}
const downloads={save:async o=>{const t=window.__toDrive;
  if(t){window.__toDrive=null;window.__driveLast=await fileToDrive(t.client,o.filename,o.data);return}
  const a=document.createElement("a");a.href=URL.createObjectURL(o.data);a.download=o.filename;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000)}};

/* ---- Zoho (via proxy, once deployed) ---- */
const mcp=CFG.ZOHO_PROXY?{server:name=>new Proxy({},{get:(_,tool)=>async input=>{const r=await fetch(CFG.ZOHO_PROXY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({server:name,tool,input})});if(!r.ok)throw new Error("Zoho proxy error "+r.status);return r.json()}})}:null;

async function backup(name,text){const bf=await folder("Backups",root,true);await multipart({name,parents:[bf]},new Blob([text],{type:"application/json"}));return name}

window.claude={use:async n=>({db,assets,downloads,user:{me:async()=>({id:email})},mcp})[n]||null,hot:null};
window.DRIVE={publicFile:verifyFile,queued:()=>qget().length,flush,signIn,setup,isAdminGoogle,email:()=>email,db,verifyId,fileToDrive,backup,cfg:CFG};
})();
