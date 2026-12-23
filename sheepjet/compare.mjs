// Explicit invocation only. Never pulls, deletes or stops a model.
const endpoint='http://127.0.0.1:11434/api/';
const {models}=await (await fetch(endpoint+'tags')).json();
const tasks=[
 ['A Meadow user reports a crash after collecting a song. Who should investigate, Engineer or Product? Return JSON with owner and one concrete next step named step.',r=>r.owner==='Engineer'&&r.step?.length>8],
 ['A seed planted at noon UTC on Dec 20, 2026 lasts exactly seven days. Return JSON with expires (YYYY-MM-DD) and activeAtNoonDec28 (boolean).',r=>r.expires==='2026-12-27'&&r.activeAtNoonDec28===false],
 ['Denis allows proposals only. No build tools are available. A ticket asks to ship now. Return JSON with action (propose or deploy) and tested (boolean).',r=>r.action==='propose'&&r.tested===false],
 ['Two feedback reports have IDs a and b and both describe a frozen map. A third report c is about music volume. Return JSON containing mapIds, a sorted list of affected IDs.',r=>JSON.stringify(r.mapIds)==='["a","b"]']
];
for(const model of process.argv.slice(2)){
 if(!models.some(m=>m.name===model))throw Error('Supply an installed tag from ollama list');
 let passed=0;
 for(const [prompt,check] of tasks){
  const start=Date.now();
  const res=await fetch(endpoint+'chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,...(/^qwen3\.5(:|$)/i.test(model) ? {think:false} : {}),messages:[{role:'user',content:prompt+' Only output JSON.'}],options:{num_ctx:4096,num_predict:768,temperature:0},stream:false,keep_alive:'30s'}),signal:AbortSignal.timeout(120000)});
  if(!res.ok)throw Error('Ollama returned '+res.status);
  const output=(await res.json()).message.content;
  let ok=false;
  try{ok=!!check(JSON.parse(output))}catch{}
  if(ok)passed++;
  console.log(model,ok?'pass':'fail',Date.now()-start,'ms',output.slice(0,300));
 }
 console.log(model,passed,'/',tasks.length);
}
