import {runtimeName} from './runtime-profile.mjs';
import{nativeCommand}from'./native-command.mjs';
import {assertNativeLocalRoute,readSandboxRoute,isLocalRoute,localOnly} from './inference-policy.mjs';
import {execFile,spawn} from 'node:child_process';import {promisify} from 'node:util';import {readFile} from 'node:fs/promises';
const inferenceChildren=new Map();export function cancelPostOfficeInference(id){const controller=inferenceChildren.get(id);if(!controller)return false;controller.abort();return true;}
const exec=promisify(execFile);export const workshopSandbox=process.env.SANTA_SANDBOX||'';
let connectionCache=null,connectionAt=0,connectionPending=null;
export async function connection({refresh=false}={}){
 if(!connectionPending&&(refresh||!connectionCache?.verified||Date.now()-connectionAt>=60000)){
  connectionPending=readConnection().then(result=>{
   connectionCache=result;
   connectionAt=Date.now();
   return result;
  }).finally(()=>connectionPending=null);
 }
 if(!refresh&&connectionCache?.verified)return connectionCache;
 return connectionPending;
}

async function readConnection(){
 if(!/^[a-z][a-z0-9-]{1,40}$/.test(workshopSandbox)){
  return {ready:false,sandbox:null,message:'Set SANTA_SANDBOX to this installation’s existing NemoClaw sandbox.'};
 }
 try {
  const {stdout}=await exec('nemoclaw',['list','--json'],{timeout:20000,maxBuffer:1000000});
  const names=JSON.parse(stdout.slice(stdout.indexOf('{'))).sandboxes;
  if(!Array.isArray(names))throw Error('Invalid inventory');
  const ready=names.some(row=>(row.name||row.sandboxName)===workshopSandbox);
  return {verified:true,ready,sandbox:workshopSandbox,message:ready
   ? 'This installation owns its agents, model connection and workspace.'
   : 'NemoClaw does not list the configured sandbox '+workshopSandbox+'. Check nemoclaw list on the Spark and confirm SANTA_SANDBOX.'};
 } catch(error) {
  const message=error.code==='ENOENT'
   ? 'The Village service cannot find the NemoClaw CLI. Check the service PATH or start the Village with the Santa Claw launcher.'
   : 'NemoClaw did not return a usable sandbox inventory. Run nemoclaw list --json from the Village host and check the gateway status.';
  return {ready:false,sandbox:workshopSandbox,message};
 }
}
const configFailureMessages={
 inference:'Could not read the OpenClaw inference configuration inside the sandbox.',
 workspace:'Could not prepare the Claw’s workspace inside the OpenShell sandbox.',
 patch:'OpenClaw could not apply the Claw configuration inside the sandbox.'
};

function workshopConfigError(detail){
 if(detail.reason==='workshop_config'&&detail.cause==='admin_pairing'){
  const id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(detail.requestId||'')?detail.requestId:null;
  const request=id?'request '+id:'the pending local CLI device request';
  return Object.assign(Error('Approve '+request+' in the OpenClaw dashboard under Settings → Connections → Devices, then rerun the Workshop checks.'),{code:'admin_pairing_required',status:409});
 }
 const stages=['inference','workspace','patch'];
 const stage=stages.includes(detail.stage)?detail.stage:null;
 let message=stage?configFailureMessages[stage]:'The OpenShell sandbox could not start the Claw configuration.';
 if(detail.cause==='local_reference'){
  message='The sandbox did not receive its local inference credential reference from NemoClaw. Check the sandbox’s managed inference route.';
 }else if(detail.cause==='unsafe_path'){
  message+=' A managed workspace path was rejected. Check its ownership and layout.';
 }else if(detail.cause==='permission'){
  message+=' The sandbox denied a filesystem operation.';
 }else if(detail.cause==='missing'){
  message+=' A required file or executable was missing.';
 }else if(detail.cause==='timeout'){
  message+=' The operation timed out.';
 }
 return Object.assign(Error(message),{code:stage?'workshop_config_'+stage:'workshop_config_exec',status:503});
}

