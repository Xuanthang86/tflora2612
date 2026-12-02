export interface D1PreparedStatement{bind(...values:any[]):D1PreparedStatement;first<T=Record<string,any>>(colName?:string):Promise<T|null>;all<T=Record<string,any>>():Promise<{results:T[]}>;run():Promise<{success:boolean;meta?:Record<string,any>}>}
export interface D1Database{prepare(query:string):D1PreparedStatement;batch<T=any>(statements:D1PreparedStatement[]):Promise<T[]>}
export interface Fetcher{fetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response>}
export interface Env{DB:D1Database;ASSETS:Fetcher;SETUP_TOKEN?:string;IMAGEKIT_PRIVATE_KEY?:string;IMAGEKIT_PUBLIC_KEY?:string;IMAGEKIT_URL_ENDPOINT?:string}
type Row=Record<string,any>;
const J=(d:unknown,s=200,h:Record<string,string>={})=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json',...h}});
const bad=(m:string,s=400)=>J({error:m},s);
const PERM:Record<string,string[]>={products:['super_admin','admin','content'],orders:['super_admin','admin','orders'],settings:['super_admin','admin'],users:['super_admin']};
const enc=new TextEncoder();
const hex=(b:ArrayBuffer)=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const sha=async(s:string)=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const rnd=(n:number)=>hex(crypto.getRandomValues(new Uint8Array(n)).buffer);
async function pbkdf2(pw:string,salt:string){const k=await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},k,256))}
const s=(v:any,max=500)=>String(v??'').trim().slice(0,max);
const n=(v:any)=>Math.max(0,Math.floor(Number(v)||0));
async function limit(env:Env,key:string,max:number,mins:number){const since=Date.now()-mins*6e4;const r=await env.DB.prepare('SELECT COUNT(*) c FROM rate WHERE k=? AND t>?').bind(key,since).first<{c:number}>();if(r!.c>=max)throw bad('Bạn thao tác quá nhiều lần, vui lòng thử lại sau',429);await env.DB.prepare('INSERT INTO rate(k,t) VALUES(?,?)').bind(key,Date.now()).run()}
async function auth(req:Request,env:Env,perm?:string):Promise<Row>{const c=/(?:^|; )s=([^;]+)/.exec(req.headers.get('cookie')||'');const bh=/^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')||'');const tok=c?.[1]||bh?.[1];if(!tok)throw bad('Chưa đăng nhập',401);
 const u=await env.DB.prepare('SELECT u.id,u.email,u.name,u.role FROM sessions x JOIN users u ON u.id=x.user_id WHERE x.token_hash=? AND x.expires>?').bind(await sha(tok),Date.now()).first<Row>();
 if(!u)throw bad('Phiên đăng nhập đã hết hạn',401);if(perm&&!PERM[perm].includes(u.role))throw bad('Bạn không có quyền thực hiện thao tác này',403);return u}
const log=(env:Env,u:Row,a:string,d:string)=>env.DB.prepare('INSERT INTO activity_logs(user_email,action,detail) VALUES(?,?,?)').bind(u.email,a,d).run();
const body=async(req:Request)=>{try{return await req.json() as Row}catch{throw bad('Dữ liệu không hợp lệ')}};
const eff=(p:Row)=>p.sale_price>0&&p.sale_price<p.price?p.sale_price:p.price;
const strongPw=(p:string)=>p.length>=10&&/[A-Z]/.test(p)&&/[a-z]/.test(p)&&/\d/.test(p)&&/[^A-Za-z0-9]/.test(p);
const norm=(t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').toLowerCase().trim();
const slugify=(t:string)=>norm(t).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
async function promos(db:D1Database){const t=new Date().toISOString().slice(0,10);return (await db.prepare(`SELECT * FROM promotions WHERE active=1 AND (starts='' OR starts<=?) AND (ends='' OR ends>=?)`).bind(t,t).all<Row>()).results}
function applyPromo(p:Row,ps:Row[]){if(p.price_mode!=='fixed')return p;let best=p.sale_price>0&&p.sale_price<p.price?p.sale_price:p.price;for(const x of ps)if(!x.category_id||x.category_id===p.category_id){const v=Math.round(p.price*(100-x.percent)/100000)*1000;if(v>0)best=Math.min(best,v)}p.sale_price=best<p.price?best:0;return p}
const CR:Record<string,{t:string,f:string[]}>={banners:{t:'banners',f:['title','subtitle','image','link','btn','sort','active']},partners:{t:'partners',f:['name','logo','link','sort','active']},'post-categories':{t:'post_categories',f:['name','slug','sort','active']}};
const isImgUrl=(v:string)=>!v||/^(\/assets\/|https:\/\/)/.test(v);
const normImg=(raw:any)=>{
 let v=s(raw,500);if(!v)return'';
 const gd=/^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/.exec(v)||/^https:\/\/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/.exec(v);
 if(gd)v=`https://drive.google.com/uc?export=view&id=${gd[1]}`;
 if(/^https:\/\/ik\.imagekit\.io\//.test(v)&&!/[?&]tr=/.test(v)&&!/\/tr:/.test(v)){
  v+=(v.includes('?')?'&':'?')+'tr=w-900,h-720,fo-auto,q-85';
 }
 return v;
};
const vnParts=()=>{const d=new Date(Date.now()+7*3600000);return{date:d.toISOString().slice(0,10),hour:d.getUTCHours(),min:d.getUTCMinutes(),stamp:d.toISOString().slice(0,16).replace('T',' ')}};
const nowVN=()=>vnParts().stamp;
const minHourTodayVN=()=>{const v=vnParts();return Math.ceil((v.hour*60+v.min+240)/60)};
function validateSchedule(dateRaw:any,timeRaw:any){
 const ds=s(dateRaw,20),ts=s(timeRaw,40);
 if(!ds)return;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(ds))throw bad('Ngày nhận không hợp lệ');
 const today=vnParts().date;
 if(ds<today)throw bad('Không được chọn ngày nhận trước ngày hiện tại');
 if(ds===today){
  const minH=minHourTodayVN();
  if(minH>20)throw bad('Hôm nay đã hết khung giờ nhận mới, vui lòng chọn từ ngày mai');
  if(ts){
   const m=/\b(\d{1,2})(?:[:hH](\d{2}))?/.exec(ts);
   if(m){
    const h=Number(m[1]);
    if(h<minH)throw bad(`Nếu nhận hôm nay, vui lòng chọn giờ từ ${minH}h00 trở về sau`);
   }
  }
 }
}
const cleanPubDate=(v:any)=>{const t=s(v,25).replace('T',' ');return /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?/.test(t)?t.slice(0,16):nowVN()};
const cp=(b:Row)=>{const o:Row={title:s(b.title,200),slug:slugify(s(b.slug)||s(b.title)),category_id:n(b.category_id)||null,excerpt:s(b.excerpt,500),content:s(b.content,50000),image:normImg(b.image),status:b.status==='published'?'published':'draft',published_at:cleanPubDate(b.published_at),seo_title:s(b.seo_title,120),seo_desc:s(b.seo_desc,300)};
 if(!o.title||!o.slug)throw bad('Cần nhập tiêu đề bài viết');if(!isImgUrl(o.image))throw bad('Ảnh phải là đường dẫn https hoặc /assets/');return o};
