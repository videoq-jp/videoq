// Run through ego-browser nodejs with its existing Page and a local workerd
// fixture origin. This adversarial transport is never imported by the app.
export async function verifyCompleteFlight(page, origin, caseId) {
  await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`(() => {
    if(location.hostname!=='videoq-dashboard.localhost')return;
    const add=window.addEventListener;
    window.addEventListener=function(type,...args){const value=add.call(this,type,...args);if(type==='videoq:session-check')window.__fixtureRootListenerReady=true;return value;};
    const original=window.fetch.bind(window);
    window.fetch=(input,init)=>{
      const request=new Request(input,init);const id=window.__fixtureHoldNextFlight;
      if(!id||!new URL(request.url).pathname.endsWith('.rsc'))return original(input,init);
      window.__fixtureHoldNextFlight=null;
      request.signal.addEventListener('abort',()=>{window.__fixtureLateOriginalAbort=true;},{once:true});
      const headers=new Headers(request.headers);headers.set('X-VideoQ-Fixture-Hold',id);
      return original(new Request(request,{headers,signal:new AbortController().signal})).then(async response=>{
        const bytes=(await response.clone().arrayBuffer()).byteLength;
        window.__fixtureLateRead={id,bytes,status:response.status};return response;
      });
    };
  })();`});
  for(const[name,value]of[['better-auth.session_token','member'],['videoq.fixture.delay','none'],['videoq.fixture.revision','initial']])await page.cdp('Network.setCookie',{name,value,url:origin+'/',path:'/'});
  await page.goto(origin+'/en/');await page.waitForFunction(()=>window.__fixtureRootListenerReady,undefined,{timeout:5000});
  await page.evaluate(id=>{window.__fixtureHoldNextFlight=id;window.dispatchEvent(new Event('videoq:session-check'));},caseId);
  const control=origin+'/__fixture/held-flight?case='+caseId;let held;const deadline=Date.now()+4000;
  do{held=await(await fetch(control)).json();if(held?.phase==='ready')break;await new Promise(r=>setTimeout(r,20));}while(Date.now()<deadline);
  if(held?.phase!=='ready')throw new Error('Missing complete held Flight');
  await page.cdp('Network.setCookie',{name:'videoq.fixture.revision',value:'updated',url:origin+'/',path:'/'});
  await page.evaluate(()=>{window.__fixtureStalePaint=false;window.__fixtureFrames=0;window.__fixtureWatch=true;function sample(){const h=document.querySelector('h1');if(h?.textContent==='計測ユーザー'&&!h.closest('[hidden]'))window.__fixtureStalePaint=true;window.__fixtureFrames++;if(window.__fixtureWatch)requestAnimationFrame(sample)}window.dispatchEvent(new StorageEvent('storage',{key:'better-auth.message'}));requestAnimationFrame(sample);});
  try{await page.waitForFunction(()=>document.querySelector('h1')?.textContent==='更新後ユーザー'&&!document.querySelector('h1').closest('[hidden]'),undefined,{timeout:1500});}catch(error){
    // A superseding refresh can remain queued until the held response settles.
    if(!String(error).includes('page.waitForFunction timed out'))throw error;
  }
  const before=await page.evaluate(()=>({h1:document.querySelector('h1')?.textContent,hidden:!!document.querySelector('h1')?.closest('[hidden]'),state:window.__reactRouterDataRouter.state.revalidation,snapshot:window.__reactRouterDataRouter.state.loaderData.root.snapshot,aborted:window.__fixtureLateOriginalAbort}));
  await fetch(control,{method:'POST'});await page.waitForFunction(()=>!!window.__fixtureLateRead&&window.__reactRouterDataRouter.state.revalidation==='idle',undefined,{timeout:5000});
  const atRead=await page.evaluate(()=>window.__fixtureFrames);await page.waitForFunction(n=>window.__fixtureFrames>=n+5,atRead,{timeout:5000});
  const after=await page.evaluate(()=>{window.__fixtureWatch=false;return{h1:document.querySelector('h1')?.textContent,hidden:!!document.querySelector('h1')?.closest('[hidden]'),state:window.__reactRouterDataRouter.state.revalidation,snapshot:window.__reactRouterDataRouter.state.loaderData.root.snapshot,read:window.__fixtureLateRead,stalePaint:window.__fixtureStalePaint,frames:window.__fixtureFrames}});
  if(!before.aborted||after.read.id!==caseId||after.read.status!==200||after.read.bytes!==held.bytes||after.h1!=='更新後ユーザー'||after.hidden||after.stalePaint)throw new Error('Complete delayed Flight acceptance failed');
  return { held, before, after };
}
