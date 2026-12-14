import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goku-v33-api-'));
const port = 35000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const env = { ...process.env, HOST:'127.0.0.1', PORT:String(port), DATA_DIR:dataDir, PUBLIC_URL:baseUrl, WEB_SETUP_TOKEN:'', ANTHROPIC_API_KEY:'', LARK_APP_ID:'', ZALO_APP_ID:'' };

async function request(url, { method='GET', cookie='', body, headers={} }={}) {
  const res = await fetch(baseUrl+url, { method, headers:{...(cookie?{Cookie:cookie}:{}), ...(body?{'Content-Type':'application/json'}:{}), ...headers}, body:body?JSON.stringify(body):undefined });
  return { status:res.status, headers:res.headers, data:await res.text().then(t=>{try{return JSON.parse(t)}catch{return t}}) };
}
async function ready(child) {
  for(let i=0;i<80;i++){
    if(child.exitCode!==null) throw new Error('Server exited '+child.exitCode);
    try { let r=await request('/api/health'); if(r.status===200) return; } catch{}
    await new Promise(r=>setTimeout(r,100));
  }
  throw new Error('Server startup timeout');
}

const expressInstalled = fs.existsSync(path.join(root,'node_modules/express/index.js'));
test('API bảo mật và vòng doanh thu V3.5', { skip: expressInstalled ? false : 'Môi trường kiểm thử không tải được Express từ npm; sẽ chạy trên máy có npm ci' }, async () => {
  const child=spawn(process.execPath, ['server/index.js'], { cwd:root, env, stdio:['ignore','pipe','pipe'] });
  let error=''; child.stderr.on('data', b=>error+=b.toString());
  try {
    await ready(child);
    assert.equal((await request('/api/health')).data.webSetupEnabled, false);
    assert.equal((await request('/api/setup', {method:'POST',body:{username:'evil',name:'X',password:'12345678'}})).status,403);
    assert.equal((await request('/api/state')).status,401);
    assert.equal((await request('/assets/data/ratecard-2026.js')).status,401);

    execFileSync(process.execPath, ['scripts/create-admin.js','thang','Trường Thắng','Password!123456'], {cwd:root,env,stdio:'pipe'});
    const login=await request('/api/auth/login', { method:'POST',body:{username:'thang',password:'Password!123456'} });
    assert.equal(login.status,200,JSON.stringify(login.data));
    const adminCookie=login.headers.get('set-cookie').split(';')[0];
    assert.equal((await request('/assets/data/ratecard-2026.js',{cookie:adminCookie})).status,200);
    let state=await request('/api/state', {cookie:adminCookie});
    assert.equal(state.data.empty, true);

    for(const [username,name,role] of [['sales1','Nguyễn Sales','sales'],['hoso','Admin hồ sơ','project_admin'],['ketoan','Goku Kế toán','accountant']]){
      const r=await request('/api/users',{method:'POST',cookie:adminCookie,body:{username,name,role,password:'Password!123456'}});
      assert.equal(r.status,200,JSON.stringify(r.data));
    }
    async function loginAs(username){let r=await request('/api/auth/login',{method:'POST',body:{username,password:'Password!123456'}});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];}
    const salesCookie=await loginAs('sales1');
    const docsCookie=await loginAs('hoso');
    const accountantCookie=await loginAs('ketoan');
    assert.equal((await request('/api/ai/status',{cookie:salesCookie})).status,200);
    assert.equal((await request('/api/zalo/send',{method:'POST',cookie:accountantCookie,body:{userId:'u',text:'hello'}})).status,403);
    assert.equal((await request('/api/setup',{method:'POST',body:{username:'bad',password:'Password!123456'}})).status,403);
    assert.equal((await request('/api/state/ops',{method:'POST',cookie:adminCookie,headers:{Origin:'https://malicious.example'},body:{ops:[]}})).status,403);

    const write=async (cookie,ops)=>request('/api/state/ops',{method:'POST',cookie,body:{ops}});
    let r=await write(adminCookie,[{key:'contracts',type:'items',upserts:[{id:'hd1',code:'HD1',sales:'Nguyễn Sales',value:100,total:108,status:'Đã ký'}],deletes:[]}]);
    assert.equal(r.status,200,JSON.stringify(r.data));
    r=await write(salesCookie,[{key:'receipts',type:'items',upserts:[{id:'pt1',contractId:'hd1',code:'PT1',amount:70,ref:'BANK-SECRET',payer:'A',status:'Chờ xác nhận'}],deletes:[]}]);
    assert.equal(r.status,400,JSON.stringify(r.data));
    r=await write(docsCookie,[{key:'receipts',type:'items',upserts:[{id:'pt1',contractId:'hd1',code:'PT1',amount:70,ref:'BANK-SECRET',payer:'A',status:'Chờ xác nhận'}],deletes:[]}]);
    assert.equal(r.status,200,JSON.stringify(r.data));
    r=await write(salesCookie,[{key:'receipts',type:'items',upserts:[{id:'pt1',contractId:'hd1',amount:70,status:'Đã xác nhận'}],deletes:[]}]);
    assert.equal(r.status,400);
    r=await write(accountantCookie,[{key:'receipts',type:'items',upserts:[{id:'pt1',contractId:'hd1',code:'PT1',amount:70,ref:'BANK-SECRET',payer:'A',status:'Đã xác nhận'}],deletes:[]}]);
    assert.equal(r.status,200,JSON.stringify(r.data));
    r=await write(docsCookie,[{key:'receipts',type:'items',upserts:[{id:'pt2',contractId:'hd1',code:'PT2',amount:50,status:'Chờ xác nhận'}],deletes:[]}]);
    assert.equal(r.status,200);
    r=await write(accountantCookie,[{key:'receipts',type:'items',upserts:[{id:'pt2',contractId:'hd1',code:'PT2',amount:50,status:'Đã xác nhận'}],deletes:[]}]);
    assert.equal(r.status,400);
    r=await write(adminCookie,[{key:'receipts',type:'set',value:[]}]);
    assert.equal(r.status,400);
    const salesState=(await request('/api/state',{cookie:salesCookie})).data.data;
    assert.equal(salesState.receipts.length,2);
    const pt1=salesState.receipts.find(r=>r.id==='pt1');
    assert.equal(pt1.ref,undefined);
    assert.equal(pt1.amount,70);
    assert.equal((await request('/api/state',{cookie:accountantCookie})).data.data.receipts.find(r=>r.id==='pt1').ref,'BANK-SECRET');
    assert.equal((await request('/api/state',{cookie:docsCookie})).data.data.receipts.find(r=>r.id==='pt1').ref,'BANK-SECRET');
    r=await write(adminCookie,[{key:'v24',type:'set',value:{permissions:{sales:{aiQuotes:false}}}}]);
    assert.equal(r.status,200);
    assert.equal((await request('/api/ai/status',{cookie:salesCookie})).status,403);
    assert.equal((await request('/api/ai/status',{cookie:adminCookie})).status,200);
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve=>{ child.once('exit',resolve);setTimeout(resolve,2000); });
    fs.rmSync(dataDir,{recursive:true,force:true});
    if (error) process.stderr.write(error.slice(0,1000));
  }
});
