pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const NUM="\\d{1,3}(?:,\\d{3})*\\.\\d{2}";
const ROW=new RegExp("^(\\d{2}/\\d{2}/\\d{2})\\s+(.+?)\\s+((?:"+NUM+"\\s+)+)(\\d{1,6})\\s*$");
const TYPE=/^(.*?\([A-Z]+\))\s*(.*)$/;
const TIME=/^(\d{2}:\d{2})\s*(.*)$/;

function groupLines(items){
  const rows=[];
  items.filter(i=>i.str.trim()!=="").sort((a,b)=>b.y-a.y||a.x-b.x).forEach(it=>{
    const r=rows.find(r=>Math.abs(r.y-it.y)<=3);
    if(r)r.items.push(it);else rows.push({y:it.y,items:[it]});
  });
  return rows.sort((a,b)=>b.y-a.y).map(r=>{
    r.items.sort((a,b)=>a.x-b.x);
    let s="",end=null;
    r.items.forEach(it=>{
      if(end!==null&&it.x-end>1.5)s+=" ";
      s+=it.str.trim();
      end=it.x+it.w;
    });
    return s.replace(/\s+/g," ").trim();
  });
}

function groupLinesA(items){
  // tolerance ปรับตามขนาดฟอนต์ของหน้านั้น (ใบ TikTok หน้ากว้าง 1190 ฟอนต์สูง 18 ชื่อรายการกับตัวเลขต่างกัน ~4.5 จุด
  // แต่ใบ Shopee/Lazada หน้ากว้าง 595 ฟอนต์ 10-13) ค่าคงที่ 3 จุดจึงใช้ได้กับบางเทมเพลตเท่านั้น
  const hs=items.filter(i=>i.str.trim()!==""&&i.h>0).map(i=>i.h).sort((a,b)=>a-b);
  const tol=Math.max(2,(hs.length?hs[hs.length>>1]:6)*0.5);
  const rows=[];
  items.filter(i=>i.str.trim()!=="").sort((a,b)=>b.y-a.y||a.x-b.x).forEach(it=>{
    const r=rows.find(r=>Math.abs(r.y-it.y)<=tol);
    if(r)r.items.push(it);else rows.push({y:it.y,items:[it]});
  });
  return rows.sort((a,b)=>b.y-a.y).map(r=>{
    r.items.sort((a,b)=>a.x-b.x);
    let s="",end=null;
    r.items.forEach(it=>{if(end!==null&&it.x-end>1.5)s+=" ";s+=it.str.trim();end=it.x+it.w;});
    return s.replace(/\s+/g," ").trim();
  });
}

function groupLinesX(items){
  const rows=[];
  items.filter(i=>i.str.trim()!=="").sort((a,b)=>b.y-a.y||a.x-b.x).forEach(it=>{
    const r=rows.find(r=>Math.abs(r.y-it.y)<=3);
    if(r)r.items.push(it);else rows.push({y:it.y,items:[it]});
  });
  return rows.sort((a,b)=>b.y-a.y).map(r=>{
    r.items.sort((a,b)=>a.x-b.x);
    let s="",end=null;
    r.items.forEach(it=>{if(end!==null&&it.x-end>1.5)s+=" ";s+=it.str.trim();end=it.x+it.w;});
    return {s:s.replace(/\s+/g," ").trim(),items:r.items};
  });
}

function chainRows(rows){
  const sg=r=>r.side==="dp"?1:-1,pb=r=>r.balance-sg(r)*r.amt;
  const segs=[];let cur=[rows[0]];
  for(let i=1;i<rows.length;i++){if(pb(rows[i])===rows[i-1].balance)cur.push(rows[i]);else{segs.push(cur);cur=[rows[i]];}}
  segs.push(cur);
  if(segs.length===1)return {rows,breaks:0,ordered:true};
  const used=new Set(),out=[];
  let start=segs.find((g,i)=>!segs.some((h,j)=>j!==i&&h[h.length-1].balance===pb(g[0])));
  while(start&&!used.has(start)){used.add(start);out.push(...start);const e=start[start.length-1].balance;start=segs.find(g=>!used.has(g)&&pb(g[0])===e);}
  return used.size===segs.length?{rows:out,breaks:segs.length-1,ordered:true,reordered:true}:{rows,breaks:segs.length-1,ordered:false};
}

