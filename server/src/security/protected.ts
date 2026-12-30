import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { realpath } from "node:fs/promises";
import type { ServerEnv } from "../config/env.js";
export const DEFAULT_PROTECTED_PATHS=["C:\\Users\\noobdenial\\Documents\\AI_Tools\\OpenCode\\GeoMeshy\\GeoMeshy","/home/dev/projects/geomeshy-src","/home/dev/projects/geomeshy-src/GeoMeshy"];
export interface ProtectedEntry{canonical:string;match:"prefix"|"exact";readsForbidden:boolean;deniedOperations:string[]}
export interface ProtectedSet{canonical:string[];entries?:ProtectedEntry[]}
async function canon(t:string){try{return await realpath(t)}catch{return resolve(t)}}
export async function loadProtectedPaths(env:ServerEnv):Promise<ProtectedSet>{
 const entries:ProtectedEntry[]=[];
 const add=async(p:string,match:"prefix"|"exact"="prefix",reads=false,ops=["write","out","upload","mkdir","delete","cwd"])=>{entries.push({canonical:await canon(p),match,readsForbidden:reads,deniedOperations:ops})};
 for(const p of DEFAULT_PROTECTED_PATHS)await add(p);
 if(env.geomeshyRepo)await add(env.geomeshyRepo);
 await add(join(env.dataDir,"secrets"),"prefix",true);
 const f=join(env.projectRoot,"config","protected-paths.json");
 if(existsSync(f)){
  let parsed:unknown;
  try{parsed=JSON.parse(readFileSync(f,"utf8"))}catch(e){throw new Error(`protected-paths.json unparsable, failing closed: ${(e as Error).message}`)}
  if(Array.isArray(parsed)){for(const e of parsed){if(typeof e!=="string")throw new Error("protected-paths: legacy entries must be strings");await add(e)}}
  else if(parsed&&typeof parsed==="object"&&Array.isArray((parsed as any).paths)){for(const e of (parsed as any).paths){if(typeof e!=="string")throw new Error("protected-paths: paths must be strings");await add(e)}}
  else if(parsed&&typeof parsed==="object"&&Array.isArray((parsed as any).entries)){
   const doc=parsed as any;
   if(doc.schema_version&&doc.schema_version!=="1.0.0")throw new Error(`protected-paths: unknown schema_version ${doc.schema_version}, failing closed`);
   const ids=new Set<string>();
   for(const e of doc.entries){
    if(!e||typeof e.id!=="string"||typeof e.pattern!=="string"||!e.pattern)throw new Error("protected-paths: entry missing id/pattern, failing closed");
    if(ids.has(e.id))throw new Error(`protected-paths: duplicate id ${e.id}`);ids.add(e.id);
    const plats:Array<string>=Array.isArray(e.platforms)?e.platforms:["any"];
    if(!plats.includes("any")&&!plats.includes(process.platform))continue;
    let p:string;
    switch(e.pattern_base??"absolute"){
     case "absolute":p=e.pattern;break;
     case "home":p=e.pattern.startsWith("~")?join(homedir(),e.pattern.slice(1).replace(/^[/\\]/,"")):join(homedir(),e.pattern);break;
     case "app_root":p=join(env.projectRoot,e.pattern);break;
     case "env":{const v=process.env[e.pattern];if(!v)continue;p=v;break}
     default:throw new Error(`protected-paths: unknown pattern_base ${e.pattern_base}`);
    }
    await add(p,e.match==="exact"?"exact":"prefix",e.reads_forbidden===true,Array.isArray(e.denied_operations)?e.denied_operations:undefined);
   }
   for(const d of doc.dynamic_sources??[]){
    const v=d?.env_var?process.env[d.env_var]:undefined;
    if(v)await add(v,"prefix",d.reads_forbidden===true,Array.isArray(d.denied_operations)?d.denied_operations:undefined);
   }
  } else throw new Error("protected-paths.json: unrecognized schema, failing closed");
 }
 const canonical=[...new Set(entries.filter(e=>e.match==="prefix").map(e=>e.canonical))];
 return {canonical,entries};
}
function inside(dir:string,cand:string,platform:NodeJS.Platform){const sep=platform==="win32"?"\\":"/";const a=platform==="win32"?dir.toLowerCase():dir;const b=platform==="win32"?cand.toLowerCase():cand;return a===b||b.startsWith(a.endsWith(sep)?a:a+sep)}
function eq(a:string,b:string,platform:NodeJS.Platform){return platform==="win32"?a.toLowerCase()===b.toLowerCase():a===b}
export function isProtectedPath(candidate:string,set:ProtectedSet,platform:NodeJS.Platform=process.platform):boolean{
 if(set.entries?.length)return set.entries.some(e=>e.match==="exact"?eq(e.canonical,candidate,platform):inside(e.canonical,candidate,platform));
 return set.canonical.some(e=>inside(e,candidate,platform));
}
export function isReadForbiddenPath(candidate:string,set:ProtectedSet,platform:NodeJS.Platform=process.platform):boolean{
 return (set.entries??[]).filter(e=>e.readsForbidden).some(e=>e.match==="exact"?eq(e.canonical,candidate,platform):inside(e.canonical,candidate,platform));
}
