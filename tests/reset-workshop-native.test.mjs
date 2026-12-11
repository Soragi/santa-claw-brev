import{test}from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import path from'node:path';import os from'node:os';import reset from'../deploy/reset-workshop.cjs';
function fixture(){const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'santa-native-reset-'))),worker='sc-aaaaaaaaaaaa',hidden='sc-bbbbbbbbbbbb',entries={[worker]:{name:'Custom'},main:{name:'Native Santa channel'},'santa-manager':{name:'Santa'},'santa-reviewer':{name:'Snow Inspector'},unrelated:{name:'External agent'}};fs.mkdirSync(path.join(root,'agents'),{recursive:true});for(const id of [worker,hidden,'main','santa-manager','santa-reviewer','unrelated']){fs.mkdirSync(path.join(root,'workspace-'+id));fs.writeFileSync(path.join(root,'workspace-'+id,'output.txt'),'old data');fs.mkdirSync(path.join(root,'agents',id));}const file=path.join(root,'openclaw.json');fs.writeFileSync(file,JSON.stringify({secret:'provider-reference',agents:{entries}}));const deleted=[];const cp={execFileSync(cmd,args){assert.equal(cmd,'openclaw');assert.deepEqual(args.slice(0,2),['agents','delete']);const id=args[2],config=JSON.parse(fs.readFileSync(file));delete config.agents.entries[id];fs.writeFileSync(file,JSON.stringify(config));deleted.push(id);}};return{root,worker,hidden,file,cp,deleted,close(){fs.rmSync(root,{recursive:true,force:true});}};}
test('native reset removes only reserved workshop agents and files, preserving provider and unrelated native data',()=>{const f=fixture();try{const result=reset({confirm:'RESET ALL',projectAgents:[f.worker]},{root:f.root,cp:f.cp});assert.equal(result.removed,2);assert.deepEqual(f.deleted,[f.worker]);for(const id of [f.worker,f.hidden]){assert.equal(fs.existsSync(path.join(f.root,'workspace-'+id)),false);assert.equal(fs.existsSync(path.join(f.root,'agents',id)),false);}assert.equal(fs.existsSync(path.join(f.root,'workspace-santa-manager')),false);assert.equal(fs.existsSync(path.join(f.root,'workspace-santa-reviewer')),false);assert.equal(JSON.parse(fs.readFileSync(f.file)).agents.entries['santa-reviewer'].name,'Snow Inspector');for(const id of ['main','unrelated'])assert.equal(fs.readFileSync(path.join(f.root,'workspace-'+id,'output.txt'),'utf8'),'old data');assert.equal(JSON.parse(fs.readFileSync(f.file)).secret,'provider-reference');assert.doesNotThrow(()=>reset({confirm:'RESET ALL',projectAgents:[f.worker]},{root:f.root,cp:f.cp}));}finally{f.close();}});
test('native reset rejects non-workshop IDs and stops on a lease failure before removing files',()=>{const f=fixture();try{assert.throws(()=>reset({confirm:'RESET ALL',projectAgents:['main']},{root:f.root,cp:f.cp}),/Invalid/);assert.throws(()=>reset({confirm:'no',projectAgents:[]},{root:f.root,cp:f.cp}),/Invalid/);assert.throws(()=>reset({confirm:'RESET ALL',projectAgents:[f.worker]},{root:f.root,cp:{execFileSync(){throw Error('database lease still active');}}}),/lease/);assert.equal(fs.existsSync(path.join(f.root,'workspace-'+f.worker,'output.txt')),true);}finally{f.close();}});

test('cleanup unlinks a workshop symlink without following it into unrelated files',()=>{const f=fixture(),outside=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'santa-reset-outside-')));try{fs.writeFileSync(path.join(outside,'keep.txt'),'preserve');fs.rmSync(path.join(f.root,'workspace-'+f.worker),{recursive:true,force:true});fs.symlinkSync(outside,path.join(f.root,'workspace-'+f.worker));reset({confirm:'RESET ALL',projectAgents:[f.worker]},{root:f.root,cp:f.cp});assert.equal(fs.readFileSync(path.join(outside,'keep.txt'),'utf8'),'preserve');assert.equal(fs.existsSync(path.join(f.root,'workspace-'+f.worker)),false);}finally{f.close();fs.rmSync(outside,{recursive:true,force:true});}});

test('reset preflight uses a read-only OpenClaw call and emits only the scoped request ID',()=>{
 const f=fixture(),requestId='11111111-1111-4111-8111-111111111111';
 try{
  const blocked=reset.checkAccess({}, {root:f.root,cp:{execFileSync(command,args){
   assert.equal(command,'openclaw');
   assert.deepEqual(args,['gateway','call','exec.approvals.get','--json']);
   throw Object.assign(Error('probe failed'),{
    stderr:'scope upgrade pending approval (requestId: '+requestId+')',
    stdout:'private native output',
   });
  }}});
  assert.deepEqual(blocked,{ready:false,reason:'admin_pairing_required',requestId});
  assert.deepEqual(reset.checkAccess({}, {root:f.root,cp:{execFileSync(){return 'private native output';}}}),{ready:true});
  assert.equal(fs.existsSync(path.join(f.root,'workspace-'+f.worker,'output.txt')),true);
 }finally{f.close();}
});

test('fresh Spark setup can check reset access before the first custom agent is created',()=>{
 const f=fixture();
 try{
  const config=JSON.parse(fs.readFileSync(f.file));
  delete config.agents.entries[f.worker];
  fs.writeFileSync(f.file,JSON.stringify(config));
  let calls=0;
  const cp={execFileSync(){calls++;throw Object.assign(Error('probe timed out'),{stderr:'unavailable'});}};
  assert.deepEqual(reset.checkAccess({}, {root:f.root,cp}),{ready:true});
  assert.equal(calls,0);
  assert.deepEqual(reset.checkAccess({required:true}, {root:f.root,cp}),{ready:false,reason:'unverified'});
  assert.equal(calls,1);
 }finally{f.close();}
});
