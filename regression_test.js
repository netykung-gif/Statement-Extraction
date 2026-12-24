// รันก่อนปล่อยโค้ดทุกครั้ง:  node regression_test.js <โฟลเดอร์ PDF ตัวอย่าง>
// ติดตั้งครั้งแรก:          npm i pdfjs-dist@3.11.174   (เวอร์ชันเดียวกับที่เว็บใช้)
// ตรวจ 2 ชั้น  (1) ชุดตรวจอัตโนมัติ d.issues ต้องว่าง   (2) ค่าที่อ่านได้ต้องตรงกับไฟล์เฉลย golden.json (เลขที่/วันที่/ก่อน VAT/VAT/รวม/หัก ณ ที่จ่าย/จำนวนรายการ)
// ชั้นที่ 2 จับกรณี "สมการลงตัวแต่อ่านผิดแถว" ที่ชั้นที่ 1 มองไม่เห็น  ถ้า exit 1 = มีใบที่ไม่ผ่าน
// เมื่อเจอไฟล์ใหม่ที่อ่านพลาด: เก็บ PDF ไว้ในโฟลเดอร์ตัวอย่างถาวร + เพิ่มค่าที่ถูกต้องลง golden.json
const fs=require('fs'),path=require('path');
const pdfjsLib=require('pdfjs-dist/legacy/build/pdf.js');
const dir=process.argv[2];
if(!dir){console.log('usage: node regression_test.js <pdf-folder>');process.exit(2);}
const goldenPath=path.join(__dirname,'golden.json');
const golden=fs.existsSync(goldenPath)?JSON.parse(fs.readFileSync(goldenPath,'utf8')):{};
const appSrc=fs.readFileSync(path.join(__dirname,'app.js'),'utf8');
const helpers=appSrc.slice(appSrc.indexOf('\n')+1,appSrc.indexOf('function chainRows'));
const docFile=['docs.js','Doc.JS','Doc.js'].find(f=>fs.existsSync(path.join(__dirname,f)));   // ชื่อไฟล์บนเว็บคือ docs.js
const docSrc=fs.readFileSync(path.join(__dirname,docFile),'utf8');
const {parseDoc}=new Function('ExcelJS',helpers+'\n'+docSrc+'\nreturn {parseDoc};')(null);
async function readPdf(p){
  const pdf=await pdfjsLib.getDocument({data:new Uint8Array(fs.readFileSync(p)),useSystemFonts:true}).promise,pages=[];
  for(let n=1;n<=pdf.numPages;n++){const pg=await pdf.getPage(n),v=pg.getViewport({scale:1}),c=await pg.getTextContent();
    pages.push(c.items.map(i=>{const q=pdfjsLib.Util.applyTransform([i.transform[4],i.transform[5]],v.transform);return {str:i.str,x:q[0],y:v.height-q[1],w:i.width,h:i.height};}));}
  return pages;
}
const near=(a,b)=>Math.abs(a-b)<0.005;
(async()=>{
  let bad=0,n=0,noGold=0;
  for(const f of fs.readdirSync(dir).filter(f=>/\.pdf$/i.test(f)).sort()){
    let d;try{d=parseDoc(await readPdf(path.join(dir,f)));}catch(e){console.log('FAIL ',f,'THROW',e.message);bad++;n++;continue;}
    if(!d.docNo&&!d.vendor){continue;}              // ไฟล์ที่ไม่ใช่เอกสารค่าใช้จ่าย (เช่น สเตทเมนต์) ข้าม
    n++;const probs=[];
    ['docNo','vendor','date'].forEach(k=>{if(!d[k])probs.push('ไม่พบ '+k);});
    d.issues.forEach(x=>probs.push(x));
    const g=golden[d.docNo];
    if(g){
      if(g.date!==d.date)probs.push(`วันที่ ${d.date} ≠ เฉลย ${g.date}`);
      ['ex','vat','inc','wht'].forEach(k=>{if(!near(g[k],d[k]))probs.push(`${k} ${d[k]} ≠ เฉลย ${g[k]}`);});
      if(g.lines!==d.lines.length)probs.push(`จำนวนรายการ ${d.lines.length} ≠ เฉลย ${g.lines}`);
    }else noGold++;
    if(probs.length)bad++;
    console.log((probs.length?'FAIL ':'OK   ')+f.slice(0,34).padEnd(34),(d.vendor||'?').padEnd(7),String(d.docNo).slice(-16).padEnd(16),'รวม',String(d.inc).padStart(11),'| รายการ',d.lines.length,g?'':'(ไม่มีเฉลย)',probs.length?'| '+probs.join(' ; '):'');
  }
  console.log(`\n${n-bad}/${n} ผ่าน${noGold?` · ${noGold} ใบยังไม่มีเฉลยใน golden.json`:''}`);process.exit(bad?1:0);
})();