export async function call(payload,timeout=180){const controller=['mcp-infer','code-infer','vision-infer'].includes(payload.op)&&payload.runId?new AbortController():null;if(controller)inferenceChildren.set(payload.runId,controller);try{const runtime=await connection({refresh:payload.op==='check'});if(!runtime.ready)throw Object.assign(Error(runtime.message),{status:409});if(payload.op==='ask')await assertNativeLocalRoute();if((['mcp-infer','code-infer','vision-infer','model-catalog'].includes(payload.op)||runtimeName()==='hermes'&&['ask','runtime-probe'].includes(payload.op))){const route=await readSandboxRoute();if(localOnly()&&!isLocalRoute(route))throw Object.assign(Error('The Post Office challenge requires the managed local model route.'),{status:409});payload={...payload,model:route.model,provider:route.provider,endpoint:route.endpoint,agentRuntime:runtimeName()};}if(!/^[a-z][a-z0-9-]{1,40}$/.test(workshopSandbox))throw Object.assign(Error('Set this installation’s SANTA_SANDBOX before running an agent.'),{status:409});const resetSource=await readFile(new URL('../deploy/reset-workshop.cjs',import.meta.url),'utf8');const mcpInference=await readFile(new URL('../deploy/mcp-infer.cjs',import.meta.url),'utf8');const visionInference=await readFile(new URL('../deploy/vision-infer.cjs',import.meta.url),'utf8');const sourceInference=await readFile(new URL('../deploy/source-infer.cjs',import.meta.url),'utf8');const checkpoint=await readFile(new URL('../deploy/build-checkpoint.cjs',import.meta.url),'utf8');const guard=await readFile(new URL('../deploy/sandbox-files.cjs',import.meta.url),'utf8'),budget=await readFile(new URL('../deploy/inference-budget.cjs',import.meta.url),'utf8'),hermesWorker=await readFile(new URL('../deploy/hermes-worker.py',import.meta.url),'utf8'),code='const nativeInferenceTransport=(()=>{const module={exports:{}};'+await readFile(new URL('../deploy/native-inference-transport.cjs',import.meta.url),'utf8')+';return module.exports;})();\n'+'const hermesNetworkIntentSource='+JSON.stringify(await readFile(new URL('../deploy/network-intent.cjs',import.meta.url),'utf8'))+';\n'+'const hermesWorkerSource='+JSON.stringify(hermesWorker)+';\n'+'const resetWorkshop=(()=>{const module={exports:{}};'+resetSource+';return module.exports;})();\n'+'const inferPostOffice=(()=>{const module={exports:{}};'+mcpInference+';return module.exports;})();\n'+'const inferVision=(()=>{const module={exports:{}};'+visionInference+';return module.exports;})();\n'+'const inferSource=(()=>{const module={exports:{}};'+sourceInference+';return module.exports;})();\n'+'const saveBuildCheckpoint=(()=>{const module={exports:{}};'+checkpoint+';return module.exports;})();\n'+'const inferenceBudget=(()=>{const module={exports:{}};'+budget+';return module.exports;})();\n'+'const sandboxFiles=(()=>{const module={exports:{}};'+guard+';return module.exports;})();\n'+await readFile(new URL(runtimeName()==='hermes'?'../deploy/hermes-runner.cjs':'../deploy/private-runner.cjs',import.meta.url),'utf8');controller?.signal.throwIfAborted();return await new Promise((resolve,reject)=>{const p=spawn('nemoclaw',[workshopSandbox,'exec','--stdin','--no-tty','--timeout',String(timeout+15),'--',...nativeCommand(code)],{stdio:['pipe','pipe','pipe']});const abort=()=>p.kill('SIGTERM');controller?.signal.addEventListener('abort',abort,{once:true});let out='',err='',done=false;const finish=(e,v)=>{if(done)return;done=true;controller?.signal.removeEventListener('abort',abort);clearTimeout(timer);e?reject(e):resolve(v);};const timer=setTimeout(()=>{p.kill('SIGTERM');finish(Error('The sandbox request timed out. Saved work is retained.'));},(timeout+20)*1000);p.stdin.on('error',()=>{});p.stdin.end(JSON.stringify({...payload,timeout}));p.stdout.on('data',d=>{out+=d;if(out.length>18000000){p.kill('SIGTERM');finish(Error('Sandbox output exceeded its limit.'));}});p.stderr.on('data',d=>err=(err+d).slice(-2000));p.on('error',()=>finish(Error('Could not start the local NemoClaw CLI.')));p.on('close',c=>{if(c!==0){let detail={};try{const at=out.lastIndexOf('SANTA_FAILURE:');if(at>=0)detail=JSON.parse(out.slice(at+14).trim());}catch{}if(payload.op==='configure'&&runtimeName()==='openclaw')return finish(workshopConfigError(detail));const failure=Error(detail.reason==='hermes_runtime'?'Hermes '+(['validation','sdk_import','agent_initialization','model_turn','history','native_operation'].includes(detail.stage)?detail.stage:'runtime')+' failed ('+(/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(detail.errorType||'')?detail.errorType:'RuntimeError')+'). '+(['output_limit','context_limit','rate_limit','provider_auth','timeout','malformed_tool_call','invalid_response','iteration_limit','provider_rejected','native_interrupted','incomplete_turn'].includes(detail.cause)?'Native status: '+detail.cause.replaceAll('_',' ')+'. ':'')+'Saved files are retained. Check the installed SDK and managed inference route.':detail.reason==='agent_database_busy'?'Native OpenClaw still has this Claw’s database open. Finish native jobs and perform the documented OpenShell stop/start maintenance, then retry. The Claw has not been removed or released.':detail.reason==='admin_pairing_required'?'Native agent deletion requires operator CLI pairing. On the sandbox host, inspect openclaw devices list and approve this operator device with openclaw devices approve REQUEST_ID, then retry deletion.':detail.reason==='code_inference'?'The managed local model could not return a complete bounded source fragment. Saved checkpoints remain available for retry.':detail.reason==='source_output_limit'?'The local code draft reached its output limit. Retry with a smaller fragment; earlier checkpoints are retained.':detail.reason==='mcp_inference'?'The managed local model did not return a valid MCP decision. Check its local serving and tool-calling support, then retry the Post Office turn. Saved mail remains.':detail.reason==='tool_policy'?'The native profile has no callable tools under its current policy. Reapply the workshop configuration; this runtime requires a restricted read tool.':detail.reason==='provider_credential'?'The native inference credential reference could not be resolved. Run the sandbox checks to refresh its supervisor-issued local reference; provider secrets are never supplied by the agent.':detail.reason==='tool_loop'?'The agent repeated diagnostic tool calls instead of completing its assignment. Saved files are retained; use a focused assignment.':detail.reason==='timeout'?'The native agent turn timed out. Saved files are retained.':detail.reason==='context_limit'?'The request exceeded this local model’s context window. Reduce the reference notes, selected skills or source excerpts, then retry. Saved files are retained.':detail.reason==='output_limit'?'The model reached its '+detail.outputTokens+'-token output limit while generating a tool call. Use smaller file-writing steps or increase this model’s supported output budget.':detail.reason==='tool_call_incomplete'?'The model returned an incomplete or malformed tool call. Try smaller file-writing steps. Any saved work is retained.':/SANTA_EMPTY_RESPONSE/.test(out+err)?'The model returned no final text after tool execution. Saved files are retained.':/TIMEOUT|timed out/i.test(out+err)?'The model or tool timed out. Saved work is retained.':'The native agent operation failed. Inspect the private runtime logs.');failure.reason=detail.reason||(/SANTA_EMPTY_RESPONSE/.test(out+err)?'empty_response':'native_error');if(['admin_pairing_required','agent_database_busy'].includes(detail.reason))failure.status=409;try{const at=out.lastIndexOf('SANTA_FAILURE:');if(at>=0)failure.auditTools=JSON.parse(out.slice(at+14).trim()).tools;}catch{}return finish(failure);}try{const at=out.lastIndexOf('SANTA_RESULT:');if(at<0)throw Error();finish(null,JSON.parse(out.slice(at+13).trim()));}catch{finish(Error('Invalid response from the sandbox.'));}});});}finally{if(controller&&inferenceChildren.get(payload.runId)===controller)inferenceChildren.delete(payload.runId);}}
export const nativeId=id=>'sc-'+id.replaceAll('-','').slice(0,12);