function parseKrungthai(pages){
  const rows=[],warn=[],tot={};
  pages.forEach(raw=>{
    const L=groupLinesX(raw);
    const hd=k=>{const h=raw.find(i=>i.str.trim()===k);return h?h.x+h.w:null;};
    const wdR=hd("รายการถอน")||388,dpR=hd("รายการฝาก")||445;
    for(let i=0;i<L.length;i++){
      const l=L[i],T=/(รายการถอนทั้งหมด|รายการฝากทั้งหมด)\s+(\d+)\s+(\d{1,3}(?:,\d{3})*\.\d{2})/.exec(l.s);
      if(T){tot[T[1][7]==="ถ"?"wd":"dp"]={n:+T[2],sum:Math.round(parseFloat(T[3].replace(/,/g,""))*100)};continue;}
      const m=ROW.exec(l.s);
      if(!m)continue;
      const nums=l.items.filter(x=>new RegExp("^"+NUM+"$").test(x.str.trim()));
      if(nums.length<2)continue;
      const am=nums[nums.length-2],ar=am.x+am.w,amt=Math.round(parseFloat(am.str.replace(/,/g,""))*100),bal=Math.round(parseFloat(nums[nums.length-1].str.replace(/,/g,""))*100);
      const tm=/^\d{2}:\d{2}/.exec((L[i+1]||{s:""}).s);
      let time="",extra="";
      if(tm){const t=TIME.exec(L[i+1].s);time=t[1];extra=t[2];i++;}
      const mm=TYPE.exec(m[2]);
      rows.push({date:m[1],time,type:mm?mm[1]:m[2],details:((mm?mm[2]:"")+" "+extra).trim(),amt,balance:bal,branch:parseInt(m[4],10),side:Math.abs(ar-wdR)<Math.abs(ar-dpR)?"wd":"dp"});
    }
  });
  if(!rows.length)return {rows:[],opening:0};
  const ch=chainRows(rows),R=ch.rows,sg=r=>r.side==="dp"?1:-1;
  const open=R[0].balance-sg(R[0])*R[0].amt;
  let sw=0,sd=0,nw=0,nd=0,bad=0,prev=open;
  R.forEach(r=>{
    r.wd=r.side==="wd"?r.amt/100:null;r.dp=r.side==="dp"?r.amt/100:null;r.bal=r.balance/100;
    if(r.side==="wd"){sw+=r.amt;nw++;}else{sd+=r.amt;nd++;}
    if(prev+sg(r)*r.amt!==r.balance)bad++;
    prev=r.balance;
    const [dd,mm,yy]=r.date.split("/").map(Number);
    r.jsDate=new Date(Date.UTC(yy+2500-543,mm-1,dd));
  });
  if(ch.reordered)warn.push("ไฟล์นี้เรียงหน้าไม่ตามวันที่ ระบบจัดเรียงรายการใหม่ตามลำดับยอดคงเหลือ ("+ch.breaks+" จุดต่อ)");
  else if(!ch.ordered||bad)warn.push("ยอดคงเหลือไม่ต่อเนื่อง "+bad+" จุด กรุณาตรวจรายการ");
  if(tot.wd&&(tot.wd.sum!==sw||tot.wd.n!==nw))warn.push("ถอนที่อ่านได้ "+nw+" รายการ "+fmt(sw/100)+" ไม่ตรงท้ายสเตทเมนต์ "+tot.wd.n+" รายการ "+fmt(tot.wd.sum/100));
  if(tot.dp&&(tot.dp.sum!==sd||tot.dp.n!==nd))warn.push("ฝากที่อ่านได้ "+nd+" รายการ "+fmt(sd/100)+" ไม่ตรงท้ายสเตทเมนต์ "+tot.dp.n+" รายการ "+fmt(tot.dp.sum/100));
  return {rows:R,opening:open/100,warn};
}

const COLS={
  date:{h:"Date",w:12,fmt:"dd/mm/yyyy"},
  time:{h:"Time",w:8,fmt:"hh:mm"},
  type:{h:"Transaction Type",w:30},
  channel:{h:"Channel",w:22},
  details:{h:"Details / Ref",w:46},
  wd:{h:"Withdrawal (THB)",w:16,fmt:"#,##0.00",num:true},
  dp:{h:"Deposit (THB)",w:16,fmt:"#,##0.00",num:true},
  bal:{h:"Balance (THB)",w:18,fmt:"#,##0.00",num:true},
  tax:{h:"Tax (ภาษีหัก ณ ที่จ่าย)",w:14,fmt:"#,##0.00",num:true},
  branch:{h:"Branch",w:8},
  note:{h:"Note (บันทึกช่วยจำ)",w:30}
};

const KBANK_NUM=/^\d{1,3}(?:,\d{3})*\.\d{2}$/;

function fillKbank(row,items){
  items.forEach(i=>{
    const s=i.s;
    if(/^\d{2}:\d{2}$/.test(s)&&i.x<125){row.time=s;return;}
    if(KBANK_NUM.test(s)){
      const v=Math.round(parseFloat(s.replace(/,/g,""))*100);
      if(i.x+i.w>290)row.bal=v;else row.amt=v;
      return;
    }
    if(i.x<225)row.type.push(s);
    else if(i.x<402)row.channel.push(s);
    else row.details.push(s);
  });
}

function parseKasikorn(pages){
  const all=[];
  pages.forEach(items=>{
    const its=items.filter(i=>i.str.trim()!==""&&i.x>=60).map(i=>({x:i.x,y:i.y,w:i.w,s:i.str.trim()}));
    const lines=[];
    its.sort((a,b)=>b.y-a.y||a.x-b.x).forEach(it=>{
      const l=lines.find(l=>Math.abs(l.y-it.y)<=2);
      if(l)l.items.push(it);else lines.push({y:it.y,items:[it]});
    });
    lines.sort((a,b)=>b.y-a.y);
    let cur=null,lastY=0;
    lines.forEach(l=>{
      l.items.sort((a,b)=>a.x-b.x);
      const d=l.items.find(i=>i.x<100&&/^\d{2}-\d{2}-\d{2}$/.test(i.s));
      if(d){
        cur={date:d.s,time:"",type:[],channel:[],details:[],amt:null,bal:null};
        all.push(cur);
        fillKbank(cur,l.items.filter(i=>i!==d));
        lastY=l.y;
      }else if(cur&&lastY-l.y<=14){
        fillKbank(cur,l.items);
        lastY=l.y;
      }else cur=null;
    });
  });
  let opening=null;
  const rows=[];
  all.forEach(r=>{
    const type=r.type.join(" ");
    if(type.includes("ยอดยกมา")){if(opening===null)opening=r.bal;return;}
    if(r.bal===null)return;
    rows.push({time:r.time,type,channel:r.channel.join(" "),details:r.details.join(" "),amount:r.amt,balance:r.bal,dateStr:r.date});
  });
  if(opening===null&&rows.length){const f=rows[0];opening=f.type.includes("รับ")||f.type.includes("ฝาก")?f.balance-f.amount:f.balance+f.amount;}
  let prev=opening;const warn=[];
  rows.forEach(r=>{
    const d=r.balance-prev;
    if(d===r.amount){r.dp=r.amount/100;r.wd=null;}
    else if(d===-r.amount){r.wd=r.amount/100;r.dp=null;}
    else{if(d>=0){r.dp=d/100;r.wd=null;}else{r.wd=-d/100;r.dp=null;}warn.push("แถว "+r.dateStr+" "+r.type+" ยอดไม่ลงตัวกับยอดคงเหลือ");}
    r.bal=r.balance/100;
    const [dd,mm,yy]=r.dateStr.split("-").map(Number);
    r.jsDate=new Date(Date.UTC(2000+yy,mm-1,dd));
    prev=r.balance;
  });
  return {rows,opening:opening/100,warn};
}

