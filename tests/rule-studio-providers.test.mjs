import test from 'node:test';
import assert from 'node:assert/strict';
import { Models } from '../rule-studio/providers.mjs';
import { Studio, DEFAULTS } from '../rule-studio/core.mjs';
import { Worker, schema } from '../rule-studio/worker.mjs';
import { execFileSync } from 'node:child_process';

test('OpenRouter uses a fixed HTTPS endpoint and strict schema; key never enters returned metadata',async () => {
  let request;
  const models = new Models({apiKey:'test-secret',fetcher:async (url,options)=>{
    request={url,...options};
    return Response.json({model:'vendor/model',choices:[{message:{content:JSON.stringify({text:'Wave to a mate.',source:'Mini-game',mechanic:'wave',seconds:10,history_id:null})},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:30,cost:0.001}});
  }});
  const result=await models.complete({...DEFAULTS,provider:'openrouter',model:'vendor/model'},[{role:'user',content:'Test song'}],schema);
  assert.equal(request.url,'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(request.headers.Authorization,'Bearer test-secret');
  const body=JSON.parse(request.body);
  assert.equal(body.response_format.json_schema.strict,true);
  assert.equal(body.provider.require_parameters,true); assert.equal(body.provider.data_collection,'deny');
  assert.equal(body.max_tokens,512); assert.equal(body.think,undefined);
  assert.equal(result.provider,'openrouter'); assert.equal(result.usage.cost,0.001);
  assert.ok(!JSON.stringify(result).includes('test-secret'));
});

test('missing key prevents hosted requests and provider errors never echo secrets',async () => {
  let called=false;
  const models=new Models({apiKey:'',fetcher:async()=>{called=true;}});
  await assert.rejects(models.complete({...DEFAULTS,provider:'openrouter',model:'vendor/model'},[],schema),/key missing/);
  assert.equal(called,false);
  const denied=new Models({apiKey:'secret',fetcher:async()=>new Response('secret echoed here',{status:401})});
  await assert.rejects(denied.complete({...DEFAULTS,provider:'openrouter',model:'vendor/model'},[],schema),e=>e.message.includes('401')&&!e.message.includes('secret'));
});

test('model discovery filters structured-output models and retains current prices',async () => {
  let calls=0;
  const models=new Models({fetcher:async()=>{calls++;return Response.json({data:[{id:'vendor/good',name:'Good',supported_parameters:['structured_outputs'],pricing:{prompt:'0.000001',completion:'0.000002'}},{id:'vendor/no-json',name:'No JSON',supported_parameters:[]}]});}});
  const rows=await models.catalogue('openrouter'); assert.equal(rows.length,1); assert.equal(rows[0].pricing.prompt,'0.000001');
  await models.catalogue('openrouter'); assert.equal(calls,1);
});

test('hosted key failure still generates the classic and preserves independent slot errors',async t => {
  const studio=new Studio(':memory:'); t.after(()=>studio.db.close());
  studio.settings({...DEFAULTS,provider:'openrouter',model:'vendor/model'});
  studio.put({year:2026,id:'song',name:'Sample',artist:'Example',artists:[],draft:'',sets:[],events:[],approved:null});
  studio.queue(2026,{song:'song'}); await new Worker(studio,{apiKey:''}).tick();
  const set=studio.get(2026,'song').sets[0];
  assert.equal(set.options.length,1); assert.equal(set.options[0].source,'Classic'); assert.equal(set.errors.length,2);
});

test('hosted generations keep model provenance and usage with every saved choice',async t => {
  const studio=new Studio(':memory:'); t.after(()=>studio.db.close()); let n=0;
  studio.settings({...DEFAULTS,provider:'openrouter',model:'vendor/trial'});
  studio.put({year:2026,id:'song',name:'Sample',artist:'Example',artists:[],draft:'',sets:[],events:[],approved:null});
  studio.queue(2026,{song:'song'});
  await new Worker(studio,{apiKey:'test-secret',fetcher:async()=>Response.json({model:'vendor/trial',choices:[{message:{content:JSON.stringify({text:`Make lucky pose ${++n}. Vote once.`,source:'Mini-game',mechanic:`pose ${n}`,seconds:20,history_id:null})}}],usage:{prompt_tokens:100,completion_tokens:30,cost:0.001}})}).tick();
  const song=studio.get(2026,'song'); assert.equal(song.sets[0].options.length,3);
  const choices=song.sets[0].options.filter(c=>c.provider==='openrouter'); assert.equal(choices.length,2);
  assert.equal(choices[0].model,'vendor/trial'); assert.equal(choices[0].usage.inputTokens,100);
  assert.ok(!JSON.stringify(song).includes('test-secret'));
});

test('Groq uses its own key and strict schema for GPT OSS, with bounded reasoning',async () => {
  let request;
  const models=new Models({groqKey:'fake-groq-secret',apiKey:'other-key',fetcher:async(url,options)=>{
    request={url,...options}; return Response.json({model:'openai/gpt-oss-20b',choices:[{message:{content:'{"text":"Wave once"}'}}],usage:{prompt_tokens:20,completion_tokens:10}});
  }});
  const result=await models.complete({...DEFAULTS,provider:'groq',model:'openai/gpt-oss-20b'},[],schema);
  assert.equal(request.url,'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(request.headers.Authorization,'Bearer fake-groq-secret');
  const body=JSON.parse(request.body); assert.equal(body.response_format.json_schema.strict,true);
  assert.equal(body.reasoning_effort,'low'); assert.equal(body.max_completion_tokens,1024); assert.equal(body.provider,undefined);
  assert.equal(result.provider,'groq'); assert.ok(!JSON.stringify(result).includes('fake-groq-secret'));
});

test('Groq generic JSON mode includes schema instructions; missing key makes no request',async () => {
  let body;
  const models=new Models({groqKey:'fake',fetcher:async(_url,options)=>{body=JSON.parse(options.body);return Response.json({choices:[{message:{content:'{"text":"Hello"}'}}]});}});
  await models.complete({...DEFAULTS,provider:'groq',model:'example-model'},[],schema);
  assert.equal(body.response_format.type,'json_object'); assert.match(body.messages.at(-1).content,/history_id/);
  await assert.rejects(new Models({groqKey:'',fetcher:async()=>{throw Error('Must not call');}}).catalogue('groq'),/key missing/);
});

test('rate-limit cooldown resumes the same set and retains the independent classic',async t => {
  const studio=new Studio(':memory:'); t.after(()=>studio.db.close()); let calls=0;
  studio.settings({...DEFAULTS,provider:'groq',model:'openai/gpt-oss-20b'});
  studio.put({year:2026,id:'song',name:'Sample',artist:'Example',artists:[],draft:'',sets:[],events:[],approved:null});
  studio.queue(2026,{song:'song'});
  const worker=new Worker(studio,{groqKey:'fake',fetcher:async()=>{
    calls++; if(calls===1)return new Response('rate limited',{status:429,headers:{'Retry-After':'1'}});
    return Response.json({model:'openai/gpt-oss-20b',choices:[{message:{content:JSON.stringify({text:`Make lucky pose ${calls}. Vote once.`,source:'Mini-game',mechanic:`pose ${calls}`,seconds:20,history_id:null})}}]});
  }});
  await worker.tick(); const first=studio.get(2026,'song').sets[0];
  assert.equal(first.options.length,1); assert.equal(first.errors.length,0); assert.ok(worker.retryAt>Date.now());
  assert.equal(studio.db.prepare('SELECT status FROM jobs LIMIT 1').get().status,'queued');
  await worker.tick(); assert.equal(calls,1);
  worker.retryAt=0; await worker.tick(); const song=studio.get(2026,'song');
  assert.equal(song.sets.length,1); assert.equal(song.sets[0].id,first.id); assert.equal(song.sets[0].options.length,3);
});

test('real provider environment file stays excluded from Git',()=>{
  assert.equal(execFileSync('git',['check-ignore','--no-index','rule-studio/.env'],{encoding:'utf8'}).trim(),'rule-studio/.env');
  assert.equal(execFileSync('git',['ls-files','--','rule-studio/.env'],{encoding:'utf8'}).trim(),'');
});
