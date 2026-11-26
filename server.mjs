import http from 'node:http';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {timingSafeEqual} from 'node:crypto';
import {demoFlights,matches,validateFlights,validateWatch} from './dist/core.js';
const root=fileURLToPath(new URL('.',import.meta.url)),dataDir=resolve(process.env.DATA_DIR||resolve(root,'data'));
const port=Number(process.env.PORT||4173),host=process.env.HOST||'127.0.0.1',feed=process.env.AWARD_FEED_URL;
const interval=Math.max(60,Number(process.env.POLL_SECONDS)||900)*1000;
let state={watches:[],flights:[],events:[],seen:[],lastSuccess:null,lastAttempt:null,lastError:null},queue=Promise.resolve(),polling=false;
await mkdir(dataDir,{recursive:true});
try{const saved=JSON.parse(await readFile(resolve(dataDir,'state.json'),'utf8'));state={...state,...saved};state.flights=validateFlights(state.flights);state.watches=state.watches.map(w=>({...validateWatch(w),id:w.id}));}catch(e){if(e.code!=='ENOENT')throw Error('Cannot read persisted state; fix or restore data/state.json before starting.');}
function persist(){const json=JSON.stringify(state);queue=queue.catch(()=>{}).then(async()=>{await writeFile(resolve(dataDir,'state.tmp'),json,{mode:0o600});await rename(resolve(dataDir,'state.tmp'),resolve(dataDir,'state.json'));});return queue;}
async function evaluate(){const seen=new Set(state.seen);for(const w of state.watches)for(const f of state.flights){if(f.seats<1||!matches(f,w))continue;const key=JSON.stringify([w.id,f.id,f.date,f.miles,f.seats]);if(seen.has(key))continue;seen.add(key);state.events.unshift({id:crypto.randomUUID(),watchId:w.id,at:new Date().toISOString(),flight:f});}state.events=state.events.slice(0,500);state.seen=[...seen].slice(-10000);await persist();}
export async function poll(){if(!feed||polling)return;polling=true;state.lastAttempt=new Date().toISOString();try{const url=new URL(feed);if(!['http:','https:'].includes(url.protocol))throw Error('Invalid feed URL');const response=await fetch(url,{headers:process.env.AWARD_FEED_TOKEN?{Authorization:`Bearer ${process.env.AWARD_FEED_TOKEN}`}:{},signal:AbortSignal.timeout(20000),redirect:'error'});if(!response.ok)throw Error('Feed HTTP '+response.status);const parts=[];let bytes=0;for await(const chunk of response.body){bytes+=chunk.length;if(bytes>5000000)throw Error('Feed exceeds 5 MB');parts.push(chunk);}state.flights=validateFlights(JSON.parse(Buffer.concat(parts).toString()));state.lastSuccess=new Date().toISOString();state.lastError=null;await evaluate();}catch{state.lastError='数据源更新失败，请检查 URL、授权与数据格式';await persist();}finally{polling=false;}}
function safeEqual(a,b){const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const app=http.createServer(async(req,res)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Cache-Control','no-store');const send=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};try{
 if(process.env.BASIC_AUTH_PASSWORD){const expected='Basic '+Buffer.from((process.env.BASIC_AUTH_USER||'milewatch')+':'+process.env.BASIC_AUTH_PASSWORD).toString('base64');if(!safeEqual(req.headers.authorization||'',expected)){res.setHeader('WWW-Authenticate','Basic realm="Milewatch", charset="UTF-8"');return send(401,{error:'Authentication required'});}}
 const url=new URL(req.url,'http://localhost');if(req.method!=='GET'&&req.method!=='HEAD'){if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return send(403,{error:'Cross-origin request rejected'});if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'JSON required'});}
 if(url.pathname==='/api/status')return send(200,{server:true,configured:!!feed,pollSeconds:interval/1000,lastSuccess:state.lastSuccess,lastAttempt:state.lastAttempt,lastError:state.lastError});
 if(url.pathname==='/api/flights')return send(200,{flights:feed?state.flights:demoFlights(),source:feed?'feed':'demo'});
 if(url.pathname==='/api/events')return send(200,{events:state.events});
 if(url.pathname==='/api/watches'){
 if(req.method==='GET')return send(200,{watches:state.watches});
 if(req.method!=='PUT')return send(405,{error:'Method not allowed'});
 let body='';for await(const part of req){body+=part;if(Buffer.byteLength(body)>100000)return send(413,{error:'Request too large'});}let next;try{const raw=JSON.parse(body);if(!Array.isArray(raw)||raw.length>50)throw Error();const ids=new Set();next=raw.map(w=>{if(typeof w.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(w.id)||ids.has(w.id))throw Error();ids.add(w.id);return {...validateWatch(w),id:w.id}});}catch{return send(400,{error:'Invalid watch list'});}state.watches=next;await evaluate();return send(200,{watches:state.watches});
 }
 if(!['GET','HEAD'].includes(req.method))return send(405,{error:'Method not allowed'});
 const name=url.pathname==='/'?'index.html':url.pathname.slice(1);if(!['index.html','app.js','core.js','style.css'].includes(name))return send(404,{error:'Not found'});const content=await readFile(resolve(root,'dist',name));res.writeHead(200,{'Content-Type':mime[name.slice(name.lastIndexOf('.'))]});res.end(req.method==='HEAD'?undefined:content);
 }catch{if(!res.headersSent)send(500,{error:'Server error'});else res.end();}});
app.listen(port,host,()=>console.log(`Milewatch: http://${host}:${port} (${feed?'configured feed':'demo data'})`));
await poll();const ticker=setInterval(poll,interval);const shutdown=()=>{clearInterval(ticker);app.close(()=>process.exit(0));setTimeout(()=>process.exit(0),3000).unref()};process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