function parseKtbHorizontal(pages){
  const RX=new RegExp("^(\\d{2})/(\\d{2})/(\\d{4})\\s+(\\d{2}:\\d{2})\\s+(\\S+)\\s+(.*?)\\s*("+NUM+")\\s+("+NUM+")\\s+("+NUM+")\\s*(.*)$");
  const V=x=>Math.round(parseFloat(x.replace(/,/g,""))*100),tail=l=>{const t=new RegExp("("+NUM+")\\s*$").exec(l);return t?V(t[1]):null;};
  const L=pages.flatMap(groupLines),rows=[];let open=null,cur=null,tw=null,td=null;
  L.forEach(l=>{
    const m=RX.exec(l);
    if(m){cur={dd:+m[1],mm:+m[2],yy:+m[3],time:m[4],type:m[5],details:m[6].trim(),channel:m[10].trim(),amt:V(m[7]),tax:V(m[8]),balance:V(m[9])};rows.push(cur);return;}
    if(/ยอดคงเหลือยกมา/.test(l)){open=tail(l);cur=null;return;}
    if(/ยอดยกไป/.test(l)){cur=null;return;}
    if(/รายการถอนเงิน/.test(l)&&tail(l)!=null){tw=tail(l);cur=null;return;}
    if(/รายการฝากเงิน/.test(l)&&tail(l)!=null){td=tail(l);cur=null;return;}
    if(!cur)return;
    const t=l.trim();
    if(/^\d{10,}$/.test(t.replace(/\s/g,"")))cur.details=(cur.details+" "+t).trim();
    else if(/^[A-Za-z][A-Za-z ]*$/.test(t))cur.channel=(cur.channel+" "+t).trim();
    else cur=null;
  });
  if(!rows.length)return {rows:[],opening:0};
  if(open==null)open=rows[0].balance-rows[0].amt;
  let prev=open,sw=0,sd=0;const warn=[];
  rows.forEach(r=>{
    const d=r.balance-prev;
    if(d===r.amt-r.tax){r.dp=r.amt/100;r.wd=null;sd+=r.amt;}
    else if(d===-r.amt||d===-r.amt-r.tax){r.wd=r.amt/100;r.dp=null;sw+=r.amt;}
    else{if(d>=0){r.dp=d/100;r.wd=null;sd+=d;}else{r.wd=-d/100;r.dp=null;sw+=-d;}warn.push("แถว "+r.dd+"/"+r.mm+"/"+r.yy+" "+r.type+" ยอดไม่ลงตัวกับยอดคงเหลือ");}
    r.tax=r.tax?r.tax/100:null;
    r.bal=r.balance/100;
    r.jsDate=new Date(Date.UTC(r.yy,r.mm-1,r.dd));prev=r.balance;
  });
  if(tw!=null&&tw!==sw)warn.push("ยอดถอนรวมที่อ่านได้ "+fmt(sw/100)+" ไม่ตรงกับท้ายสเตทเมนต์ "+fmt(tw/100));
  if(td!=null&&td!==sd)warn.push("ยอดฝากรวมที่อ่านได้ "+fmt(sd/100)+" ไม่ตรงกับท้ายสเตทเมนต์ "+fmt(td/100));
  return {rows,opening:open/100,warn};
}


