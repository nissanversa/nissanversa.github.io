// Guarda o app no celular para abrir sem internet
// e, no Android, envia os registros guardados mesmo com o app fechado.
const CACHE = 'uso-carro-v16';
const ARQUIVOS = ['./', './index.html', './app.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const API = "https://script.google.com/macros/s/AKfycbzTmmkG8GP5tURbAXGbt9yafDcZkEu2s3BHfEJZAv3t9O-scNglmxffl5cfTcA5TOA5/exec";

// Instala a versão nova inteira de uma vez (sem pegar nada do cache do navegador)
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ARQUIVOS.map(a => fetch(a, { cache: 'reload' }).then(r => { if (!r.ok) throw new Error(a); return c.put(a, r); }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Abre SEMPRE pela cópia guardada no celular (instantâneo, com ou sem sinal).
// Atualizações chegam quando este arquivo muda de versão (CACHE acima).
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // planilha do Google vai direto
  const chave = req.mode === 'navigate' ? './index.html' : req;
  e.respondWith(
    caches.open(CACHE).then(c => c.match(chave, { ignoreSearch: true }).then(r => r ||
      fetch(req).then(resp => { if (resp.ok) c.put(req, resp.clone()); return resp; })
        .catch(() => c.match('./index.html'))
    ))
  );
});

// ---------- envio em segundo plano (Android) ----------
function idb(){ return new Promise((res,rej)=>{ const r=indexedDB.open("usoCarro",1); r.onupgradeneeded=()=>r.result.createObjectStore("kv"); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }); }
async function get(k){ const d=await idb(); return new Promise(res=>{ const q=d.transaction("kv").objectStore("kv").get(k); q.onsuccess=()=>res(q.result); q.onerror=()=>res(undefined); }); }
async function set(k,v){ const d=await idb(); return new Promise(res=>{ const t=d.transaction("kv","readwrite"); t.objectStore("kv").put(v,k); t.oncomplete=()=>res(); t.onerror=()=>res(); }); }

async function enviarFila(){
  let fila = (await get('usoCarroFila')) || [];
  while (fila.length) {
    const it = fila[0];
    const r = await fetch(API, { method:'POST', body: JSON.stringify(it), headers:{ 'Content-Type':'text/plain;charset=utf-8' } });
    const resp = await r.json(); // sem internet dá erro aqui e o Android tenta de novo depois
    fila = (await get('usoCarroFila')) || [];
    const ix = fila.findIndex(x => JSON.stringify(x) === JSON.stringify(it));
    if (ix < 0) continue;
    fila.splice(ix, 1);
    if (!resp.ok) {
      const f = (await get('usoCarroFalhas')) || [];
      f.push({
        resumo: it.acao === 'saida'
          ? 'Saída de ' + it.dados.nome + ' → ' + it.dados.destino + ' (' + it.dados.saidaData + ' ' + it.dados.saidaHora + ')'
          : 'Chegada (' + it.dados.chegadaData + ' ' + it.dados.chegadaHora + ')',
        erro: resp.erro || 'Erro desconhecido'
      });
      await set('usoCarroFalhas', f);
    }
    await set('usoCarroFila', fila);
  }
}

self.addEventListener('sync', e => {
  if (e.tag === 'enviar-fila') e.waitUntil(enviarFila());
});
