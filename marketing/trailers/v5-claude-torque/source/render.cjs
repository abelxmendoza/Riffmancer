const { chromium } = require('playwright'); const fs=require('fs');
const D=__dirname; const scenes=[['learn_road',222],['own_it',76]];
(async()=>{const b=await chromium.launch({args:['--force-device-scale-factor=1']});const p=await b.newPage({viewport:{width:1920,height:1080}});
p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+D+'/src/trailer.html');await p.waitForFunction(()=>window.__READY__===true,null,{timeout:30000});
for(const [id,n] of scenes){fs.rmSync(`${D}/frames/${id}`,{recursive:true,force:true});fs.mkdirSync(`${D}/frames/${id}`,{recursive:true});
 for(let i=0;i<n;i++){await p.evaluate(([id,t])=>window.renderAt(id,t),[id,i/30]);await p.screenshot({path:`${D}/frames/${id}/${String(i).padStart(4,'0')}.jpg`,type:'jpeg',quality:92});}
 console.log(id,n)}
await b.close()})();