// ---------- SCB (ไทยพาณิชย์) ใบแจ้งรายการบัญชีออมทรัพย์ "STATEMENT OF SAVING ACCOUNT" (PDF ตัวอักษรจริง) ----------
// 1 รายการ = 1 บรรทัด "วันที่ เวลา รหัส ช่องทาง จำนวนเงิน ยอดคงเหลือ DESC : ..." และบรรทัดถัดไป "NOTE : ..."
// จำนวนเงินมีคอลัมน์เดียว (Debit/Credit) แยกฝาก/ถอนจากยอดคงเหลือที่เปลี่ยน (ยืนยันซ้ำด้วยตำแหน่งขอบขวาของตัวเลข)
// ตรวจ 4 ชั้น: ยอดคงเหลือต่อเนื่องทุกแถว, ยอดยกมาทุกหน้าตรงกับยอดท้ายหน้าก่อน, ยอดรวมและจำนวนรายการเทียบท้ายสเตทเมนต์, มีท้ายสเตทเมนต์ครบ
function parseScb(pages){
  const V=x=>Math.round(parseFloat(x.replace(/,/g,""))*100);
  const RX=new RegExp("^(\\d{2})/(\\d{2})/(\\d{2})\\s+(\\d{2}:\\d{2})\\s+(\\S+)\\s+(\\S+)\\s+("+NUM+")\\s+("+NUM+")(?:\\s+DESC\\s*:\\s*(.*))?$");
  const BF=new RegExp("BROUGHT FORWARD\\)\\s*("+NUM+")\\s*$");
  const rows=[],warn=[];let open=null,lastBal=null,cur=null,noteOpen=false;
  const tot={};
  pages.forEach((raw,pi)=>{
    const hd=raw.find(i=>i.str.trim()==="Debit/Credit");
    const mid=hd?(hd.x+hd.w/2)+36:265;                 // ขอบขวาของตัวเลขที่เกินเส้นนี้ = เครดิต (เงินเข้า)
    const L=groupLinesX(raw);
    cur=null;
    L.forEach(l=>{
      const s=l.s,first=l.items[0]?l.items[0].x:0;
      let m;
      if((m=BF.exec(s))){
        const b=V(m[1]);
        if(open===null)open=b;
        else if(lastBal!==null&&b!==lastBal)warn.push("หน้า "+(pi+1)+": ยอดยกมา "+fmt(b/100)+" ไม่ตรงยอดท้ายหน้าก่อน "+fmt(lastBal/100)+" (อาจมีรายการตกหล่น)");
        cur=null;return;
      }
      if((m=RX.exec(s))){
        const am=l.items.find(i=>i.str.trim()===m[7]);
        cur={y:2000+ +m[3],mo:+m[2],d:+m[1],time:m[4],type:m[5],channel:m[6],amt:V(m[7]),balance:V(m[8]),
             details:(m[9]||"").trim(),note:"",credit:am?(am.x+am.w)>mid:null,page:pi+1};
        rows.push(cur);noteOpen=false;lastBal=cur.balance;return;
      }
      if((m=/TOTAL AMOUNTS \(Debit\)\s+(\S+)/.exec(s)))tot.wd=V(m[1]);
      else if((m=/TOTAL AMOUNTS \(Credit\)\s+(\S+)/.exec(s)))tot.dp=V(m[1]);
      else if((m=/TOTAL ITEMS\s+(\d+)\s+(\d+)/.exec(s))){tot.nw=+m[1];tot.nd=+m[2];}
      if(/^TOTAL /.test(s)){cur=null;return;}
      if(!cur)return;
      if((m=/^NOTE\s*:\s*(.*)$/.exec(s))){cur.note=m[1].trim()==="-"?"":m[1].trim();noteOpen=true;return;}
      // บรรทัดที่ตัดต่อจาก DESC/NOTE (เริ่มทางขวาของคอลัมน์รายละเอียด) ส่วนท้ายกระดาษ/หัวหน้าเริ่มทางซ้ายจึงไม่ถูกต่อ
      if(first>=390){if(noteOpen)cur.note=(cur.note+" "+s).trim();else cur.details=(cur.details+" "+s).trim();}
    });
  });
  if(!rows.length)return {rows:[],opening:0};
  if(open===null)open=rows[0].balance-(rows[0].credit?rows[0].amt:-rows[0].amt);
  let prev=open,sw=0,sd=0,nw=0,nd=0;
  rows.forEach(r=>{
    const d=r.balance-prev;let dep;
    if(d===r.amt)dep=true;
    else if(d===-r.amt)dep=false;
    else{dep=r.credit===null?d>=0:r.credit;warn.push("แถว "+String(r.d).padStart(2,"0")+"/"+String(r.mo).padStart(2,"0")+"/"+r.y+" "+r.time+" "+r.type+" ยอดไม่ลงตัวกับยอดคงเหลือ");}
    if(r.credit!==null&&r.credit!==dep)warn.push("แถว "+String(r.d).padStart(2,"0")+"/"+String(r.mo).padStart(2,"0")+"/"+r.y+" "+r.time+" ฝาก/ถอนจากยอดคงเหลือไม่ตรงกับตำแหน่งในตาราง กรุณาตรวจ");
    if(dep){r.dp=r.amt/100;r.wd=null;sd+=r.amt;nd++;}else{r.wd=r.amt/100;r.dp=null;sw+=r.amt;nw++;}
    r.bal=r.balance/100;r.jsDate=new Date(Date.UTC(r.y,r.mo-1,r.d));prev=r.balance;
  });
  if(tot.wd==null&&tot.dp==null)warn.push("ไม่พบยอดรวมท้ายสเตทเมนต์ (ไฟล์อาจไม่ครบทุกหน้า) จึงตรวจยอดรวมไม่ได้");
  if(tot.wd!=null&&(tot.wd!==sw||tot.nw!==nw))warn.push("ถอนที่อ่านได้ "+nw+" รายการ "+fmt(sw/100)+" ไม่ตรงท้ายสเตทเมนต์ "+tot.nw+" รายการ "+fmt(tot.wd/100));
  if(tot.dp!=null&&(tot.dp!==sd||tot.nd!==nd))warn.push("ฝากที่อ่านได้ "+nd+" รายการ "+fmt(sd/100)+" ไม่ตรงท้ายสเตทเมนต์ "+tot.nd+" รายการ "+fmt(tot.dp/100));
  return {rows,opening:open/100,warn};
}

const PARSERS=[
  {name:"Krungthai Statement Extraction",parse:parseKrungthai,keys:["date","time","type","details","wd","dp","bal","branch"]},
  {name:"Kasikorn Statement Extraction",parse:parseKasikorn,keys:["date","time","type","channel","details","wd","dp","bal"]},
  {name:"Horizontal Krungthai Statement Extraction",parse:parseKtbHorizontal,keys:["date","time","type","channel","details","wd","dp","tax","bal"]},
  {name:"SCB Statement Extraction",parse:parseScb,keys:["date","time","type","channel","details","note","wd","dp","bal"]}
];
let current=0,data=[],opening=0,fileName="statement",warnStm=[];

const $=id=>document.getElementById(id);
const fmt=n=>n==null?"":n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const dstr=d=>String(d.getUTCDate()).padStart(2,"0")+"/"+String(d.getUTCMonth()+1).padStart(2,"0")+"/"+d.getUTCFullYear();
const esc=s=>String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;");

