/* In-browser XLSX demo exporter. Uses a SANITIZED Goku photo/film template, preserving its OOXML styles, drawings and merged cells. */
window.GokuV26Excel=(function(){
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
 function setCell(xml,r,value,formula){
   const pattern=new RegExp('<x:c\\b[^>]*\\br="'+r+'"[^>]*(?:\\/>|>[\\s\\S]*?<\\/x:c>)');
   let match=xml.match(pattern);if(!match)throw Error('Mẫu thiếu ô '+r);
   let orig=match[0];let style=(orig.match(/\bs="(\d+)"/)||[])[1];
   let attrs='r="'+r+'"'+(style?' s="'+style+'"':'');let content;
   if(formula){content='<x:f>'+esc(formula)+'</x:f><x:v>'+Number(value||0)+'</x:v>'}
   else if(typeof value==='number'){content='<x:v>'+Number(value)+'</x:v>'}
   else {attrs+=' t="inlineStr"';content='<x:is><x:t xml:space="preserve">'+esc(value)+'</x:t></x:is>'}
   return xml.replace(pattern,'<x:c '+attrs+'>'+content+'</x:c>');
 }
 function update(xml,details,kind){
    let common={C4:details.quote||'QUOTE-DEMO',H4:details.customerCode||'DEMO',H5:details.customer||'Khách hàng demo',H6:details.project||'Dự án demo',H7:details.location||'Việt Nam',H8:kind==='photo'?'Chụp ảnh tiến độ': 'Quay phim tiến độ'};
    for(const [cell,v] of Object.entries(common))xml=setCell(xml,cell,v);
    const photo=details.items.find(x=>x.code==='A004'),permit=details.items.find(x=>x.code==='A14'),film=details.items.find(x=>x.code==='B001');
    if(kind==='photo'){
      let p=(photo?.price||0),pq=(photo?.qty||0),f=(permit?.price||0),fq=(permit?.qty||0),net=p*pq+f*fq,tax=Math.round(net*.08);
      xml=setCell(xml,'G18',details.brief||'Chụp ảnh dự án theo khối lượng được duyệt');
      for(const [c,val] of Object.entries({G34:p,H34:pq,G35:f,H35:fq}))xml=setCell(xml,c,val);
      for(const [c,item] of Object.entries({J34:[p*pq,'G34*H34'],J35:[f*fq,'G35*H35'],J17:[net,'SUM(J34:J35)'],I36:[net,'J17'],I37:[tax,'I36*8%'],I38:[net+tax,'I36+I37']}))xml=setCell(xml,c,item[0],item[1]);
    }else{
      const p=film?.price||0,q=film?.qty||0,net=p*q,tax=Math.round(net*.08);
      xml=setCell(xml,'G12',details.brief||'Quay phim dự án theo khối lượng được duyệt');
      xml=setCell(xml,'G27',q);xml=setCell(xml,'H27',p);
      for(const [c,item] of Object.entries({I27:[net,'G27*H27'],I28:[net,'I27'],I29:[tax,'I28*8%'],I30:[net+tax,'I28+I29']}))xml=setCell(xml,c,item[0],item[1]);
    }
    return xml;
 }
 async function build(base64,details){
    let bin=atob(base64),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
    const files=await unzip(bytes);
    for(let f of files){
      if(f.name==='xl/worksheets/sheet1.xml')f.data=utf8.encode(update(dec.decode(f.data),details,'photo'));
      if(f.name==='xl/worksheets/sheet2.xml')f.data=utf8.encode(update(dec.decode(f.data),details,'film'));
    }
    return zip(files);
 }
 return{build};
})();