const PO=['title','slug','category_id','excerpt','content','image','status','published_at','seo_title','seo_desc'];
const PF=['code','slug','name','category_id','image','short_desc','description','price_mode','price','sale_price','visible','featured','is_new','stock'];
function cleanProduct(b:Row){const o:Row={code:s(b.code,40),slug:s(b.slug,120).toLowerCase().replace(/[^a-z0-9-]/g,''),name:s(b.name,200),category_id:n(b.category_id)||null,image:normImg(b.image),short_desc:s(b.short_desc,500),description:s(b.description,10000),
 price_mode:b.price_mode==='fixed'?'fixed':'contact',price:n(b.price),sale_price:n(b.sale_price),visible:b.visible?1:0,featured:b.featured?1:0,is_new:b.is_new?1:0,stock:b.stock==='preorder'?'preorder':'in_stock'};
 if(!o.name||!o.code||!o.slug)throw bad('Cần nhập tên, mã và slug sản phẩm');if(!isImgUrl(o.image))throw bad('Ảnh phải là đường dẫn https hoặc /assets/');
 if(o.price_mode==='fixed'){if(!o.price)throw bad('Sản phẩm giá cụ thể cần có giá bán');if(o.sale_price>=o.price)o.sale_price=0}else{o.price=0;o.sale_price=0}return o}