// ---------- ตัวโหลดแอนิเมชัน: เหรียญ ฿ หมุนเด้ง + เหรียญเล็กร่วง (CSS ฝังในโค้ด ไม่ต้องแก้ index.html) ----------
const moneyLoader=(()=>{
  const css=`
.ml-wrap{display:flex;align-items:center;gap:18px;margin:14px 0;padding:14px 18px;border:1px dashed rgba(245,197,66,.5);border-radius:14px;background:rgba(245,197,66,.08)}
.ml-wrap[hidden]{display:none}
.ml-stage{position:relative;width:84px;height:84px;flex:none}
.ml-bounce{position:absolute;left:50%;bottom:14px;width:46px;height:46px;margin-left:-23px;animation:mlBounce 1.1s cubic-bezier(.3,.7,.4,1) infinite}
.ml-coin{width:100%;height:100%;border-radius:50%;display:grid;place-items:center;font:700 25px/1 "Segoe UI",Arial,sans-serif;color:#7a4b00;background:radial-gradient(circle at 32% 28%,#fff6c2,#f7cf4a 46%,#c98a00);box-shadow:inset 0 0 0 3px #e0a91c,inset 0 0 0 5px rgba(255,255,255,.35),0 0 14px rgba(245,197,66,.55);animation:mlSpin 1.1s linear infinite}
.ml-shadow{position:absolute;left:50%;bottom:4px;width:40px;height:8px;margin-left:-20px;border-radius:50%;background:rgba(0,0,0,.35);filter:blur(2px);animation:mlShadow 1.1s cubic-bezier(.3,.7,.4,1) infinite}
.ml-spark{position:absolute;top:-4px;font:700 13px/1 "Segoe UI",Arial,sans-serif;font-style:normal;color:#f5c542;opacity:0;animation:mlFall 2.4s ease-in infinite}
.ml-s1{left:6px}.ml-s2{left:38px;animation-delay:.8s}.ml-s3{left:66px;animation-delay:1.6s}
.ml-text{min-width:0}.ml-text b{display:block;font-size:15px}
.ml-text small{display:block;margin-top:3px;opacity:.75;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60vw}
.ml-dots i{font-style:normal;opacity:.2;animation:mlBlink 1.2s infinite}.ml-dots i:nth-child(2){animation-delay:.2s}.ml-dots i:nth-child(3){animation-delay:.4s}
@keyframes mlSpin{from{transform:perspective(300px) rotateY(0)}to{transform:perspective(300px) rotateY(360deg)}}
@keyframes mlBounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-26px)}}
@keyframes mlShadow{0%,100%{transform:scaleX(1);opacity:.5}50%{transform:scaleX(.55);opacity:.2}}
@keyframes mlFall{0%{transform:translateY(0);opacity:0}15%{opacity:1}100%{transform:translateY(62px) rotate(40deg);opacity:0}}
@keyframes mlBlink{40%{opacity:1}}
@keyframes mlPulse{50%{opacity:.55}}
@media (prefers-reduced-motion:reduce){.ml-bounce,.ml-shadow,.ml-spark{animation:none}.ml-coin{animation:mlPulse 1.6s ease-in-out infinite}}`;
  const st=document.createElement("style");st.textContent=css;document.head.appendChild(st);
  const el=document.createElement("div");
  el.className="ml-wrap";el.hidden=true;el.setAttribute("role","status");el.setAttribute("aria-live","polite");
  el.innerHTML='<div class="ml-stage"><i class="ml-spark ml-s1">฿</i><i class="ml-spark ml-s2">฿</i><i class="ml-spark ml-s3">฿</i><div class="ml-bounce"><div class="ml-coin">฿</div></div><div class="ml-shadow"></div></div>'
    +'<div class="ml-text"><b><span class="ml-title">กำลังนับเงิน</span><span class="ml-dots"><i>.</i><i>.</i><i>.</i></span></b><small class="ml-sub"></small></div>';
  const anchor=$("status");
  if(anchor&&anchor.parentNode)anchor.parentNode.insertBefore(el,anchor);else document.body.appendChild(el);
  const T=el.querySelector(".ml-title"),S=el.querySelector(".ml-sub");
  let fileInfo="",pageInfo="",t0=0;
  const sub=()=>{S.textContent=[fileInfo,pageInfo].filter(Boolean).join(" · ");};
  return {
    show(){t0=Date.now();fileInfo="";pageInfo="";T.textContent="กำลังนับเงิน";sub();el.hidden=false;},
    file(i,n,name){fileInfo=(n>1?"ไฟล์ "+i+"/"+n+" · ":"")+name;pageInfo="";sub();},
    page(p,total){pageInfo="หน้า "+p+"/"+total;sub();},
    title(t){T.textContent=t;},
    // ให้แสดงอย่างน้อย ~0.6 วินาที ไม่ให้วาบหาย และให้เบราว์เซอร์วาดภาพก่อนเริ่มคำนวณหนัก
    hold(){return new Promise(r=>setTimeout(r,Math.max(30,600-(Date.now()-t0))));},
    hide(){el.hidden=true;}
  };
})();


const GROUPS=[
  {g:"💰 รายได้",items:[{n:"Shopee",k:"shp"},{n:"Lazada",k:"lzd"}]},
  {g:"🧾 ค่าใช้จ่าย",items:[{n:"Shopee / SPX",k:"exp",v:["Shopee","SPX"]},{n:"Lazada",k:"exp",v:["Lazada"]},{n:"TikTok",k:"exp",v:["TikTok"]}]},
  {g:"🏦 สเตทเมนต์",items:[{n:"Vertical Krungthai",k:"stmt",p:0},{n:"Horizontal Krungthai",k:"stmt",p:2},{n:"กสิกรไทย",k:"stmt",p:1},{n:"ไทยพาณิชย์ แนวตั้ง (SCB)",k:"stmt",p:3}]}
];
let sel=[1,0],docs=[],lzdRes=null,shpRes=[];
const item=()=>GROUPS[sel[0]].items[sel[1]];
function buildMenu(){
  reset();
  const m=$("menu");m.innerHTML="";
  GROUPS.forEach((g,gi)=>{
    const d=document.createElement("details");d.open=gi===sel[0];
    d.innerHTML="<summary>"+g.g+"</summary>";
    g.items.forEach((it,ii)=>{
      const b=document.createElement("button");
      b.textContent=it.n;b.className=gi===sel[0]&&ii===sel[1]?"on":"";
      b.onclick=()=>{sel=[gi,ii];if(it.k==="stmt")current=it.p;buildMenu();};
      d.appendChild(b);
    });
    m.appendChild(d);
  });
  const it=item();
  $("title").textContent=GROUPS[sel[0]].g+" › "+it.n;
  $("file").multiple=it.k!=="stmt";
  $("drop").style.display=it.k==="soon"?"none":"";
  if(it.k==="soon")$("status").textContent="ตัวอ่านรายงานรายได้ Shopee อยู่ระหว่างพัฒนา (ใช้แอป Streamlit เดิมไปก่อน)";
}
function reset(){
  data=[];
  $("result").hidden=true;
  $("status").textContent="";
  $("status").className="status";
  $("file").value="";
}

