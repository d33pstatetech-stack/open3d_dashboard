// Windows-only fixture smoke. Requires Edge, Node 26, free ports 5191 and 9229, and web dependencies.
import process from 'node:process';
import { setTimeout as pause } from 'node:timers/promises';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const home = dirname(fileURLToPath(import.meta.url));
const profile = mkdtempSync(resolve(home, 'node_modules/.edge-smoke-'));
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5191', '--strictPort'], { cwd: home, env: { ...process.env, VITE_API_MOCK: '1' }, stdio: 'inherit' });
const edge = spawn(process.env.EDGE_BIN ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9229', '--user-data-dir=' + profile, '--no-first-run', '--disable-background-networking', '--disable-extensions', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
let socket; let debug;
async function wait(fn, label) { for (let i=0; i<100; i++) { try { const v = await fn(); if (v) return v; } catch { /* Await readiness or ignore cleanup failure. */ } await pause(100); } throw new Error('Timed out: '+label); }
try {
  const [{webSocketDebuggerUrl: url}] = await wait(async () => { const r=await globalThis.fetch('http://127.0.0.1:9229/json/list'); const targets=await r.json(); return targets.filter(t => t.type === 'page').length && targets.filter(t => t.type === 'page'); }, 'Edge debug target');
  await wait(async () => (await globalThis.fetch('http://localhost:5191')).ok, 'Vite server');
  socket = new globalThis.WebSocket(url);
  await new Promise((r,j)=>{ socket.onopen=r; socket.onerror=j; });
  let id=0; const pending=new Map(); const browserErrors=[];
  socket.onmessage=(e)=>{ const data=JSON.parse(e.data); if(data.id) pending.get(data.id)?.(data); if(data.method==='Runtime.exceptionThrown') browserErrors.push(data.params.exceptionDetails.text); };
  const command=(method, params={})=>new Promise((r,j)=>{ const current=++id; pending.set(current,d=>{pending.delete(current); if (d.error) j(Error(d.error.message)); else r(d.result);}); socket.send(JSON.stringify({id:current,method,params})); });
  const read=async expression=>{const response=await command('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true}); if(response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description??'Eval failed'); return response.result.value;};
  debug = read; const until=(expression,label)=>wait(()=>read(expression),label);
  const click=(label)=>read(`Array.from(document.querySelectorAll('button')).find(e => e.textContent.trim() === ${JSON.stringify(label)}).click()`);
  const change=(label, value)=>read(`(()=>{const el=Array.from(document.querySelectorAll('label')).find(e=>Array.from(e.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()===${JSON.stringify(label)}).querySelector('select'); el.value=${JSON.stringify(value)}; el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await command('Runtime.enable'); await command('Page.bringToFront'); await command('Page.navigate',{url:'http://localhost:5191/'});
  for (const [tier, count] of [['Fast / Easy','4 commands / 3 controls'],['Balanced','8 commands / 26 controls'],['Advanced','18 commands / 100 controls']]) { await until(`document.body.innerText.includes('Command workbench')`,'commands rendered'); await click(tier); await until(`document.querySelector('[data-testid="tier-counts"]').textContent === ${JSON.stringify(count)}`,count); }
  await read(`document.querySelector('[data-param-id] button[aria-describedby]').focus()`);
  await until(`Array.from(document.querySelectorAll('[role="tooltip"]')).some(e=>e.innerText.includes('If you decrease it'))`,'keyboard tooltip');
  await read(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await until(`!Array.from(document.querySelectorAll('[role="tooltip"]')).some(e=>e.innerText.includes('If you decrease it'))`,'tooltip Escape');
  await click('Fast / Easy'); await change('Input 1 root','root_fixture');
  await until(`Array.from(document.querySelectorAll('option')).some(e => e.value === 'bad.geo')`,'fixture file listed');
  await change('Input 1','bad.geo'); await until(`document.body.innerText.includes('I reviewed and trust this input')`,'script confirmation');
  await read(`Array.from(document.querySelectorAll('label')).find(e=>e.textContent.includes('I reviewed and trust this input')).querySelector('input').click()`);
  await until(`Array.from(document.querySelectorAll('button')).some(e=>e.textContent==='Run build'&&!e.disabled)`,'run enabled');
  await click('Run build'); await until(`document.querySelector('[role="log"]')?.innerText.includes('Fixture job completed')`,'SSE output');
  await read(`location.hash='#files'`); await until(`Array.from(document.querySelectorAll('button')).some(e=>e.textContent==='robot.glb')`,'file browser');
  for (const name of ['robot.glb', 'robot.obj', 'robot.stl']) { await click(name); await until(`document.querySelector('main').innerText.includes('Dimensions (W × H × D)')`,name+' mesh'); await click('Close preview'); }
  await click('robot.json'); await until(`document.querySelector('[aria-label="JSON report"]').innerText.includes('Pass')`,'JSON pass report'); await click('Close preview');
  await click('bad.json'); await until(`document.querySelector('[aria-label="JSON report"]').innerText.includes('Fail')`,'JSON fail report'); await click('Close preview');
  await click('robot.html'); await until(`document.querySelector('iframe').getAttribute('sandbox')==='allow-scripts'`,'sandboxed HTML'); await click('Close preview');
  await click('robot.png'); await until(`document.querySelector('img[alt="Baseline"]')?.naturalWidth > 0`,'baseline PNG'); await click('Close preview');
  await read(`location.hash='#registry'`); await until(`document.body.innerText.includes('Ordered permissions')`,'registry'); await click('Add permission rule'); await click('Save permissions'); await until(`document.body.innerText.includes('Permissions saved.')`,'permissions saved'); await click('Preview export diff'); await until(`document.querySelector('dialog[open]')?.innerText.includes('Export diff')`,'export diff');
  if(browserErrors.length) throw Error(browserErrors.join('; '));
  process.stdout.write('PASS: fixture-mode Edge/CDP smoke (tiers, tooltip keyboard/Escape, run confirmation and SSE, GLB/OBJ/STL, JSON pass/fail, HTML sandbox, PNG, permissions, export dialog).\n');
} catch (e) { process.stderr.write(e.stack+'\n'); if (debug) process.stderr.write(JSON.stringify(await debug('({body:document.body?.innerText,url:location.href,active:document.activeElement?.outerHTML?.slice(0,400),tip:Array.from(document.querySelectorAll("[role=tooltip]")).at(-1)?.outerHTML})'))+'\n'); process.exitCode=1; }
finally { socket?.close(); spawn('taskkill',['/PID',String(edge.pid),'/T','/F'],{stdio:'ignore'}); vite.kill(); await pause(700); try {rmSync(profile,{recursive:true,force:true,maxRetries:3});} catch { /* Await readiness or ignore cleanup failure. */ } }







