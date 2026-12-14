/* In-browser XLSX demo exporter. Uses a SANITIZED Goku photo/film template, preserving its OOXML styles, drawings and merged cells. */
window.GokuV27Excel=(function(){
 const utf8=new TextEncoder(),dec=new TextDecoder();
 const u16=(v,o)=>v.getUint16(o,true),u32=(v,o)=>v.getUint32(o,true);
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 async function unzip(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let e=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65558);i--){if(u32(v,i)===0x06054b50){e=i;break}}
  if(e<0)throw Error('File mẫu không có cấu trúc ZIP hợp lệ');
  let n=u16(v,e+10),off=u32(v,e+16),files=[];
  for(let i=0;i<n;i++){
    if(u32(v,off)!==0x02014b50)throw Error('Lỗi danh mục XLSX');
    let method=u16(v,off+10),comp=u32(v,off+20),nameLen=u16(v,off+28),extra=u16(v,off+30),comment=u16(v,off+32),loc=u32(v,off+42);
    let name=dec.decode(bytes.slice(off+46,off+46+nameLen));
    let dataPos=loc+30+u16(v,loc+26)+u16(v,loc+28),raw=bytes.slice(dataPos,dataPos+comp);
    let data;
    if(method===0)data=raw;
    else if(method===8){if(!('DecompressionStream' in window))throw Error('Trình duyệt chưa hỗ trợ giải nén mẫu Excel');
      let stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      data=new Uint8Array(await new Response(stream).arrayBuffer());
    }else throw Error('Kiểu nén không hỗ trợ: '+method);
    files.push({name,data});off+=46+nameLen+extra+comment;
  }
  return files;
 }
 const crcTable=(()=>{let t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let j=0;j<8;j++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
 function crc32(bytes){let c=0xFFFFFFFF;for(let i=0;i<bytes.length;i++)c=crcTable[(c^bytes[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
 function zip(files){const chunks=[],dirs=[];let offset=0;let sum=0;
  function wr(arr,x,o,len){for(let i=0;i<len;i++)arr[o+i]=(x>>>(8*i))&255}
  for(const f of files){let name=utf8.encode(f.name),data=f.data,crc=crc32(data),head=new Uint8Array(30+name.length);
    wr(head,0x04034b50,0,4);wr(head,20,4,2);wr(head,0x0800,6,2);wr(head,0,8,2);wr(head,crc,14,4);wr(head,data.length,18,4);wr(head,data.length,22,4);wr(head,name.length,26,2);head.set(name,30);
    chunks.push(head,data);
    let dir=new Uint8Array(46+name.length);wr(dir,0x02014b50,0,4);wr(dir,20,4,2);wr(dir,20,6,2);wr(dir,0x0800,8,2);wr(dir,crc,16,4);wr(dir,data.length,20,4);wr(dir,data.length,24,4);wr(dir,name.length,28,2);wr(dir,offset,42,4);dir.set(name,46);
    dirs.push(dir);offset+=head.length+data.length;sum+=dir.length;
  }
  chunks.push(...dirs);const e=new Uint8Array(22);wr(e,0x06054b50,0,4);wr(e,files.length,8,2);wr(e,files.length,10,2);wr(e,sum,12,4);wr(e,offset,16,4);chunks.push(e);
  return new Blob(chunks,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 }

 function setCell(xml,coord,value,formula=null,cached=null){
   const pat=new RegExp('<x:c r="'+coord+'"[^>]*?(?:\\/\\s*>|>[\\s\\S]*?<\\/x:c>)');
   let match=xml.match(pat);if(!match)throw Error('Mẫu thiếu ô '+coord);
   const original=match[0],style=(original.match(/\bs="(\d+)"/)||[])[1];
   let attrs='r="'+coord+'"'+(style?' s="'+style+'"':'');let content;
   if(formula!==null){
     if(cached===''||cached===null){attrs+=' t="str"';content='<x:f>'+esc(formula)+'</x:f><x:v></x:v>'}
     else{attrs+=' t="n"';content='<x:f>'+esc(formula)+'</x:f><x:v>'+Number(cached||0)+'</x:v>'}
   }else if(value===null||value===undefined||value==='')content='';
   else if(typeof value==='number'){attrs+=' t="n"';content='<x:v>'+value+'</x:v>'}
   else{attrs+=' t="inlineStr"';content='<x:is><x:t xml:space="preserve">'+esc(value)+'</x:t></x:is>'}
   return xml.replace(pat,'<x:c '+attrs+'>'+content+'</x:c>');
 }
 function rowHidden(xml,r,hidden){
   const re=new RegExp('<x:row\\b([^>]*\\br="'+r+'"[^>]*)>');
   return xml.replace(re,(m,attrs)=>'<x:row'+attrs.replace(/ hidden="[^"]*"/g,'')+(hidden?' hidden="1"':'')+'>');
 }
 const vatAmount=(amount,vat)=>vat==='KCT'?0:Math.round(amount*(Number(String(vat||'').replace('%',''))||0)/100);
 function update(xml,details){
   const now=new Date();const date=now.toLocaleDateString('vi-VN');
   const fields={B6:details.quote||'QUOTE-NHAP',F6:date,J6:'DỰ THẢO · V2.8',B7:details.customer||'Chưa cung cấp',H7:details.project||'Chưa cung cấp',B8:details.location||'Chưa cung cấp',H8:details.sales||'Goku Sales',B9:details.brief||'Phạm vi sẽ được hoàn thiện sau khi duyệt brief'};
   for(const [key,val] of Object.entries(fields))xml=setCell(xml,key,val);
   const arr=(details.items||[]).slice(0,40);let net=0,tax=0,missing=0;
   for(let k=0;k<40;k++){
     const r=13+k,it=arr[k],valid=it&&it.price!==null&&it.price!==undefined&&it.price!==''&&Number.isFinite(+it.price);
     if(it){
       const value=valid?Math.round(Math.max(0,Number(it.qty)||0)*Math.max(0,Number(it.price))):null;
       const vat=String(it.vat||'KCT'); const itemVat=valid?vatAmount(value,vat):null;
       if(valid){net+=value;tax+=itemVat}else missing++;
       const row={['A'+r]:k+1,['B'+r]:it.group||'Khác',['C'+r]:it.code||'—',['D'+r]:it.name||'Chưa đặt tên',['E'+r]:it.description||it.details||'', ['F'+r]:it.unit||'Gói',['G'+r]:it.qty===''?null:(Number(it.qty)||0),['H'+r]:valid?Math.max(0,+it.price):null,['J'+r]:vat==='KCT'?'KCT':vat.includes('%')?vat:vat+'%'};
       for(let [c,val]of Object.entries(row))xml=setCell(xml,c,val);
       xml=setCell(xml,'I'+r,null,`IF(OR(G${r}="",H${r}=""),"",ROUND(G${r}*H${r},0))`,valid?value:'');
       xml=setCell(xml,'K'+r,null,`IF(I${r}="","",IF(J${r}="KCT",0,ROUND(I${r}*IF(J${r}="8%",0.08,IF(J${r}="10%",0.1,0)),0)))`,valid?itemVat:'');
       xml=setCell(xml,'L'+r,null,`IF(I${r}="","",I${r}+K${r})`,valid?value+itemVat:'');
     }
     xml=rowHidden(xml,r,k>=arr.length);
   }
   xml=setCell(xml,'I54',null,'SUM(I13:I52)',net);
   xml=setCell(xml,'L54',null,'SUM(K13:K52)',tax);
   xml=setCell(xml,'L55',null,'SUM(L13:L52)',net+tax);
   xml=setCell(xml,'L56',null,'COUNTIFS(D13:D52,"<>",H13:H52,"")',missing);
   return xml;
 }
 async function build(base64,details){
   const bin=atob(base64),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
   const files=await unzip(bytes);
   for(const f of files){if(f.name==='xl/worksheets/sheet1.xml')f.data=utf8.encode(update(dec.decode(f.data),details))}
   return zip(files);
 }
 return {build};
})();