const STATUS=['pending','confirmed','preparing','shipping','done','cancelled'];
async function isAdminPreview(req:Request,env:Env,u:URL){if(u.searchParams.get('preview')!=='1')return false;try{await auth(req,env);return true}catch{return false}}
async function route(req:Request,env:Env,u:URL,p:string):Promise<Response>{
 const m=req.method,ip=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'x',db=env.DB;let mm;
 if(m==='GET'&&p==='/api/settings'){const r=await db.prepare('SELECT k,v FROM settings').all<Row>();return J(Object.fromEntries(r.results.map(x=>[x.k,x.v])))}
 if(m==='GET'&&p==='/api/categories')return J((await db.prepare('SELECT id,name,slug FROM categories WHERE visible=1 ORDER BY sort').all()).results);
 if(m==='GET'&&p==='/api/products'){const q=u.searchParams,pv=await isAdminPreview(req,env,u),w=pv?['1=1']:['visible=1'],a:any[]=[];const E='COALESCE(NULLIF(sale_price,0),price)';
  if(q.get('cat')){w.push('category_id=?');a.push(n(q.get('cat')))}if(q.get('id')){w.push('id=?');a.push(n(q.get('id')))}if(q.get('q')){w.push('name LIKE ?');a.push('%'+s(q.get('q'),60)+'%')}
  if(q.get('slug')){w.push('slug=?');a.push(s(q.get('slug'),120))}if(q.get('mode')==='fixed'||q.get('mode')==='contact'){w.push('price_mode=?');a.push(q.get('mode'))}
  if(q.get('min')){w.push(`price_mode='fixed' AND ${E}>=?`);a.push(n(q.get('min')))}if(q.get('max')){w.push(`price_mode='fixed' AND ${E}<=?`);a.push(n(q.get('max')))}
  const ord:Record<string,string>={price_asc:`price_mode DESC,${E} ASC`,price_desc:`${E} DESC`,featured:'featured DESC,id DESC',best:'(SELECT COALESCE(SUM(qty),0) FROM order_items WHERE product_id=products.id) DESC,featured DESC,id DESC'};
  const pg=Math.max(1,n(q.get('page'))),lim=Math.min(12,n(q.get('limit'))||12);const r=await db.prepare(`SELECT * FROM products WHERE ${w.join(' AND ')} ORDER BY ${ord[q.get('sort')||'']||'id DESC'} LIMIT ${lim+1} OFFSET ${(pg-1)*lim}`).bind(...a).all<Row>();
  const ps=await promos(db),items=r.results.slice(0,lim).map(x=>applyPromo(x,ps));if(q.get('slug')&&items[0])items[0].images=(await db.prepare('SELECT url FROM product_images WHERE product_id=? ORDER BY sort,id').bind(items[0].id).all<Row>()).results.map(x=>x.url);return J({items,more:r.results.length>lim})}
  if(m==='POST'&&p==='/api/orders'){await limit(env,'order:'+ip,10,60);const b=await body(req);
  const it=Array.isArray(b.items)?b.items.slice(0,50):[];if(!it.length)return bad('Giỏ hàng trống');
  const f={buyer_name:s(b.buyer_name,100),buyer_phone:s(b.buyer_phone,15),rcv_name:s(b.rcv_name,100),rcv_phone:s(b.rcv_phone,15),rcv_address:s(b.rcv_address,300)};
  if(!f.buyer_name||!f.rcv_name||!f.rcv_address)return bad('Vui lòng điền đủ họ tên và địa chỉ nhận hàng');
  if(!/^0\d{9,10}$/.test(f.buyer_phone)||!/^0\d{9,10}$/.test(f.rcv_phone))return bad('Số điện thoại không hợp lệ');
  validateSchedule(b.deliver_date,b.deliver_time);
  const st=Object.fromEntries((await db.prepare('SELECT k,v FROM settings').all<Row>()).results.map(x=>[x.k,x.v]));
  const pay=s(b.payment,10);if(!(st.payments||'').split(',').includes(pay))return bad('Phương thức thanh toán không được hỗ trợ');
  let sub=0;const lines:Row[]=[];const ps=await promos(db);
  for(const x of it){const qty=Math.min(99,n(x.qty));const pr0=await db.prepare('SELECT * FROM products WHERE id=? AND visible=1').bind(n(x.id)).first<Row>();const pr=pr0&&applyPromo(pr0,ps);
   if(!pr||pr.price_mode!=='fixed'||!qty)return bad('Có sản phẩm không còn hợp lệ, vui lòng kiểm tra lại giỏ hàng');const up=eff(pr);sub+=up*qty;lines.push({id:pr.id,name:pr.name,up,qty})}
  const ship=sub>=900000?0:(n(st.ship_fee)||30000),code='TF'+new Date().toISOString().slice(2,10).replace(/-/g,'')+rnd(3).toUpperCase();
  await db.batch([db.prepare('INSERT INTO orders(code,buyer_name,buyer_phone,buyer_email,rcv_name,rcv_phone,rcv_address,deliver_date,deliver_time,card_msg,anonymous,note,payment,subtotal,ship_fee,total) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
   .bind(code,f.buyer_name,f.buyer_phone,s(b.buyer_email,120),f.rcv_name,f.rcv_phone,f.rcv_address,s(b.deliver_date,20),s(b.deliver_time,40),s(b.card_msg,500),b.anonymous?1:0,s(b.note,500),pay,sub,ship,sub+ship),
   ...lines.map(l=>db.prepare('INSERT INTO order_items(order_code,product_id,name,unit_price,qty) VALUES(?,?,?,?,?)').bind(code,l.id,l.name,l.up,l.qty)),
   db.prepare('INSERT INTO order_status_history(order_code,status,by_user) VALUES(?,?,?)').bind(code,'pending','khách'),
   db.prepare('INSERT INTO customers(phone,name,email,address) VALUES(?,?,?,?) ON CONFLICT(phone) DO UPDATE SET name=excluded.name,address=excluded.address').bind(f.buyer_phone,f.buyer_name,s(b.buyer_email,120),f.rcv_address)]);
  return J({code,total:sub+ship},201)}
 if(m==='GET'&&p==='/api/orders/lookup'){await limit(env,'lookup:'+ip,20,15);const o=await db.prepare('SELECT code,status,total,created_at,deliver_date FROM orders WHERE code=? AND buyer_phone=?').bind(s(u.searchParams.get('code'),30).toUpperCase(),s(u.searchParams.get('phone'),15)).first<Row>();
  if(!o)return bad('Không tìm thấy đơn hàng phù hợp',404);o.items=(await db.prepare('SELECT name,qty,unit_price FROM order_items WHERE order_code=?').bind(o.code).all()).results;return J(o)}
 if(m==='POST'&&p==='/api/consultations'){await limit(env,'consult:'+ip,5,60);const b=await body(req);if(!s(b.name)||!/^0\d{9,10}$/.test(s(b.phone,15)))return bad('Vui lòng nhập họ tên và số điện thoại hợp lệ');
  validateSchedule(b.need_date,b.deliver_time);
  await db.prepare('INSERT INTO consultations(name,phone,product,budget,occasion,need_date,deliver_time,message) VALUES(?,?,?,?,?,?,?,?)').bind(s(b.name,100),s(b.phone,15),s(b.product,200),s(b.budget,60),s(b.occasion,100),s(b.need_date,20),s(b.deliver_time,40),s(b.message,1000)).run();return J({ok:true},201)}

 if(m==='GET'&&p==='/api/banners')return J((await db.prepare('SELECT * FROM banners WHERE active=1 ORDER BY sort,id').all()).results);
 if(m==='GET'&&p==='/api/partners')return J((await db.prepare('SELECT * FROM partners WHERE active=1 ORDER BY sort,id').all()).results);
 if(m==='GET'&&p==='/api/post-categories')return J((await db.prepare('SELECT id,name,slug FROM post_categories WHERE active=1 ORDER BY sort').all()).results);
 if(m==='GET'&&p==='/api/posts'){const q=u.searchParams,pv=await isAdminPreview(req,env,u),now=nowVN(),w=pv?['1=1']:["p.status='published'","(COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)"],a:any[]=pv?[]:[now];if(q.get('cat')){w.push('c.slug=?');a.push(s(q.get('cat'),100))}const lim=Math.min(24,n(q.get('limit'))||12),pg=Math.max(1,n(q.get('page')));
  const r=await db.prepare(`SELECT p.id,p.title,p.slug,p.excerpt,p.image,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,p.created_at,c.name category,c.slug category_slug FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE ${w.join(' AND ')} ORDER BY COALESCE(NULLIF(p.published_at,''),p.created_at) DESC,p.id DESC LIMIT ${lim+1} OFFSET ${(pg-1)*lim}`).bind(...a).all<Row>();return J({items:r.results.slice(0,lim),more:r.results.length>lim})}
 if(m==='GET'&&(mm=/^\/api\/posts\/([a-z0-9-]+)$/.exec(p))){const pv=await isAdminPreview(req,env,u),now=nowVN();const r=await db.prepare(`SELECT p.*,COALESCE(NULLIF(p.published_at,''),p.created_at) published_at,c.name category FROM posts p LEFT JOIN post_categories c ON c.id=p.category_id WHERE p.slug=? ${pv?'':"AND p.status='published' AND (COALESCE(p.published_at,'')='' OR REPLACE(p.published_at,'T',' ')<=?)"}`).bind(...(pv?[mm[1]]:[mm[1],now])).first();return r?J(r):bad('Không tìm thấy bài viết',404)}
 if(m==='GET'&&p==='/api/admin/init-status'){const c=await db.prepare('SELECT COUNT(*) c FROM users').first<{c:number}>();return J({hasUsers:(c?.c||0)>0,setupTokenRequired:!!env.SETUP_TOKEN})}
 if(m==='POST'&&p==='/api/admin/setup'){const b=await body(req);const c=await db.prepare('SELECT COUNT(*) c FROM users').first<{c:number}>();
  if(c!.c>0)return bad('Hệ thống đã được khởi tạo',403);if(env.SETUP_TOKEN&&b.token!==env.SETUP_TOKEN)return bad('Mã khởi tạo không đúng',403);
  if(!/^\S+@\S+$/.test(s(b.email))||!strongPw(s(b.password,200)))return bad('Email không hợp lệ hoặc mật khẩu chưa đạt yêu cầu (10 ký tự, chữ hoa, chữ thường, số, ký tự đặc biệt)');
  const salt=rnd(16);await db.prepare('INSERT INTO users(email,name,pw_hash,salt,role) VALUES(?,?,?,?,?)').bind(s(b.email).toLowerCase(),s(b.name,100)||'Super Admin',await pbkdf2(s(b.password,200),salt),salt,'super_admin').run();return J({ok:true},201)}
 if(m==='POST'&&p==='/api/admin/login'){await limit(env,'login:'+ip,8,15);const b=await body(req);const us=await db.prepare('SELECT * FROM users WHERE email=?').bind(s(b.email).toLowerCase()).first<Row>();
  if(!us||(await pbkdf2(s(b.password,200),us.salt))!==us.pw_hash)return bad('Email hoặc mật khẩu không đúng',401);
  const rem=!!b.remember,maxSec=rem?2592000:86400;
  const t=rnd(32);await db.batch([db.prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now()),db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await sha(t),us.id,Date.now()+maxSec*1000)]);
  const isHttps=req.headers.get('x-forwarded-proto')==='https'||u.protocol==='https:';const cAttr=isHttps?'HttpOnly; Secure; SameSite=None; Path=/':'HttpOnly; SameSite=Lax; Path=/';
  return J({id:us.id,email:us.email,name:us.name||'',role:us.role,token:t,remember:rem},200,{'set-cookie':`s=${t}; ${cAttr}; Max-Age=${maxSec}`})}
 if(m==='POST'&&p==='/api/admin/logout'){const c=/(?:^|; )s=([^;]+)/.exec(req.headers.get('cookie')||'');const bh=/^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')||'');const tok=c?.[1]||bh?.[1];if(tok)await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(tok)).run();const isHttps=req.headers.get('x-forwarded-proto')==='https'||u.protocol==='https:';const cAttr=isHttps?'HttpOnly; Secure; SameSite=None; Path=/':'HttpOnly; SameSite=Lax; Path=/';return J({ok:true},200,{'set-cookie':`s=; ${cAttr}; Max-Age=0`})}
 if(p==='/api/admin/me'&&m==='GET')return J(await auth(req,env));
 if(p==='/api/admin/stats'){const u2=await auth(req,env);const q=async(sql:string)=>(await db.prepare(sql).first<{c:number}>())!.c;
  return J({products:await q('SELECT COUNT(*) c FROM products'),visible:await q('SELECT COUNT(*) c FROM products WHERE visible=1'),contact:await q("SELECT COUNT(*) c FROM products WHERE price_mode='contact'"),fixed:await q("SELECT COUNT(*) c FROM products WHERE price_mode='fixed'"),
  orders_new:await q("SELECT COUNT(*) c FROM orders WHERE status='pending'"),orders_processing:await q("SELECT COUNT(*) c FROM orders WHERE status IN('confirmed','preparing','shipping')"),orders_done:await q("SELECT COUNT(*) c FROM orders WHERE status='done'"),orders_cancelled:await q("SELECT COUNT(*) c FROM orders WHERE status='cancelled'"),
  consult_new:await q("SELECT COUNT(*) c FROM consultations WHERE status='new'"),revenue:await q("SELECT COALESCE(SUM(total),0) c FROM orders WHERE status='done'"),role:u2.role})}
 if(p==='/api/admin/imagekit-auth'){await auth(req,env,'products');if(!env.IMAGEKIT_PRIVATE_KEY)return bad('Chưa cấu hình ImageKit',503);const token=rnd(16),expire=Math.floor(Date.now()/1000)+600;
  const k=await crypto.subtle.importKey('raw',enc.encode(env.IMAGEKIT_PRIVATE_KEY),{name:'HMAC',hash:'SHA-1'},false,['sign']);
  return J({token,expire,signature:hex(await crypto.subtle.sign('HMAC',k,enc.encode(token+expire))),publicKey:env.IMAGEKIT_PUBLIC_KEY,urlEndpoint:env.IMAGEKIT_URL_ENDPOINT})}
 if(p==='/api/admin/products'){if(m==='GET'){await auth(req,env,'products');return J((await db.prepare('SELECT * FROM products ORDER BY id DESC').all()).results)}
  if(m==='POST'){const us=await auth(req,env,'products'),o=cleanProduct(await body(req));let res;try{res=await db.prepare(`INSERT INTO products(${PF.join(',')}) VALUES(${PF.map(()=>'?').join(',')})`).bind(...PF.map(k=>o[k])).run()}catch{return bad('Mã hoặc slug đã tồn tại')}
   if(o.image&&res.meta?.last_row_id)await db.prepare('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,1)').bind(res.meta.last_row_id,o.image).run();
   await log(env,us,'product.create',o.code);return J({ok:true},201)}}
 if((mm=/^\/api\/admin\/products\/(\d+)$/.exec(p))){const us=await auth(req,env,'products'),id=+mm[1];
  if(m==='PUT'){const o=cleanProduct(await body(req));try{await db.prepare(`UPDATE products SET ${PF.map(k=>k+'=?').join(',')} WHERE id=?`).bind(...PF.map(k=>o[k]),id).run()}catch{return bad('Mã hoặc slug đã tồn tại')}await log(env,us,'product.update',String(id));return J({ok:true})}
  if(m==='DELETE'){await db.prepare('DELETE FROM products WHERE id=?').bind(id).run();await log(env,us,'product.delete',String(id));return J({ok:true})}}
 if(p==='/api/admin/orders'&&m==='GET'){await auth(req,env,'orders');const st=u.searchParams.get('status');const r=await db.prepare(`SELECT o.*,(SELECT GROUP_CONCAT(name||' x'||qty,', ') FROM order_items WHERE order_code=o.code) items FROM orders o ${st?'WHERE status=?':''} ORDER BY created_at DESC LIMIT 200`).bind(...(st?[st]:[])).all();return J(r.results)}
 if((mm=/^\/api\/admin\/orders\/([A-Z0-9]+)$/.exec(p))&&m==='PUT'){const us=await auth(req,env,'orders'),b=await body(req);if(!STATUS.includes(b.status))return bad('Trạng thái không hợp lệ');
  await db.batch([db.prepare('UPDATE orders SET status=?,admin_note=? WHERE code=?').bind(b.status,s(b.admin_note,1000),mm[1]),db.prepare('INSERT INTO order_status_history(order_code,status,by_user) VALUES(?,?,?)').bind(mm[1],b.status,us.email)]);await log(env,us,'order.status',mm[1]+':'+b.status);return J({ok:true})}
 if(p==='/api/admin/consultations'&&m==='GET'){await auth(req,env,'orders');return J((await db.prepare('SELECT * FROM consultations ORDER BY id DESC LIMIT 200').all()).results)}
 if((mm=/^\/api\/admin\/consultations\/(\d+)$/.exec(p))&&m==='PUT'){const us=await auth(req,env,'orders'),b=await body(req);if(!['new','contacting','advised','converted','closed'].includes(b.status))return bad('Trạng thái không hợp lệ');
  await db.prepare('UPDATE consultations SET status=?,admin_note=? WHERE id=?').bind(b.status,s(b.admin_note,1000),+mm[1]).run();await log(env,us,'consult.update',mm[1]);return J({ok:true})}

 if(p==='/api/admin/customers'&&m==='GET'){await auth(req,env,'orders');return J((await db.prepare('SELECT c.*,(SELECT COUNT(*) FROM orders WHERE buyer_phone=c.phone) orders,(SELECT COALESCE(SUM(total),0) FROM orders WHERE buyer_phone=c.phone AND status=\'done\') spent FROM customers c ORDER BY id DESC LIMIT 300').all()).results)}
 if((mm=/^\/api\/admin\/customers\/(\d+)$/.exec(p))&&m==='PUT'){const us=await auth(req,env,'orders'),b=await body(req);await db.prepare('UPDATE customers SET note=? WHERE id=?').bind(s(b.note,1000),+mm[1]).run();await log(env,us,'customer.note',mm[1]);return J({ok:true})}
 if(p==='/api/admin/categories'){if(m==='GET'){await auth(req,env,'products');return J((await db.prepare('SELECT * FROM categories ORDER BY sort').all()).results)}
  if(m==='POST'){const us=await auth(req,env,'products'),b=await body(req);const nm=s(b.name,100),sl=s(b.slug,100).toLowerCase().replace(/[^a-z0-9-]/g,'');if(!nm||!sl)return bad('Cần nhập tên và slug danh mục');
   try{await db.prepare('INSERT INTO categories(name,slug,sort,visible) VALUES(?,?,?,?)').bind(nm,sl,n(b.sort),b.visible?1:0).run()}catch{return bad('Slug đã tồn tại')}await log(env,us,'category.create',sl);return J({ok:true},201)}}
 if((mm=/^\/api\/admin\/categories\/(\d+)$/.exec(p))){const us=await auth(req,env,'products'),id=+mm[1];
  if(m==='PUT'){const b=await body(req);const nm=s(b.name,100),sl=s(b.slug,100).toLowerCase().replace(/[^a-z0-9-]/g,'');if(!nm||!sl)return bad('Cần nhập tên và slug danh mục');
   try{await db.prepare('UPDATE categories SET name=?,slug=?,sort=?,visible=? WHERE id=?').bind(nm,sl,n(b.sort),b.visible?1:0,id).run()}catch{return bad('Slug đã tồn tại')}await log(env,us,'category.update',String(id));return J({ok:true})}
  if(m==='DELETE'){const c=await db.prepare('SELECT COUNT(*) c FROM products WHERE category_id=?').bind(id).first<{c:number}>();if(c!.c>0)return bad(`Danh mục còn ${c!.c} sản phẩm, hãy chuyển sản phẩm sang danh mục khác trước khi xóa`);
   await db.prepare('DELETE FROM categories WHERE id=?').bind(id).run();await log(env,us,'category.delete',String(id));return J({ok:true})}}

 if(p==='/api/admin/promotions'){const us=await auth(req,env,'products');if(m==='GET')return J((await db.prepare('SELECT * FROM promotions ORDER BY id DESC').all()).results);
  if(m==='POST'){const b=await body(req),pc=n(b.percent),nm=s(b.name,100);if(!nm||pc<1||pc>90)return bad('Cần nhập tên và mức giảm từ 1 đến 90%');if(b.starts&&b.ends&&b.ends<b.starts)return bad('Ngày kết thúc phải sau ngày bắt đầu');
   await db.prepare('INSERT INTO promotions(name,percent,category_id,starts,ends) VALUES(?,?,?,?,?)').bind(nm,pc,n(b.category_id)||null,s(b.starts,10),s(b.ends,10)).run();await log(env,us,'promo.create',nm);return J({ok:true},201)}}
 if((mm=/^\/api\/admin\/promotions\/(\d+)$/.exec(p))){const us=await auth(req,env,'products');if(m==='PUT'){const b=await body(req);await db.prepare('UPDATE promotions SET active=? WHERE id=?').bind(b.active?1:0,+mm[1]).run()}else if(m==='DELETE')await db.prepare('DELETE FROM promotions WHERE id=?').bind(+mm[1]).run();else return bad('Không hỗ trợ',405);await log(env,us,'promo.'+m,mm[1]);return J({ok:true})}
 if(p==='/api/admin/users'){const us=await auth(req,env,'users');if(m==='GET')return J((await db.prepare('SELECT id,email,name,role,created_at FROM users ORDER BY id').all()).results);
  if(m==='POST'){const b=await body(req),em=s(b.email,120).toLowerCase(),pw=s(b.password,200);if(!/^\S+@\S+$/.test(em))return bad('Email không hợp lệ');if(!['admin','orders','content'].includes(b.role))return bad('Vai trò không hợp lệ');if(!strongPw(pw))return bad('Mật khẩu chưa đạt yêu cầu');
   const salt=rnd(16);try{await db.prepare('INSERT INTO users(email,name,pw_hash,salt,role) VALUES(?,?,?,?,?)').bind(em,s(b.name,100),await pbkdf2(pw,salt),salt,b.role).run()}catch{return bad('Email đã tồn tại')}await log(env,us,'user.create',em);return J({ok:true},201)}}
 if((mm=/^\/api\/admin\/users\/(\d+)$/.exec(p))&&m==='DELETE'){const us=await auth(req,env,'users');if(+mm[1]===us.id)return bad('Không thể xóa tài khoản đang đăng nhập');await db.prepare("DELETE FROM users WHERE id=? AND role!='super_admin'").bind(+mm[1]).run();await log(env,us,'user.delete',mm[1]);return J({ok:true})}
 if(p==='/api/admin/profile'&&m==='PUT'){const us=await auth(req,env),b=await body(req);await db.prepare('UPDATE users SET name=? WHERE id=?').bind(s(b.name,100),us.id).run();return J({ok:true})}
 if(p==='/api/admin/password'&&m==='POST'){const us=await auth(req,env),b=await body(req);await limit(env,'pw:'+us.id,5,15);const row=await db.prepare('SELECT pw_hash,salt FROM users WHERE id=?').bind(us.id).first<Row>();
  if(!row||(await pbkdf2(s(b.current,200),row.salt))!==row.pw_hash)return bad('Mật khẩu hiện tại không đúng');if(!strongPw(s(b.new,200)))return bad('Mật khẩu mới chưa đạt yêu cầu');const salt=rnd(16);await db.prepare('UPDATE users SET pw_hash=?,salt=? WHERE id=?').bind(await pbkdf2(s(b.new,200),salt),salt,us.id).run();await log(env,us,'password.change','');return J({ok:true})}
 if(p==='/api/admin/products/bulk'&&m==='POST'){const us=await auth(req,env,'products'),b=await body(req),rows=Array.isArray(b.rows)?b.rows.slice(0,500):[];const cats=(await db.prepare('SELECT id,name FROM categories').all<Row>()).results;let ok=0;const errors:string[]=[];
  for(let i=0;i<rows.length;i++){const r=rows[i];try{const c=cats.find(x=>norm(x.name)===norm(s(r.category)));const pm=/lien he|contact/.test(norm(s(r.price_mode)))?'contact':(n(r.price)>0?'fixed':'contact');
   const o=cleanProduct({...r,category_id:c?.id,slug:s(r.slug)||slugify(s(r.name)),price_mode:pm,visible:1});
   const res=await db.prepare(`INSERT INTO products(${PF.join(',')}) VALUES(${PF.map(()=>'?').join(',')})`).bind(...PF.map(k=>o[k])).run();
   if(o.image&&res.meta?.last_row_id)await db.prepare('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,1)').bind(res.meta.last_row_id,o.image).run();
   ok++}
   catch(e){errors.push(`Dòng ${i+2}: `+(e instanceof Response?((await e.json()) as Row).error:'Mã hoặc slug đã tồn tại'))}}
  await log(env,us,'product.bulk',String(ok));return J({created:ok,errors:errors.slice(0,30)})}

 if((mm=/^\/api\/admin\/x\/([a-z-]+)(?:\/(\d+))?$/.exec(p))&&CR[mm[1]]){const us=await auth(req,env,'products'),c=CR[mm[1]],id=mm[2]?+mm[2]:0;
  if(m==='GET'&&!id)return J((await db.prepare(`SELECT * FROM ${c.t} ORDER BY sort,id`).all()).results);
  if(m==='DELETE'&&id){await db.prepare(`DELETE FROM ${c.t} WHERE id=?`).bind(id).run();await log(env,us,mm[1]+'.delete',String(id));return J({ok:true})}
  const b=await body(req);if(!s(b[c.f[0]]))return bad('Vui lòng nhập đủ thông tin bắt buộc');
  const v=c.f.map(k=>k==='active'?(b.active?1:0):k==='sort'?n(b.sort):k==='slug'?slugify(s(b.slug)||s(b.name)):s(b[k],500));
  try{if(m==='POST'&&!id)await db.prepare(`INSERT INTO ${c.t}(${c.f.join(',')}) VALUES(${c.f.map(()=>'?').join(',')})`).bind(...v).run();else if(m==='PUT'&&id)await db.prepare(`UPDATE ${c.t} SET ${c.f.map(k=>k+'=?').join(',')} WHERE id=?`).bind(...v,id).run();else return bad('Không hỗ trợ',405)}catch{return bad('Slug đã tồn tại')}
  await log(env,us,mm[1]+'.save',String(id));return J({ok:true})}
 if(p==='/api/admin/posts'){const us=await auth(req,env,'products');if(m==='GET')return J((await db.prepare('SELECT id,title,slug,category_id,status,published_at,created_at,image FROM posts ORDER BY id DESC').all()).results);
  if(m==='POST'){const o=cp(await body(req));try{await db.prepare(`INSERT INTO posts(${PO.join(',')}) VALUES(${PO.map(()=>'?').join(',')})`).bind(...PO.map(k=>o[k])).run()}catch{return bad('Slug bài viết đã tồn tại')}await log(env,us,'post.create',o.slug);return J({ok:true},201)}}
 if((mm=/^\/api\/admin\/posts\/(\d+)$/.exec(p))){const us=await auth(req,env,'products'),id=+mm[1];if(m==='GET')return J(await db.prepare('SELECT * FROM posts WHERE id=?').bind(id).first()||{});
  if(m==='PUT'){const o=cp(await body(req));try{await db.prepare(`UPDATE posts SET ${PO.map(k=>k+'=?').join(',')} WHERE id=?`).bind(...PO.map(k=>o[k]),id).run()}catch{return bad('Slug bài viết đã tồn tại')}await log(env,us,'post.update',String(id));return J({ok:true})}
  if(m==='DELETE'){await db.prepare('DELETE FROM posts WHERE id=?').bind(id).run();await log(env,us,'post.delete',String(id));return J({ok:true})}}
 if((mm=/^\/api\/admin\/products\/(\d+)\/images$/.exec(p))){const us=await auth(req,env,'products'),id=+mm[1];if(m==='GET')return J((await db.prepare('SELECT * FROM product_images WHERE product_id=? ORDER BY sort,id').bind(id).all()).results);
  if(m==='POST'){const b=await body(req),url=s(b.url,500);if(!url||!isImgUrl(url))return bad('Ảnh phải là đường dẫn https hoặc /assets/');const mx=await db.prepare('SELECT COALESCE(MAX(sort),0)+1 c FROM product_images WHERE product_id=?').bind(id).first<{c:number}>();
   await db.prepare('INSERT INTO product_images(product_id,url,sort) VALUES(?,?,?)').bind(id,url,mx!.c).run();await log(env,us,'image.add',String(id));return J({ok:true},201)}}
 if((mm=/^\/api\/admin\/images\/(\d+)$/.exec(p))){const us=await auth(req,env,'products'),im=await db.prepare('SELECT * FROM product_images WHERE id=?').bind(+mm[1]).first<Row>();if(!im)return bad('Không tìm thấy ảnh',404);
  if(m==='DELETE'){await db.prepare('DELETE FROM product_images WHERE id=?').bind(im.id).run();await log(env,us,'image.delete',String(im.id));return J({ok:true})}
  if(m==='PUT'){const b=await body(req);if(b.action==='cover'){await db.prepare('UPDATE products SET image=? WHERE id=?').bind(im.url,im.product_id).run();return J({ok:true})}
   const all=(await db.prepare('SELECT id FROM product_images WHERE product_id=? ORDER BY sort,id').bind(im.product_id).all<Row>()).results.map(x=>x.id),i=all.indexOf(im.id),j=b.action==='up'?i-1:i+1;if(j<0||j>=all.length)return J({ok:true});[all[i],all[j]]=[all[j],all[i]];
   await db.batch(all.map((x,k)=>db.prepare('UPDATE product_images SET sort=? WHERE id=?').bind(k,x)));return J({ok:true})}}
 if(p==='/api/admin/settings'&&m==='PUT'){const us=await auth(req,env,'settings'),b=await body(req);
  const ks=['brand','tagline','phone','zalo','facebook','tiktok','email','address','hours','bank','ship_fee','payments','perks','policy_shipping','policy_return','policy_privacy','policy_terms'];await db.batch(ks.filter(k=>k in b).map(k=>db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k,s(b[k],1000))));await log(env,us,'settings.update','');return J({ok:true})}
 return bad('Không tìm thấy',404)}
