import {appendFileSync} from 'node:fs';
import pg from 'pg';
const output=process.env.ITEM71_PHASE_PATH!;
const origin=performance.now();
export function mark(phase:string,edge='point') {
  appendFileSync(output,JSON.stringify({phase,edge,ms:Math.round((performance.now()-origin)*100)/100})+'\n');
}
export async function span<T>(phase:string,operation:()=>Promise<T>):Promise<T> {
  mark(phase,'start');try{return await operation();}finally{mark(phase,'end');}
}
let observer:pg.Client|undefined,timer:ReturnType<typeof setTimeout>|undefined,stopped=false;
export async function observe() {
  observer=new pg.Client({connectionString:process.env.PERSISTENCE_TEST_DATABASE_URL});
  await observer.connect();
  const sample=async()=>{
    if(stopped)return;
    try{
      const result=await observer!.query("SELECT state,wait_event_type,wait_event,count(*)::int AS count FROM pg_stat_activity WHERE backend_type='client backend' AND pid<>pg_backend_pid() GROUP BY state,wait_event_type,wait_event");
      appendFileSync(output,JSON.stringify({phase:'db.wait',ms:Math.round(performance.now()-origin),wait:result.rows})+'\n');
    }catch{mark('db.wait.unavailable');}
    if(!stopped)timer=setTimeout(sample,100);
  };
  void sample();
}
export async function stopObserve(){stopped=true;if(timer)clearTimeout(timer);await observer?.end();}
