import test from 'node:test';
import assert from 'node:assert/strict';
import {preferCurrentCodex,codexHome} from '../src/server/codex-install.mjs';
import {composeSite} from '../src/server/site-scenery.mjs';
import {checkProp} from '../src/contracts/assets.ts';
import {consumesAuthorAttempt,preflightFailure} from '../src/server/generation-recovery.mjs';
import {generationFailure} from '../src/contracts/generation-feedback.ts';

test('只在当前 PATH 的两份官方客户端中核对实际版本，不改变指定的命令或账号',async()=>{
  const local='D:\\Local';
  const older=local+'\\Programs\\OpenAI\\Codex\\bin\\codex.exe';
  const newer=local+'\\OpenAI\\Codex\\bin\\0c5c13f43ecf19fd\\codex.exe';
  const paths=[older,'E:\\studio\\codex.exe',newer,newer.toUpperCase()];
  const env={LOCALAPPDATA:local,Path:paths.map(f=>'"'+f.slice(0,-10)+'"').join(';')};
  const versions=[];
  const select=(file,options,exec=async exe=>{
    versions.push(exe);
    return exe===older?'codex-cli 0.99.12':'codex-cli 0.177.1';
  })=>preferCurrentCodex(file,options,exec,()=>true);
  assert.equal(await select(older,env),newer);
  assert.deepEqual(versions,[older,newer]);
  assert.equal(await select(older,{...env,RIVERSIDE_CODEX_BIN:older}),older);
  assert.equal(await select(paths[1],env),paths[1]);
  assert.equal(await select(newer,env),newer);
  assert.equal(await select(older,env,async()=>{throw Error('offline')}),older);
  assert.equal(codexHome({RIVERSIDE_CODEX_PROFILE_DIR:'A',CODEX_HOME:'B'}),'A');
  assert.equal(codexHome({CODEX_HOME:'B'}),'B');
});

test('未提交的档位检查或登录失败能重试，已提交和未知结果仍占用尝试次数',()=>{
  const a={kind:'author',providerCalls:[{phase:'authoring'}],runIdentity:{modelReported:null,
    effortRequested:'medium',effortApplied:null},error:'当前作者无法为 example 使用档位 medium。请选择支持的档位或使用默认设置。'};
  assert.equal(consumesAuthorAttempt(a),false);
  assert.equal(consumesAuthorAttempt({...a,turnSubmitted:123}),true);
  assert.equal(consumesAuthorAttempt({...a,error:'连接断开'}),true);
  assert.equal(preflightFailure(a,{authorEvent:'waiting_auth'}),'author_login');
  assert.equal(preflightFailure(a,{code:'unsupported_effort'}),'author_settings');
  assert.equal(preflightFailure({...a,usage:{}},{code:'effort_capability_unknown'}),undefined);
  assert.equal(consumesAuthorAttempt({...a,providerCalls:[{phase:'authoring'},{phase:'reviewing'}],storyReview:{},preflight:'author_settings'}),true);
  for(const code of ['author_login','author_settings']) assert.doesNotMatch(generationFailure('failed',[{code}]),/玩法/);
});

test('预检卡在本机额度时保留原有写作机会，已发出或无法确认的调用仍计数',()=>{
  const legacy={kind:'repair',error:'本次旅程的创作额度已用完。',validation:{kind:'validation',complete:true}};
  assert.equal(preflightFailure({kind:'author'},{budgetExhausted:true}),'author_quota');
  assert.equal(consumesAuthorAttempt(legacy),false);
  assert.equal(consumesAuthorAttempt({kind:'design_replan',preflight:'author_quota'}),false);
  const oldConnection={...legacy,providerCalls:[{phase:'repairing'}],error:'原作者的连接配置已更改。请用当前作者设置继续保留的草稿。'};
  assert.equal(consumesAuthorAttempt(oldConnection),false);
  assert.equal(consumesAuthorAttempt({...oldConnection,turnSubmitted:1}),true);
  const review={...oldConnection,kind:'local_copy',providerCalls:[{phase:'reviewing'}],storyReview:{started:1},artifact:{}};
  assert.equal(preflightFailure(review),'author_changed');
  assert.equal(preflightFailure({...review,storyReview:{started:1,providerTurnId:'issued'}}),undefined);
  for(const patch of [{error:'未知错误'},{validation:undefined},{sessionId:'known'},{firstDelta:1},{usage:{}},
    {providerCalls:[{phase:'repairing'}]},{artifact:{}},{patch:{}},{storyReview:{}},{turnSubmitted:1}])
    assert.equal(consumesAuthorAttempt({...legacy,...patch}),true);
});

test('珊瑚潮沟的第三块石头和第四种草边只换同规格外观，不返工、不改原稿和发布契约',()=>{
  const props=[['wall-fragment',1],['rock',1],['rock',2],['verge',3],['verge',2],['rock',3]]
    .map(([kind,variant],x)=>({x:x+4,y:6,kind,variant}));
  const site={width:24,height:17,props},before=structuredClone(site),result=composeSite(site,[]);
  assert.deepEqual(result.props,props.map((p,i)=>({...p,variant:[0,1,0,0,2,1][i]})));
  assert.deepEqual(composeSite(result,[]),result);
  assert.deepEqual(site,before);
  assert.throws(()=>checkProp(props[2],'published'),/asset_gap/);
  for(const bad of [{assetId:'decor'},{kind:'waypost'},{kind:'oak'},{variant:4},{variant:-1}])
    assert.throws(()=>composeSite({...site,props:[{...props[2],...bad}]},[]),/asset_gap/);
});

test('磨坊原稿的房屋和木桶各仅一款，编译时一次校正且不动原件与固定资源',()=>{
  const site={width:24,height:17,props:[{kind:'cottage',x:4,y:3,variant:1},{kind:'barrel',x:8,y:4,variant:1}]};
  const original=structuredClone(site);
  assert.deepEqual(composeSite(site,[]).props.map(p=>p.variant),[0,0]);
  assert.deepEqual(site,original);
  assert.throws(()=>checkProp(site.props[0],'manifest'),/asset_gap/);
  for(const prop of [{...site.props[0],assetId:'pinned'},{kind:'invalid',variant:1},{kind:'waypost',variant:2},
      {kind:'barrel',variant:-1}])
    assert.throws(()=>composeSite({...site,props:[prop]},[]),/asset_gap/);
});