async function readPdf(buf){
  const pdf=await pdfjsLib.getDocument({data:buf}).promise;
  const pages=[];
  for(let n=1;n<=pdf.numPages;n++){
    const pg=await pdf.getPage(n),v=pg.getViewport({scale:1}),c=await pg.getTextContent();
    pages.push(c.items.map(i=>{const p=pdfjsLib.Util.applyTransform([i.transform[4],i.transform[5]],v.transform);return {str:i.str,x:p[0],y:v.height-p[1],w:i.width,h:i.height};}));
    moneyLoader.page(n,pdf.numPages);
  }
  return pages;
}

async function handleStmt(file){
  if(!file)return;
  reset();
  fileName=file.name.replace(/\.pdf$/i,"");
  moneyLoader.show();moneyLoader.file(1,1,file.name);
  try{
    const pages=await readPdf(await file.arrayBuffer());
    moneyLoader.title("กำลังตรวจยอดและสรุปผล");
    await moneyLoader.hold();
    const out=PARSERS[current].parse(pages);
    data=out.rows;opening=out.opening;warnStm=out.warn||[];
    if(!data.length){$("status").textContent="ไม่พบรายการในไฟล์นี้ (เลือกเมนูให้ตรงกับธนาคารหรือยัง?)";$("status").className="status err";return;}
    show();
  }catch(e){
    $("status").textContent="อ่านไฟล์ไม่สำเร็จ: "+e.message;
    $("status").className="status err";
  }finally{moneyLoader.hide();}
}

function cellVal(r,k){
  if(k==="date")return dstr(r.jsDate);
  if(COLS[k].num)return fmt(r[k]);
  return esc(r[k]);
}

function show(){
  const keys=PARSERS[current].keys;
  const wd=data.reduce((s,r)=>s+(r.wd||0),0),dp=data.reduce((s,r)=>s+(r.dp||0),0);
  $("status").textContent="อ่านสำเร็จ";
  $("cards").innerHTML=[["จำนวนรายการ",data.length.toLocaleString()],["ยอดยกมา",fmt(opening)],["ถอนรวม",fmt(wd)],["ฝากรวม",fmt(dp)],["ยอดคงเหลือสุดท้าย",fmt(data[data.length-1].bal)]]
    .map(c=>`<div class="card"><small>${c[0]}</small><b>${c[1]}</b></div>`).join("");
  $("tbl").innerHTML="<tr>"+keys.map(k=>`<th>${COLS[k].h}</th>`).join("")+"</tr>"+data.slice(0,500).map(r=>
    "<tr>"+keys.map(k=>`<td${COLS[k].num?' class="n"':""}>${cellVal(r,k)}</td>`).join("")+"</tr>").join("");
  $("note").textContent=(data.length>500?"แสดง 500 รายการแรก ไฟล์ Excel มีครบทุกรายการ ":"")+(warnStm.length?"⚠ "+warnStm.join(" | "):"");$("note").style.color=warnStm.length?"#d93025":"";
  $("result").hidden=false;
}

