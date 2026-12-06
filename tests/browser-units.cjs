// Synthetic-only unit-conversion acceptance, including mocked cross-device Cloud.
const {chromium}=require('playwright'),assert=require('assert'),fs=require('fs'),XLSX=require('xlsx');
(async()=>{
 const out=process.env.SMOKE_OUTPUT||'/tmp/bic-units';fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:require('child_process').execFileSync('which',['chromium'],{encoding:'utf8'}).trim(),headless:true,args:['--no-sandbox']});
 const base=process.env.TEST_BASE_URL||'http://localhost:4180',origin='https://gknqdodyvejvdlaxucrs.supabase.co';
 const user={id:'11111111-1111-4111-8111-111111111111',email:'units@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-01-01T00:00:00Z'};
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})).toString('base64url'),'mock-test-only'].join('.');
 const session={access_token:token,refresh_token:'synthetic-only',expires_in:3600,token_type:'bearer',user};let stored=[],meta={},calls=0,active=null;
 const errors=[];
 async function context(mobile=false){const ctx=await browser.newContext({viewport:mobile?{width:390,height:900}:{width:1440,height:1100}});await ctx.route(origin+'/**',async route=>{
  const req=route.request(),u=req.url();let body={};
  if(u.includes('/rpc/bic_public_dashboard_info'))body=null;else if(u.includes('/rest/v1/bic_members'))body=[];
  else if(u.includes('/auth/v1/token'))body=session;else if(u.includes('/auth/v1/user'))body=user;
  else if(u.includes('/rest/v1/bic_imports'))body=active?[{id:active,name:'Synthetic unit source',row_count:stored.length,meta,activated_at:new Date().toISOString()}]:[];
  else if(u.includes('/rest/v1/bic_sales_rows'))body=stored.map(payload=>({payload}));
  else if(u.includes('/rpc/bic_begin_import')){meta=req.postDataJSON().p_meta;stored=[];body='synthetic-session';}
  else if(u.includes('/rpc/bic_append_import_batch')){stored.push(...req.postDataJSON().p_rows);body=null;}
  else if(u.includes('/rpc/bic_complete_import')){calls++;body=active='synthetic-units-'+calls;}
  else if(u.includes('/rpc/bic_replace_imports'))body=0;
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
 });const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.waitForFunction(()=>window.BIC_UX&&document.querySelector('#cloudMessage').textContent.includes('ยังไม่มีข้อมูลที่ Admin เผยแพร่'));return{ctx,p}}
 async function login(p){await p.evaluate(()=>BIC_UX.openTool('activity'));await p.locator('#cloudSave').click();await p.locator('#cloudEmail').fill(user.email);await p.locator('#cloudPassword').fill('synthetic-password');await p.locator('dialog button[type=submit]').click();await p.waitForFunction(()=>document.querySelector('#cloudAuth').textContent==='ออกจากระบบ');await p.waitForTimeout(250);await p.evaluate(()=>BIC_UX.closeTool())}
 const header=['วันที่เอกสาร','วันที่สร้างข้อมูล','เลขที่เอกสาร','ร้านค้า','ชื่อร้านค้า','สินค้า','ชื่อสินค้า','หน่วย','คืนสินค้า','จำนวน','มูลค่าขาย','มูลค่าขายรวม Vat.','มูลค่าส่วนลด','มูลค่าขายก่อนส่วนลด','มูลค่า VAT'];
 const item=(doc,name,unit,status,qty,ex,hour=13)=>['22/10/2026',`22/10/2026 ${hour}:00:00`,doc,'00011','QA',name==='ลาเต้'?'002':'001',name,unit,status,qty,ex,ex*1.07,0,ex,ex*.07];
 const name='เจลลาโต้เกาลัดซีอิ๊ว',matrix=[header,item('A1',name,'UNIT','N',6,300),item('A2',name,'CUP','N',2,200),item('A3',name,'UNI','Y',-1,-50),item('A4',name,'G','N',50,0,14),item('A5','ลาเต้','UNIT','N',4,400),['','','Count = 5','','','','','','',61,850,909.5,0,850,59.5]];
 const csv=Buffer.from(matrix.map(r=>r.join(',')).join('\n'));
 const {p}=await context();await p.locator('#file').setInputFiles({name:'synthetic-units.csv',mimeType:'text/csv',buffer:csv});await p.waitForFunction(()=>BIC_APP.getData().rows.length===5);
 let rows=await p.evaluate(()=>BIC_APP.getData().rows);assert.deepEqual(rows.map(r=>r.qty),[3,2,-.5,50,4]);assert.deepEqual(rows.map(r=>r.unit),['CUP','CUP','CUP','G','UNIT']);assert.equal(rows[0].sourceQty,6);assert.equal(rows[2].sourceQty,-1);assert.equal(await p.evaluate(()=>BIC_TEST.getState().stats.sales),909.5);assert.equal(await p.locator('#unitConversionNotice').count(),0);
 assert((await p.locator('#biAudit').textContent()).includes('จำนวน · หน่วยต้นฉบับ'));assert(!(await p.locator('#biAudit').textContent()).includes('ไม่ตรง — ตรวจต้นฉบับ'));console.log('CSV conversion, signed halves, untouched CUP/G/coffee and raw-footer reconciliation PASS');
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(matrix),'QA');const xlsx=XLSX.write(wb,{type:'buffer',bookType:'xlsx'});await p.locator('#file').setInputFiles({name:'synthetic-units.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:xlsx});await p.waitForFunction(()=>BIC_APP.getData().source==='synthetic-units.xlsx');assert.deepEqual(await p.evaluate(()=>BIC_APP.getData().rows.map(r=>r.qty)),[3,2,-.5,50,4]);console.log('Excel normalization uses the same lossless rule PASS');
 await p.locator('#mobileFilters>.mobile-fold-toggle').click();await p.locator('.extra-filters>summary').click();await p.locator('#unit').selectOption('CUP');assert.equal(await p.evaluate(()=>BIC_TEST.getState().stats.qty),4.5);assert.equal(await p.evaluate(()=>BIC_TEST.getState().stats.sales),481.5);await p.locator('#mobileFilters>.mobile-fold-toggle').click();
 await p.evaluate(()=>BIC_UX.showView('details'));await p.locator('[data-tab=item]').click();assert.equal(await p.evaluate(()=>BIC_TEST.getState().tableRows[0].qty),4.5);
 const dl=p.waitForEvent('download');await p.locator('#export').click();const file=await dl;const exported=fs.readFileSync(await file.path(),'utf8');assert(exported.includes('CUP'));assert(exported.includes('4.5'));await p.screenshot({path:out+'/desktop-cup-summary.png'});
 await p.evaluate(()=>BIC_UX.openTool('explore'));await p.locator('#biBills [data-bill]').filter({hasText:'A1'}).click();assert((await p.locator('.bi-dialog').textContent()).includes('ต้นฉบับ 6.0 UNIT → 3.0 CUP'));await p.locator('#biCloseBill').click();await p.evaluate(()=>BIC_UX.closeTool());console.log('CUP filter merges item quantities; CSV and receipt retain explicit source evidence PASS');
 await login(p);await p.waitForFunction(()=>document.querySelector('#sourceBadge').textContent.includes('CLOUD'));assert.equal(calls,1);assert.equal(stored[0].qty,3);assert.equal(stored[0].sourceQty,6);assert.equal(meta.schema.sourceTotals.qty,61);assert.equal(meta.schema.sourceTotals.rowCount,5);assert.equal(meta.schema.unitConversion.rows,2);console.log('Converted rows and original quantities persist through atomic Cloud upload PASS (mock)');
 const {p:mp}=await context(true);await login(mp);await mp.waitForFunction(()=>BIC_APP.getData().origin==='cloud');assert.equal(await mp.evaluate(()=>BIC_APP.getData().rows[0].qty),3);assert.equal(calls,1);assert((await mp.locator('#cloudStatus').textContent()).includes('Private Dataset'));
 await mp.evaluate(()=>BIC_UX.openTool('quality'));await mp.waitForTimeout(200);await mp.screenshot({path:out+'/mobile-audit.png'});await mp.evaluate(()=>BIC_UX.closeTool());
 const restored=JSON.parse(JSON.stringify(stored));for(const r of restored){if(r.unitConversion){r.qty=r.sourceQty;r.unit=r.sourceUnit;delete r.sourceQty;delete r.sourceUnit;delete r.unitConversion}}stored=restored;active='legacy-raw';
 const {p:legacy}=await context(true);await login(legacy);await legacy.waitForFunction(()=>BIC_APP.getData().origin==='cloud');assert.equal(await legacy.evaluate(()=>BIC_APP.getData().rows[0].qty),3);assert((await legacy.locator('#cloudStatus').textContent()).includes('Private Dataset'));await legacy.evaluate(()=>BIC_CLOUD.refresh());await legacy.waitForTimeout(300);assert.equal(await legacy.evaluate(()=>BIC_APP.getData().rows[0].qty),3);assert.equal(calls,1);console.log('Mobile restore and legacy snapshots apply once without overwriting Cloud PASS (mock)');
 for(const w of [320,390,768,1440]){await legacy.setViewportSize({width:w,height:900});assert.equal(await legacy.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)}
 assert.deepEqual(errors,[]);console.log('No JS errors or responsive overflow PASS');await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
