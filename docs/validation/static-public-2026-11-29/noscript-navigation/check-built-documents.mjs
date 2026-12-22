import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const require=createRequire(process.cwd()+'/apps/web/package.json');
const {parse}=require('parse5');
const results=[];
for(const file of readdirSync('apps/web/dist',{recursive:true}).filter(file=>file.endsWith('.html'))){
 const path='/'+file.replace(/\.html$/,'').replace(/(?:^|\/)index$/,'');
 const local=path.replace(/^\/en(?=\/|$)/,'')||'/';
 if(!/^\/(?:guides(?:\/[^/]+)?|terms|privacy|refund|legal|pricing)?\/?$/.test(local))continue;
 const html=readFileSync('apps/web/dist/'+file,'utf8');
 const tree=parse(html,{scriptingEnabled:false});
 let fallback;
 const walk=(node)=>{if(node.attrs?.some(a=>a.name==='data-public-navigation-fallback'))fallback=node;for(const child of node.childNodes??[])walk(child)};walk(tree);
 assert.ok(fallback,file);
 const links=fallback.childNodes.filter(n=>n.tagName==='a').map(n=>n.attrs.find(a=>a.name==='href')?.value);
 assert.ok(links.length>=6,file);
 assert.ok(!html.includes('操作デモの再生にはJavaScriptを有効にしてください'),file);
 results.push({file,links});
}
assert.ok(results.length>=22);
writeFileSync(fileURLToPath(new URL('./artifact-check.json',import.meta.url)),JSON.stringify({scope:'structural build artifact check with scripting disabled; not browser layout proof',documents:results},null,2)+'\n',{flag:'wx',mode:0o600});
console.log('Verified fallback links in',results.length,'built documents');