const E=(t:any)=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));
const crumb=(a:[string,string][])=>({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:a.map(([name,item],i)=>({'@type':'ListItem',position:i+1,name,item}))});
const absUrl=(o:string,img?:string)=>!img?'':img.startsWith('/')?o+img:img;
async function seoData(req:Request,env:Env,u:URL){const db=env.DB,o=u.origin,P=u.pathname.split('/').filter(Boolean),pv=await isAdminPreview(req,env,u),now=nowVN();
 const st=Object.fromEntries((await db.prepare('SELECT k,v FROM settings').all<Row>()).results.map(x=>[x.k,x.v])),brand=st.brand||'T Flora';
 const d:Row={brand,title:`${brand} – hoa tươi và giỏ quà trái cây`,desc:st.tagline||'Hoa tươi, giỏ quà trái cây và quà tặng thiết kế theo yêu cầu.',canonical:o+u.pathname,type:'website',image:o+'/assets/aistudio/image_1ca35161.png',ld:[],body:'',status:200,noindex:u.searchParams.get('preview')==='1'};
 if(P[0]==='p'&&P[1]){const r=await db.prepare(`SELECT p.*,c.name category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.slug=? ${pv?'':'AND p.visible=1'}`).bind(P[1]).first<Row>();if(!r){d.status=404;d.noindex=true;d.title='Không tìm thấy sản phẩm';return d}
  applyPromo(r,await promos(db));const price=r.sale_price>0?r.sale_price:r.price;const imgUrl=absUrl(o,r.image)||d.image;d.title=`${r.name} – ${brand}`;d.desc=r.short_desc||String(r.description).slice(0,155);d.image=imgUrl;
  d.ld.push({'@context':'https://schema.org','@type':'Product',name:r.name,sku:r.code,category:r.category_name||undefined,image:imgUrl||undefined,description:d.desc,brand:{'@type':'Brand',name:brand},...(r.price_mode==='fixed'?{offers:{'@type':'Offer',priceCurrency:'VND',price,url:d.canonical,availability:r.stock==='preorder'?'https://schema.org/PreOrder':'https://schema.org/InStock'}}:{})},crumb([['Trang chủ',o+'/'],['Sản phẩm',o+'/san-pham'],[r.name,d.canonical]]));
  d.body=`<h1>${E(r.name)}</h1><p>${E(d.desc)}</p><p>${r.price_mode==='fixed'?'Giá: '+price+' VND':'Liên hệ để nhận báo giá'}</p>`}
 else if(P[0]==='bai-viet'&&P[1]){const r=await db.prepare(`SELECT * FROM posts WHERE slug=? ${pv?'':"AND status='published' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?)"}`).bind(...(pv?[P[1]]:[P[1],now])).first<Row>();if(!r){d.status=404;d.noindex=true;d.title='Không tìm thấy bài viết';return d}
  const imgUrl=absUrl(o,r.image)||d.image;d.title=(r.seo_title||r.title)+` – ${brand}`;d.desc=r.seo_desc||r.excerpt;d.image=imgUrl;d.type='article';
  d.ld.push({'@context':'https://schema.org','@type':'Article',mainEntityOfPage:d.canonical,headline:r.title,description:d.desc,image:imgUrl||undefined,datePublished:r.published_at||r.created_at,author:{'@type':'Organization',name:brand},publisher:{'@type':'Organization',name:brand,logo:{'@type':'ImageObject',url:o+'/assets/aistudio/image_1ca35161.png'}}},crumb([['Trang chủ',o+'/'],['Bài viết',o+'/bai-viet'],[r.title,d.canonical]]));
  d.body=`<h1>${E(r.title)}</h1><p>${E(r.excerpt)}</p>`}
 else if(!P.length){d.ld.push({'@context':'https://schema.org','@type':'Florist',name:brand,url:o,logo:o+'/assets/aistudio/image_1ca35161.png',image:o+'/assets/images/banner_fresh_flowers_1796178283083.jpg',telephone:st.phone||undefined,email:st.email||undefined,address:st.address?{'@type':'PostalAddress',streetAddress:st.address,addressCountry:'VN'}:undefined,openingHours:st.hours||undefined,sameAs:[st.facebook].filter(Boolean)});
  const ps=(await db.prepare('SELECT name,slug FROM products WHERE visible=1 ORDER BY id DESC LIMIT 12').all<Row>()).results,po=(await db.prepare(`SELECT title,slug FROM posts WHERE status='published' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?) ORDER BY id DESC LIMIT 6`).bind(now).all<Row>()).results;
  d.body=`<h1>${E(brand)} – hoa tươi và giỏ quà trái cây</h1><ul>${ps.map(x=>`<li><a href="/p/${x.slug}">${E(x.name)}</a></li>`).join('')}</ul><ul>${po.map(x=>`<li><a href="/bai-viet/${x.slug}">${E(x.title)}</a></li>`).join('')}</ul>`}
 else{const T:Record<string,string>={'san-pham':'Sản phẩm','bai-viet':'Bài viết và kinh nghiệm chọn hoa','tu-van':'Tư vấn','gio-hang':'Giỏ hàng','tra-cuu':'Tra cứu đơn hàng','chinh-sach':'Chính sách'};d.title=`${T[P[0]]||'Trang'} – ${brand}`;if(['gio-hang','tra-cuu','tu-van'].includes(P[0]))d.noindex=true}
 return d}
