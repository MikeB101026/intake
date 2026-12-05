const fs=require('fs'),path=require('path');
const html=fs.readFileSync(path.resolve(__dirname,'..','index.html'),'utf8');
const ok=/const sig = new Map\(\);[\s\S]*?function renderList\(\)[\s\S]*?sig\.get\(b\.id\) !== html[\s\S]*?el\.replaceWith\(fresh\)/.test(html);
console.log(ok?'PASS v40_speed_render':'FAIL v40_speed_render');process.exit(ok?0:1);