function buildWorkbook(rows,open,keys){
  const wb=new ExcelJS.Workbook();
  const sm=wb.addWorksheet("Summary");
  const ws=wb.addWorksheet("Transactions",{views:[{state:"frozen",ySplit:1}]});
  const L=k=>String.fromCharCode(65+keys.indexOf(k));
  const ckCol=String.fromCharCode(65+keys.length);
  ws.columns=keys.map(k=>({header:COLS[k].h,width:COLS[k].w})).concat([{header:"Balance Check",width:14}]);
  ws.getRow(1).eachCell(c=>{c.font={name:"Arial",bold:true,color:{argb:"FFFFFFFF"}};c.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF1F4E78"}};c.alignment={horizontal:"center",vertical:"middle",wrapText:true};});
  let prevBal=open;
  rows.forEach((r,i)=>{
    const n=i+2;
    const [h,m]=r.time?r.time.split(":").map(Number):[0,0];
    const prev=i===0?"Summary!$B$3":L("bal")+(n-1);
    const hasTax=keys.includes("tax"),ok=Math.abs(prevBal-(r.wd||0)+(r.dp||0)-(hasTax?r.tax||0:0)-r.bal)<0.005;
    const vals=keys.map(k=>k==="date"?r.jsDate:k==="time"?(r.time?(h*60+m)/1440:null):r[k]);
    vals.push({formula:`IF(ROUND(${prev}-N(${L("wd")}${n})+N(${L("dp")}${n})${hasTax?"-N("+L("tax")+n+")":""}-${L("bal")}${n},2)=0,"OK","CHECK")`,result:ok?"OK":"CHECK"});
    ws.addRow(vals);
    prevBal=r.bal;
  });
  const last=rows.length+1;
  ws.eachRow((row,rn)=>{if(rn>1){row.eachCell(c=>c.font={name:"Arial",size:10});
    keys.forEach((k,j)=>{if(COLS[k].fmt)row.getCell(j+1).numFmt=COLS[k].fmt;});}});
  ws.autoFilter={from:"A1",to:ckCol+last};
  const wd=rows.reduce((s,r)=>s+(r.wd||0),0),dp=rows.reduce((s,r)=>s+(r.dp||0),0);
  const cl=rows[rows.length-1].bal,tx=keys.includes("tax"),txs=r2(rows.reduce((a,r)=>a+(r.tax||0),0));
  [
    ["Statement Summary"],[],
    ["Opening balance (THB)",open],
    ["Total withdrawals (THB)",{formula:`SUM(Transactions!${L("wd")}2:${L("wd")}${last})`,result:wd}],
    ["Total deposits (THB)",{formula:`SUM(Transactions!${L("dp")}2:${L("dp")}${last})`,result:dp}],
    ["Closing balance (calc)",{formula:"B3-B4+B5"+(tx?`-SUM(Transactions!${L("tax")}2:${L("tax")}${last})`:""),result:cl}],
    ["Closing balance (statement)",{formula:`Transactions!${L("bal")}${last}`,result:cl}],
    ["Difference",{formula:"ROUND(B6-B7,2)",result:0}],
    ["Withdrawal count",{formula:`COUNT(Transactions!${L("wd")}2:${L("wd")}${last})`,result:rows.filter(r=>r.wd).length}],
    ["Deposit count",{formula:`COUNT(Transactions!${L("dp")}2:${L("dp")}${last})`,result:rows.filter(r=>r.dp).length}],
    ["Rows failing balance check",{formula:`COUNTIF(Transactions!${ckCol}2:${ckCol}${last},"CHECK")`,result:0}]
  ].forEach(r=>sm.addRow(r));
  if(tx){sm.addRow(["Total tax withheld",{formula:`SUM(Transactions!${L("tax")}2:${L("tax")}${last})`,result:txs}]);sm.getCell("B12").numFmt="#,##0.00";}
  sm.columns=[{width:34},{width:20}];
  sm.eachRow((row,rn)=>{row.eachCell(c=>c.font={name:"Arial",size:rn===1?14:10,bold:rn===1});
    if(rn>=3&&rn<=8)row.getCell(2).numFmt="#,##0.00";});
  sm.getCell("B3").font={name:"Arial",size:10,color:{argb:"FF0000FF"}};
  return wb;
}

async function exportStmt(){
  const wb=buildWorkbook(data,opening,PARSERS[current].keys);
  const buf=await wb.xlsx.writeBuffer();
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  a.download=fileName+".xlsx";
  a.click();
  URL.revokeObjectURL(a.href);
}


function renderTable(head,rows,numIdx){
  $("tbl").innerHTML="<tr>"+head.map(h=>"<th>"+h+"</th>").join("")+"</tr>"+rows.slice(0,500).map(r=>"<tr>"+r.map((v,i)=>"<td"+(numIdx.includes(i)?' class="n"':"")+">"+(numIdx.includes(i)?fmt(v):esc(v))+"</td>").join("")+"</tr>").join("");
}
function cards(list){$("cards").innerHTML=list.map(c=>'<div class="card"><small>'+c[0]+"</small><b>"+c[1]+"</b></div>").join("");}
function warn(msgs){$("note").textContent=msgs.join(" | ");$("note").style.color=msgs.length?"#d93025":"";}

function showDocs(out,it){
  docs=[];const seen=new Set(),msgs=[];let dup=0;
  out.forEach(o=>{
    if(!o.pages.some(pg=>pg.some(i=>i.str.trim()!=="")))
      {msgs.push("ไม่มีข้อความในไฟล์ (น่าจะเป็นไฟล์สแกน/ภาพ ระบบรองรับเฉพาะ PDF ที่มีตัวอักษรจริง): "+o.f);return;}
    const d=parseDoc(o.pages);d.file=o.f;
    if(!d.docNo||!d.vendor||!d.date){msgs.push("อ่านไม่ได้: "+o.f);return;}
    if(!it.v.includes(d.vendor)){msgs.push("ข้าม (ไม่ใช่เอกสาร "+it.n+"): "+o.f);return;}
    if(seen.has(d.docNo)){dup++;return;}
    seen.add(d.docNo);docs.push(d);
  });
  if(!docs.length){$("status").textContent="ไม่พบเอกสารที่ใช้ได้ในเมนูนี้";$("status").className="status err";warn(msgs);$("result").hidden=false;$("cards").innerHTML="";$("tbl").innerHTML="";return;}
  docs.sort((a,b)=>a.date.localeCompare(b.date)||a.docNo.localeCompare(b.docNo));
  docs.filter(d=>d.issues.length).forEach(d=>msgs.push("ต้องตรวจ "+d.docNo+": "+d.issues.join(", ")));
  const okDocs=docs.filter(d=>!d.issues.length),badDocs=docs.filter(d=>d.issues.length);
  const S=k=>r2(okDocs.reduce((s,d)=>s+d[k],0));
  {const bad=docs.filter(d=>d.issues.length).length;$("status").textContent="อ่านสำเร็จ "+docs.length+" เอกสาร"+(dup?" (ตัดไฟล์ซ้ำ "+dup+")":"")+(bad?" · ต้องตรวจ "+bad+" ใบ":" · ผ่านการตรวจอัตโนมัติทุกใบ");$("status").className=bad?"status err":"status";}
  const nt=t=>okDocs.filter(d=>d.type===t).length;
  cards([["เอกสารที่ผ่านตรวจ",okDocs.length],["ประเภท","บริการ "+nt("ค่าบริการ")+" · ขนส่ง "+nt("ค่าขนส่ง")+" · ลดหนี้ "+nt("ใบลดหนี้")],["ก่อน VAT",fmt(S("ex"))],["VAT",fmt(S("vat"))],["รวม VAT",fmt(S("inc"))],["หัก ณ ที่จ่าย",fmt(S("wht"))],["ยอดจ่ายสุทธิ",fmt(S("net"))],["รอตรวจ (ไม่รวมในยอด)",badDocs.length?badDocs.length+" ใบ · รวม VAT "+fmt(r2(badDocs.reduce((s,d)=>s+d.inc,0))):"ไม่มี"]]);
  renderTable(["บริษัท","ร้าน","ผู้ออก","ประเภท","เลขที่","วันที่","ก่อน VAT","VAT","รวม VAT","หัก ณ ที่จ่าย","สุทธิ","ผลตรวจ"],
    docs.map(d=>[d.company,d.shop,d.vendor,d.type,d.docNo,d.date,d.ex,d.vat,d.inc,d.wht,d.net,d.issues.length?"ต้องตรวจ":"OK"]),[6,7,8,9,10]);
  warn(msgs);$("result").hidden=false;
}

function showLzd(out){
  const rows=[],seen=new Set(),msgs=[];let tot=[0,0,0,0,0,0],company="",shop="",pdfTot=[0,0,0,0,0,0],haveTot=true;
  out.forEach(o=>{
    const r=parseLzdIncome(o.pages);
    if(!r.rows.length){msgs.push("อ่านไม่ได้: "+o.f);return;}
    company=company||r.company;
    const sum=r.rows.reduce((a,x)=>a.map((v,i)=>v+x[["sales","fee","ship","mkt","claim","net"][i]]),[0,0,0,0,0,0]);
    if(r.total){if(sum.some((v,i)=>Math.abs(v-r.total[i])>0.015))msgs.push("ผลรวมไม่ตรงกับรายงาน: "+o.f);pdfTot=pdfTot.map((v,i)=>v+r.total[i]);}else haveTot=false;
    r.rows.forEach(x=>{const k=x.shop+x.date;if(!seen.has(k)){seen.add(k);rows.push(x);}});
  });
  if(!rows.length){$("status").textContent="ไม่พบรายการ (ตรวจว่าเป็นรายงานรายได้ Lazada)";$("status").className="status err";warn(msgs);$("result").hidden=false;$("cards").innerHTML="";$("tbl").innerHTML="";return;}
  rows.sort((a,b)=>a.shop.localeCompare(b.shop)||a.date.localeCompare(b.date));
  lzdRes={company,rows,total:haveTot?pdfTot.map(r2):null};
  const S=k=>r2(rows.reduce((s,r)=>s+r[k],0));
  $("status").textContent="อ่านสำเร็จ "+rows.length+" แถว";
  cards([["แถว",rows.length],["ยอดรายการขาย",fmt(S("sales"))],["ค่าธรรมเนียม",fmt(S("fee"))],["ค่าขนส่ง",fmt(S("ship"))],["การตลาด",fmt(S("mkt"))],["จำนวนเงินสุทธิ",fmt(S("net"))]]);
  renderTable(["วันที่","รหัสร้าน","ยอดขาย","ค่าธรรมเนียม","ค่าขนส่ง","การตลาด","ค่าเคลม","สุทธิ"],rows.map(r=>[r.date,r.shop,r.sales,r.fee,r.ship,r.mkt,r.claim,r.net]),[2,3,4,5,6,7]);
  warn(msgs);$("result").hidden=false;
}

function showShp(out){
  shpRes=[];const msgs=[];
  out.forEach(o=>{const r=parseShopeeIncome(o.pages);if(!r||!r.rows.length){msgs.push("อ่านไม่ได้: "+o.f);return;}r.warn.forEach(w=>msgs.push(o.f+": "+w));shpRes.push(r);});
  if(!shpRes.length){$("status").textContent="ไม่พบรายการ (ตรวจว่าเป็นรายงานการเงิน Shopee)";$("status").className="status err";warn(msgs);$("result").hidden=false;$("cards").innerHTML="";$("tbl").innerHTML="";return;}
  const g=(r,x,k)=>r.ix[k]<0?0:x.v[r.ix[k]],all=[];
  shpRes.forEach(r=>r.rows.forEach(x=>all.push([r.company,x.date,g(r,x,"price"),g(r,x,"refund"),g(r,x,"ship"),x.v[x.v.length-1]])));
  const S=i=>r2(all.reduce((s,r)=>s+r[i],0)),adj=r2(shpRes.reduce((s,r)=>s+r.adj.reduce((a,b)=>a+b.amt,0),0));
  $("status").textContent="อ่านสำเร็จ "+all.length+" แถว จาก "+shpRes.length+" ไฟล์";
  cards([["แถว",all.length],["ราคาสินค้า",fmt(S(2))],["ยอดคืนเงิน",fmt(S(3))],["ค่าจัดส่งผู้ซื้อ",fmt(S(4))],["ยอดโอนสุทธิ",fmt(S(5))],["ปรับปรุงหลังสำเร็จ",fmt(adj)]]);
  renderTable(["บริษัท","วันที่โอนเงิน","ราคาสินค้า","ยอดคืนเงิน","ค่าจัดส่งที่ชำระโดยผู้ซื้อ","ยอดโอนสุทธิ"],all,[2,3,4,5]);
  warn(msgs);$("result").hidden=false;
}

async function handle(files){
  files=[...files];if(!files.length)return;
  const it=item();
  if(it.k==="stmt")return handleStmt(files[0]);
  reset();
  moneyLoader.show();
  try{
    const out=[];
    for(let i=0;i<files.length;i++){moneyLoader.file(i+1,files.length,files[i].name);out.push({f:files[i].name,pages:await readPdf(await files[i].arrayBuffer())});}
    moneyLoader.title("กำลังตรวจยอดและสรุปผล");
    await moneyLoader.hold();
    if(it.k==="lzd")showLzd(out);else if(it.k==="shp")showShp(out);else showDocs(out,it);
  }catch(e){$("status").textContent="อ่านไฟล์ไม่สำเร็จ: "+e.message;$("status").className="status err";}
  finally{moneyLoader.hide();}
}

buildMenu();
$("file").onchange=e=>handle(e.target.files);
$("dl").onclick=()=>{const k=item().k;if(k==="stmt")exportStmt();else if(k==="shp")saveWb(buildShpWorkbook(shpRes),"รายได้_Shopee.xlsx");else if(k==="lzd")saveWb(buildLzdWorkbook(lzdRes),"รายได้_Lazada.xlsx");else saveWb(buildDocsWorkbook(docs),"ค่าใช้จ่าย_"+item().n.replace(/\W+/g,"_")+".xlsx");};
["dragover","dragenter"].forEach(ev=>$("drop").addEventListener(ev,e=>{e.preventDefault();$("drop").classList.add("over");}));
["dragleave","drop"].forEach(ev=>$("drop").addEventListener(ev,e=>{e.preventDefault();$("drop").classList.remove("over");}));
$("drop").addEventListener("drop",e=>handle(e.dataTransfer.files));
