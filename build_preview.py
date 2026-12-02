# Dựng bản xem thử một file: python3 tools/build_preview.py  (đọc public/*.html và tools/preview-shim.js)
import re
R=lambda f:open(f,encoding='utf8').read()
idx,adm,shim=R('public/index.html'),R('public/admin.html'),R('tools/preview-shim.js')
st=lambda t:re.search(r'<style>(.*?)</style>',t,re.S).group(1)
sc=lambda t:re.search(r'<script>([\s\S]*)</script>',t).group(1)
s1=sc(idx)
body=re.search(r'<body>([\s\S]*?)<script>',idx).group(1)
extra="#pv{background:#2c2f2e;color:#fff;font-size:13px;padding:8px 18px;display:flex;gap:6px 16px;flex-wrap:wrap;align-items:center}#pv a,#pv button{color:#fff;background:none;border:0;text-decoration:underline;cursor:pointer;font:inherit;padding:0}:root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{background:#fffdfb}"
wrap="""(()=>{const sf=['header','#app','footer','#quick'].map(s=>document.querySelector(s)),A=document.getElementById('a'),L=document.querySelector('#pv a');
function show(){const ad=location.hash.startsWith('#/admin');sf.forEach(e=>e.style.display=ad?'none':'');A.style.display=ad?'':'none';if(ad){document.getElementById('app').innerHTML='';window.bootAdmin()}else A.innerHTML='';L.textContent=ad?'Về cửa hàng':'Mở trang quản trị';L.href=ad?'#/':'#/admin'}
addEventListener('hashchange',show);show();document.getElementById('rs').onclick=()=>{try{localStorage.removeItem('tf_db');sessionStorage.removeItem('tf_s')}catch{}location.hash='#/';location.reload()}})();"""
out=f"""<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>T Flora – bản xem thử</title><meta name="robots" content="noindex">
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&display=swap" rel="stylesheet"><script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script><style>{st(idx)}{st(adm)}{extra}</style></head><body>
<div id="pv"><b>Bản xem thử</b><span>Dữ liệu lưu trong trình duyệt của bạn, chưa phải hệ thống thật trên Cloudflare.</span><span>Quản trị: admin@tflora.vn / tflora-demo-2026</span><a href="#/admin">Mở trang quản trị</a><button id="rs">Đặt lại dữ liệu mẫu</button></div>{body}<div id="a" style="display:none"></div>
<script>{shim}</script><script>(()=>{{{s1}}})();</script><script>(()=>{{{sc(adm)}}})();</script><script>{wrap}</script></body></html>"""
open('/mnt/user-data/outputs/tflora-preview.html','w',encoding='utf8').write(out);print(len(out))
open('/tmp/all.js','w',encoding='utf8').write('\n'.join(re.findall(r'<script>([\s\S]*?)</script>',out)))