async function page(req:Request,env:Env,u:URL){const [d,r]=await Promise.all([seoData(req,env,u),env.ASSETS.fetch(new Request(new URL('/',u).toString(),{headers:req.headers}))]);
 const ld=d.ld.map((x:any)=>`<script type="application/ld+json">${JSON.stringify(x).replace(/</g,'\\u003c')}</script>`).join('');
 const head=`<link rel="canonical" href="${E(d.canonical)}"><meta property="og:site_name" content="${E(d.brand)}"><meta property="og:locale" content="vi_VN"><meta property="og:title" content="${E(d.title)}"><meta property="og:description" content="${E(d.desc)}"><meta property="og:type" content="${d.type}"><meta property="og:url" content="${E(d.canonical)}">${d.image?`<meta property="og:image" content="${E(d.image)}"><meta name="twitter:image" content="${E(d.image)}">`:''}<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${E(d.title)}"><meta name="twitter:description" content="${E(d.desc)}">${d.noindex?'<meta name="robots" content="noindex">':''}${ld}`;
 let html=await r.text();
 html=html.replace(/<title>[\s\S]*?<\/title>/i,()=>`<title>${E(d.title)}</title>`);
 html=html.replace(/(<meta\s+name=["']description["']\s+content=)(["'])[\s\S]*?\2/i,(_,p,q)=>`${p}${q}${E(d.desc)}${q}`);
 html=html.replace(/<\/head>/i,()=>`${head}</head>`);
 html=html.replace(/(<main\b[^>]*\bid=["']app["'][^>]*>)/i,(_,m)=>`${m}${d.body}`);
 const h=new Headers(r.headers);h.delete('content-length');
 return new Response(html,{status:d.status,headers:h})}
async function sitemap(env:Env,u:URL){const db=env.DB,now=nowVN(),ps=(await db.prepare('SELECT slug,created_at FROM products WHERE visible=1').all<Row>()).results,po=(await db.prepare(`SELECT slug,COALESCE(NULLIF(published_at,''),created_at) d FROM posts WHERE status='published' AND (COALESCE(published_at,'')='' OR REPLACE(published_at,'T',' ')<=?)`).bind(now).all<Row>()).results,cats=(await db.prepare('SELECT id FROM categories WHERE visible=1').all<Row>()).results;
 const staticUrls=['/','/san-pham','/bai-viet','/chinh-sach/shipping','/chinh-sach/return','/chinh-sach/privacy','/chinh-sach/terms',...cats.map(c=>'/san-pham?cat='+c.id)];
 const items=[...staticUrls.map(x=>`<url><loc>${u.origin}${x}</loc></url>`),...ps.map(x=>`<url><loc>${u.origin}/p/${x.slug}</loc>${x.created_at?`<lastmod>${String(x.created_at).slice(0,10)}</lastmod>`:''}</url>`),...po.map(x=>`<url><loc>${u.origin}/bai-viet/${x.slug}</loc>${x.d?`<lastmod>${String(x.d).slice(0,10)}</lastmod>`:''}</url>`)];
 return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join('')}</urlset>`,{headers:{'content-type':'application/xml; charset=utf-8'}})}
export default{async fetch(req:Request,env:Env){const u=new URL(req.url),p=u.pathname;
 try{if(p==='/sitemap.xml')return await sitemap(env,u);
  if(p==='/robots.txt')return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /\nSitemap: ${u.origin}/sitemap.xml\n`,{headers:{'content-type':'text/plain'}});
  if(/^\/($|san-pham$|p\/|bai-viet|tu-van$|gio-hang$|tra-cuu$|chinh-sach\/)/.test(p))return await page(req,env,u);
  if(!p.startsWith('/api/'))return env.ASSETS.fetch(req);return await route(req,env,u,p)}
 catch(e){if(e instanceof Response)return e;console.error(e);return bad('Lỗi hệ thống, vui lòng thử lại',500)}}}
