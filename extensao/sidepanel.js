// BOUT Empresarial — painel lateral
(() => {
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => isFinite(v) ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—';
const pct = v => isFinite(v) ? (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '—';
const nf = (v, d = 1) => isFinite(v) ? v.toLocaleString('pt-BR', { maximumFractionDigits: d }) : '—';
const n = v => +v || 0;
const today = () => new Date().toISOString().slice(0, 10);
const store = {
  get: keys => new Promise(r => chrome.storage.local.get(keys, r)),
  set: obj => new Promise(r => chrome.storage.local.set(obj, r))
};
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400); }

const DEF = { tax: 6, ads: 8, pack: 2.5, mlC: 12, mlP: 17, mlFix: 6.5, logistic: 'full', ship: 20, target: 20, days: 30 };
let CFG = { ...DEF }, D = null, C = {}, TYPE = 'premium', TAB = 'anuncio', TAB_ID = null;

// ---------- cálculo (mesmas regras da calculadora do app) ----------
function fees(p, type, c) {
  const pctFee = n(type === 'classico' ? c.mlC : c.mlP) / 100;
  const fix = p < 79 && c.logistic === 'flex' ? n(c.mlFix) : 0;
  const ship = n(c.ship);
  const com = p * pctFee, tax = p * n(c.tax) / 100, ads = p * n(c.ads) / 100, cost = n(c.cost), pack = n(c.pack);
  const total = com + fix + ship + tax + ads + cost + pack;
  return { pct: pctFee, com, fix, ship, tax, ads, cost, pack, total, profit: p - total, margin: (p - total) / p, net: p - com - fix - ship };
}
function priceFor(targetMargin, type, c) {
  // menor preço com margem >= meta (busca por faixa: abaixo e acima de R$ 79)
  const t = targetMargin;
  for (const [lo, hi] of [[0.01, 78.995], [79, 1e6]]) {
    if (fees(hi, type, c).margin < t) continue;
    if (fees(lo, type, c).margin >= t) return lo;
    let a = lo, b = hi; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; fees(m, type, c).margin >= t ? b = m : a = m; }
    return Math.ceil(b * 100) / 100;
  }
  return NaN;
}

// ---------- leitura do anúncio ----------
async function activeTab() { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return t; }
async function read() {
  const t = await activeTab(); TAB_ID = t && t.id;
  if (!t || !/^https:\/\/([a-z0-9-]+\.)*mercadolivre\.com\.br\//.test(t.url || '')) { D = null; return render(); }
  try { D = await chrome.tabs.sendMessage(t.id, { type: 'BOUT_EXTRACT' }); }
  catch (e) { D = { ok: false, reload: true }; }
  if (D && D.ok) {
    const s = await store.get(['costs']); const saved = (s.costs || {})[D.itemId || D.url] || {};
    const days = D.created ? Math.max(1, Math.round((Date.now() - new Date(D.created).getTime()) / 864e5)) : null;
    C = {
      ...CFG, cost: '', ...saved,
      ship: saved.ship != null ? saved.ship : (D.freeShipping ? CFG.ship : 0),
      days: saved.days != null ? saved.days : (days || CFG.days),
      daysSrc: saved.days != null ? 'você' : (days ? 'página' : 'estimado')
    };
    TYPE = D.listingType || 'premium';
  }
  render();
}
async function saveCosts() {
  if (!D || !D.ok) return; const key = D.itemId || D.url; const s = await store.get(['costs']); const costs = s.costs || {};
  costs[key] = { cost: C.cost, pack: C.pack, ship: C.ship, days: C.daysSrc === 'você' ? C.days : undefined, tax: C.tax, ads: C.ads, mlC: C.mlC, mlP: C.mlP, logistic: C.logistic };
  await store.set({ costs });
}

// ---------- telas ----------
function render() { ({ anuncio: rAnuncio, comparar: rComparar, acomp: rAcomp, ajustes: rAjustes })[TAB](); badges(); }

function rAnuncio() {
  const el = $('#t-anuncio');
  if (!D) { el.innerHTML = `<div class="empty"><b>Abra um anúncio do Mercado Livre</b>Entre em qualquer anúncio e esta calculadora lê preço, vendas, frete e tipo de anúncio sozinha.</div>${manual()}`; bindManual(); return; }
  if (!D.ok) { el.innerHTML = `<div class="empty"><b>${D.reload ? 'Recarregue a página do anúncio' : 'Esta página não é um anúncio'}</b>${D.reload ? 'A extensão acabou de ser instalada ou atualizada. Aperte F5 no anúncio e clique em atualizar aqui.' : 'Abra a página de um produto (não a lista de busca) para ver os cálculos.'}</div>${manual()}`; bindManual(); return; }
  const p = D.price, f = fees(p, TYPE, C), fo = fees(p, TYPE === 'premium' ? 'classico' : 'premium', C);
  const tg = n(C.target) / 100, cls = !n(C.cost) ? '' : f.margin >= tg ? 'good' : f.margin >= 0 ? 'warn' : 'bad';
  const sold = D.sold ? D.sold.value : NaN, perDay = sold / n(C.days), revMonth = perDay * 30 * p, profMonth = perDay * 30 * f.profit;
  const img = D.images && D.images[0];
  const shipChip = D.freeShipping ? '<span class="chip g">Frete grátis · vendedor paga</span>' : `<span class="chip r">Comprador paga o frete${isFinite(D.buyerShipping) && D.buyerShipping ? ' · ' + brl(D.buyerShipping) : ''}</span>`;
  const ladder = [0.85, 0.9, 1, 1.1, 1.2].map(k => Math.round(p * k * 100) / 100);
  if (p > 70 && p < 95 && !ladder.includes(78.99)) ladder.push(78.99, 79); ladder.sort((a, b) => a - b);
  el.innerHTML = `
  <div class="card item">${img ? `<img src="${esc(img)}" alt="">` : '<div></div>'}<div><div class="t">${esc(D.title)}</div><div class="s">${esc([D.seller, D.condition].filter(Boolean).join(' · '))}${D.itemId ? ' · ' + esc(D.itemId) : ''}</div>
    <div class="chips">${shipChip}${D.isFull ? '<span class="chip y">FULL</span>' : ''}<span class="chip">${D.listingType === 'premium' ? 'Premium' : 'Clássico'} <span style="opacity:.6">· ${esc(D.src.listingType || '')}</span></span></div></div></div>

  <div class="h">Métricas do anúncio</div>
  <div class="grid">
    <div class="met"><small>Preço <i>página</i></small><strong>${brl(p)}</strong></div>
    <div class="met"><small>Vendidos <i>página</i></small><strong>${D.sold ? esc(D.sold.label.replace(/\s*vendid\w*/i, '')) : '—'}</strong></div>
    <div class="met"><small>Dias ativo <i>${esc(C.daysSrc)}</i></small><input type="number" min="1" id="days" value="${esc(C.days)}" aria-label="Dias ativo"></div>
    <div class="met"><small>Vendas por dia <i>estimado</i></small><strong>${nf(perDay, 1)}</strong></div>
    <div class="met"><small>Faturamento/mês <i>estimado</i></small><strong>${brl(revMonth)}</strong></div>
    <div class="met"><small>Avaliação <i>página</i></small><strong>${D.rating && isFinite(D.rating.value) ? nf(D.rating.value, 1) + ' ★' + (isFinite(D.rating.count) ? ' <span style="font-size:12px;color:var(--soft)">(' + nf(D.rating.count, 0) + ')</span>' : '') : '—'}</strong></div>
  </div>
  <p class="note">Vendas por dia = vendidos ÷ dias ativo. O Mercado Livre mostra os vendidos em faixas (ex.: +100), então é uma estimativa mínima. Para números exatos, use <b>Acompanhar</b>: a cada visita o app registra as vendas reais do período.</p>

  <div class="h">Seus custos</div>
  <div class="card"><div class="fields">
    <label class="f">Custo do produto (R$)<input type="number" step="any" min="0" data-c="cost" value="${esc(C.cost)}" placeholder="0,00"></label>
    <label class="f">Embalagem (R$)<input type="number" step="any" min="0" data-c="pack" value="${esc(C.pack)}"></label>
    <label class="f">Imposto (%)<input type="number" step="any" min="0" data-c="tax" value="${esc(C.tax)}"></label>
    <label class="f">Ads (% do preço)<input type="number" step="any" min="0" data-c="ads" value="${esc(C.ads)}"></label>
    <label class="f">Custo de envio (R$) <i>${D.freeShipping ? 'frete grátis: você paga' : 'comprador paga'}</i><input type="number" step="any" min="0" data-c="ship" value="${esc(C.ship)}"></label>
    <label class="f">Logística<select data-c="logistic"><option value="full" ${C.logistic === 'full' ? 'selected' : ''}>Full / Coleta / Agência</option><option value="flex" ${C.logistic === 'flex' ? 'selected' : ''}>Flex / Envio próprio</option></select></label>
    <label class="f">Comissão Clássico (%)<input type="number" step="any" min="0" data-c="mlC" value="${esc(C.mlC)}"></label>
    <label class="f">Comissão Premium (%)<input type="number" step="any" min="0" data-c="mlP" value="${esc(C.mlP)}"></label>
  </div></div>

  <div class="h">Resultado por venda</div>
  <div class="tog" id="typeTog"><button data-v="classico" aria-pressed="${TYPE === 'classico'}">Clássico ${pct(n(C.mlC) / 100)}</button><button data-v="premium" aria-pressed="${TYPE === 'premium'}">Premium ${pct(n(C.mlP) / 100)}</button></div>
  <div class="card res ${cls}"><small style="color:var(--soft);font-weight:600;font-size:12px">Lucro por venda · ${TYPE === 'premium' ? 'Premium' : 'Clássico'}</small>
    <div class="big num">${n(C.cost) ? brl(f.profit) : '—'}</div>
    <div class="sub">${n(C.cost) ? 'margem ' + pct(f.margin) + ' · você recebe ' + brl(f.net) + ' · no ' + (TYPE === 'premium' ? 'Clássico' : 'Premium') + ': ' + brl(fo.profit) : 'Digite o custo do produto para ver o lucro.'}</div>
    <table style="margin-top:10px">
      <tr><td>Preço de venda</td><td class="n">${brl(p)}</td></tr>
      <tr><td>Comissão <small>${pct(f.pct)}</small></td><td class="n">− ${brl(f.com)}</td></tr>
      <tr><td>Taxa fixa</td><td class="n">− ${brl(f.fix)}</td></tr>
      <tr><td>Custo de envio</td><td class="n">− ${brl(f.ship)}</td></tr>
      <tr><td>Imposto</td><td class="n">− ${brl(f.tax)}</td></tr>
      <tr><td>Ads</td><td class="n">− ${brl(f.ads)}</td></tr>
      <tr><td>Embalagem</td><td class="n">− ${brl(f.pack)}</td></tr>
      <tr><td>Custo do produto</td><td class="n">− ${brl(f.cost)}</td></tr>
      <tr class="tot"><td>Lucro</td><td class="n ${f.profit < 0 ? 'neg' : ''}">${brl(f.profit)}</td></tr>
    </table>
  </div>
  <div class="grid">
    <div class="met"><small>Lucro/mês <i>se vender igual</i></small><strong class="${profMonth < 0 ? 'neg' : ''}">${n(C.cost) ? brl(profMonth) : '—'}</strong></div>
    <div class="met"><small>Preço mínimo <i>lucro zero</i></small><strong>${brl(priceFor(0, TYPE, C))}</strong></div>
  </div>

  <div class="h">Calculadora de preço</div>
  <div class="card">
    <label class="f" style="margin-bottom:8px">Meta de margem (%)<input type="number" step="any" min="0" max="90" data-c="target" value="${esc(C.target)}"></label>
    <table><tr><td>Preço para ${nf(n(C.target), 1)}% de margem</td><td class="n" style="color:var(--y);font-weight:700">${brl(priceFor(tg, TYPE, C))}</td></tr></table>
    <table class="ladder" style="margin-top:8px">${ladder.map(lp => { const lf = fees(lp, TYPE, C); return `<tr><td>${brl(lp)}${lp === p ? ' <small>atual</small>' : ''}</td><td class="n ${lf.profit < 0 ? 'neg' : ''}">${brl(lf.profit)} <small>${pct(lf.margin)}</small></td></tr>`; }).join('')}</table>
  </div>

  <div class="btns">
    <button class="btn full" id="saveApp">Salvar no BOUT Empresarial</button>
    <button class="btn alt" id="track">Acompanhar</button>
    <button class="btn alt" id="cmp">Comparar</button>
    <button class="btn alt" id="photos">Baixar fotos</button>
    <button class="btn alt" id="openApp">Abrir o app</button>
  </div>
  <p class="note">Origem dos dados: <b>página</b> = lido do anúncio; <b>estimado</b> = calculado; <b>você</b> = digitado por você. Custo de envio e comissão exatos chegam com o login oficial do Mercado Livre (próxima etapa).</p>`;
  bindAnuncio();
}

function manual() {
  return `<div class="h">Cálculo rápido</div><div class="card"><div class="fields">
    <label class="f">Preço de venda (R$)<input type="number" step="any" id="mP" placeholder="0,00"></label>
    <label class="f">Custo do produto (R$)<input type="number" step="any" id="mC" placeholder="0,00"></label>
    <label class="f">Custo de envio (R$)<input type="number" step="any" id="mS" value="${esc(CFG.ship)}"></label>
    <label class="f">Tipo<select id="mT"><option value="classico">Clássico</option><option value="premium" selected>Premium</option></select></label>
  </div><div id="mR" style="margin-top:10px"></div></div>`;
}
function bindManual() {
  const go = () => { const p = n($('#mP').value); if (!p) { $('#mR').innerHTML = ''; return; } const f = fees(p, $('#mT').value, { ...CFG, cost: $('#mC').value, ship: $('#mS').value });
    $('#mR').innerHTML = `<table><tr><td>Lucro</td><td class="n ${f.profit < 0 ? 'neg' : 'pos'}">${brl(f.profit)}</td></tr><tr><td>Margem</td><td class="n">${pct(f.margin)}</td></tr><tr><td>Você recebe</td><td class="n">${brl(f.net)}</td></tr></table>`; };
  ['#mP', '#mC', '#mS', '#mT'].forEach(s => $(s).addEventListener('input', go));
}

function bindAnuncio() {
  $$('#t-anuncio [data-c]').forEach(i => i.addEventListener('change', async e => {
    const k = e.target.dataset.c; C[k] = e.target.tagName === 'SELECT' ? e.target.value : e.target.value; await saveCosts(); rAnuncio();
  }));
  $('#days').addEventListener('change', async e => { C.days = Math.max(1, n(e.target.value)); C.daysSrc = 'você'; await saveCosts(); rAnuncio(); });
  $('#typeTog').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { TYPE = b.dataset.v; rAnuncio(); } });
  $('#saveApp').onclick = saveToApp; $('#track').onclick = trackIt; $('#cmp').onclick = compareIt;
  $('#photos').onclick = () => { if (!D.images || !D.images.length) return toast('Nenhuma foto encontrada'); chrome.runtime.sendMessage({ type: 'BOUT_DOWNLOAD', urls: D.images, folder: D.title }, r => toast((r && r.count || 0) + ' fotos salvas em Downloads/BOUT')); };
  $('#openApp').onclick = () => chrome.tabs.create({ url: 'https://bout-empresarial.onrender.com/#calculos-prod' });
}

function snapshot() {
  const p = D.price, f = fees(p, TYPE, C), sold = D.sold ? D.sold.value : NaN;
  return { itemId: D.itemId, url: D.url, title: D.title, price: p, sold, soldLabel: D.sold ? D.sold.label : '', perDay: sold / n(C.days), freeShipping: D.freeShipping, full: D.isFull, type: TYPE, seller: D.seller, profit: n(C.cost) ? f.profit : NaN, margin: n(C.cost) ? f.margin : NaN, at: Date.now() };
}
async function saveToApp() {
  if (!n(C.cost)) toast('Dica: preencha o custo do produto antes de salvar');
  const s = await store.get(['outbox']); const outbox = s.outbox || [];
  outbox.push({ uid: (D.itemId || 'x') + '-' + Date.now(), name: D.title.slice(0, 120), itemId: D.itemId, url: D.url,
    mk: { price: D.price, cost: n(C.cost), pack: n(C.pack), tax: n(C.tax), ads: n(C.ads), other: 0, coupon: 0, target: n(C.target), mlC: n(C.mlC), mlP: n(C.mlP), mlLog: C.logistic, mlShip: n(C.ship), mlFix: n(C.mlFix) } });
  await store.set({ outbox });
  const tabs = await chrome.tabs.query({ url: 'https://bout-empresarial.onrender.com/*' });
  toast(tabs.length ? 'Enviado para a planilha de Produtos do app' : 'Salvo. Abra o app BOUT para ele entrar na planilha');
}
async function trackIt() {
  if (!D.itemId) return toast('Não achei o código do anúncio');
  const s = await store.get(['tracked']); const tracked = s.tracked || {};
  if (tracked[D.itemId]) { toast('Este anúncio já está sendo acompanhado'); return; }
  tracked[D.itemId] = { title: D.title, url: D.url, start: today(), snaps: [{ d: today(), price: D.price, sold: D.sold ? D.sold.value : null }] };
  await store.set({ tracked }); toast('Acompanhando. Abra este anúncio de vez em quando para registrar as vendas'); badges();
}
async function compareIt() {
  const s = await store.get(['compare']); const list = (s.compare || []).filter(x => (x.itemId || x.url) !== (D.itemId || D.url));
  list.push(snapshot()); await store.set({ compare: list.slice(-20) }); toast('Adicionado à comparação (' + Math.min(20, list.length) + ')'); badges();
}

async function rComparar() {
  const el = $('#t-comparar'), s = await store.get(['compare']), L = s.compare || [];
  if (!L.length) { el.innerHTML = '<div class="empty"><b>Nada para comparar ainda</b>Abra anúncios de concorrentes e clique em <b>Comparar</b> em cada um.</div>'; return; }
  const minP = Math.min(...L.map(x => x.price));
  el.innerHTML = `<div class="card tbl"><table><tr><th>Anúncio</th><th>Preço</th><th>Vendidos</th><th>Vendas/dia</th><th>Frete</th><th>Lucro</th><th></th></tr>
    ${L.map((x, i) => `<tr><td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title.slice(0, 46))}${x.title.length > 46 ? '…' : ''}</a><br><small style="color:var(--mute)">${esc(x.seller || '')}${x.full ? ' · FULL' : ''} · ${x.type === 'premium' ? 'Premium' : 'Clássico'}</small></td>
      <td class="n" style="${x.price === minP ? 'color:var(--green)' : ''}">${brl(x.price)}</td><td class="n">${esc((x.soldLabel || '').replace(/\s*vendid\w*/i, '') || '—')}</td><td class="n">${nf(x.perDay, 1)}</td><td class="n">${x.freeShipping ? 'grátis' : 'comprador'}</td>
      <td class="n ${x.profit < 0 ? 'neg' : ''}">${brl(x.profit)}</td><td><button class="x" data-i="${i}" aria-label="Remover">✕</button></td></tr>`).join('')}</table></div>
    <div class="grid"><div class="met"><small>Menor preço</small><strong>${brl(minP)}</strong></div><div class="met"><small>Preço médio</small><strong>${brl(L.reduce((a, x) => a + x.price, 0) / L.length)}</strong></div></div>
    <div class="btns"><button class="btn alt full" id="cmpClear">Limpar comparação</button></div>
    <p class="note">Lucro calculado com os seus custos no momento em que você adicionou cada anúncio.</p>`;
  el.querySelectorAll('.x').forEach(b => b.onclick = async () => { L.splice(+b.dataset.i, 1); await store.set({ compare: L }); rComparar(); badges(); });
  $('#cmpClear').onclick = async () => { await store.set({ compare: [] }); rComparar(); badges(); };
}

async function rAcomp() {
  const el = $('#t-acomp'), s = await store.get(['tracked']), T = s.tracked || {}, ids = Object.keys(T);
  if (!ids.length) { el.innerHTML = '<div class="empty"><b>Nenhum anúncio acompanhado</b>Em um anúncio, clique em <b>Acompanhar</b>. Cada vez que você abrir esse anúncio, o app registra preço e vendidos do dia e calcula as vendas reais do período.</div>'; return; }
  el.innerHTML = ids.map(id => { const t = T[id], a = t.snaps[0], z = t.snaps[t.snaps.length - 1];
    const days = Math.max(1, Math.round((new Date(z.d) - new Date(a.d)) / 864e5)), dSold = (z.sold != null && a.sold != null) ? z.sold - a.sold : NaN, dPrice = z.price - a.price;
    return `<div class="card"><div style="display:flex;gap:8px;align-items:flex-start"><a href="${esc(t.url)}" target="_blank" rel="noopener" style="flex:1;font-weight:700;color:var(--ink);text-decoration:none">${esc(t.title)}</a><button class="x" data-id="${esc(id)}" aria-label="Parar de acompanhar">✕</button></div>
      <div class="grid" style="margin-top:8px"><div class="met"><small>Preço atual</small><strong>${brl(z.price)} ${dPrice ? `<span style="font-size:12px" class="${dPrice < 0 ? 'neg' : 'pos'}">${dPrice < 0 ? '▼' : '▲'} ${brl(Math.abs(dPrice))}</span>` : ''}</strong></div>
      <div class="met"><small>Vendas no período <i>${t.snaps.length > 1 ? days + ' dias' : 'aguardando'}</i></small><strong>${t.snaps.length > 1 && isFinite(dSold) ? nf(dSold, 0) + ' <span style="font-size:12px;color:var(--soft)">(' + nf(dSold / days, 1) + '/dia)</span>' : '—'}</strong></div></div>
      <p class="note">Desde ${a.d.split('-').reverse().join('/')} · ${t.snaps.length} registro${t.snaps.length > 1 ? 's' : ''}. ${t.snaps.length < 2 ? 'Abra o anúncio em outro dia para medir as vendas.' : ''}</p></div>`; }).join('') +
    '<p class="note">As vendas do período usam a contagem de vendidos que o anúncio mostra. Quando ela aparece em faixa (ex.: +100), a diferença só muda quando a faixa muda.</p>';
  el.querySelectorAll('.x').forEach(b => b.onclick = async () => { delete T[b.dataset.id]; await store.set({ tracked: T }); rAcomp(); badges(); });
}

function rAjustes() {
  const el = $('#t-ajustes');
  el.innerHTML = `<div class="h">Padrões para novos anúncios</div><div class="card"><div class="fields">
    <label class="f">Imposto (%)<input type="number" step="any" data-k="tax" value="${esc(CFG.tax)}"></label>
    <label class="f">Ads (% do preço)<input type="number" step="any" data-k="ads" value="${esc(CFG.ads)}"></label>
    <label class="f">Embalagem (R$)<input type="number" step="any" data-k="pack" value="${esc(CFG.pack)}"></label>
    <label class="f">Custo de envio padrão (R$)<input type="number" step="any" data-k="ship" value="${esc(CFG.ship)}"></label>
    <label class="f">Comissão Clássico (%)<input type="number" step="any" data-k="mlC" value="${esc(CFG.mlC)}"></label>
    <label class="f">Comissão Premium (%)<input type="number" step="any" data-k="mlP" value="${esc(CFG.mlP)}"></label>
    <label class="f">Custo fixo &lt; R$ 79 (R$)<input type="number" step="any" data-k="mlFix" value="${esc(CFG.mlFix)}"></label>
    <label class="f">Logística<select data-k="logistic"><option value="full" ${CFG.logistic === 'full' ? 'selected' : ''}>Full / Coleta / Agência</option><option value="flex" ${CFG.logistic === 'flex' ? 'selected' : ''}>Flex / Envio próprio</option></select></label>
    <label class="f">Meta de margem (%)<input type="number" step="any" data-k="target" value="${esc(CFG.target)}"></label>
    <label class="f">Dias ativo padrão<input type="number" step="1" data-k="days" value="${esc(CFG.days)}"></label>
  </div></div>
  <p class="note">A comissão do Mercado Livre varia por categoria (Clássico costuma ficar entre 10% e 14% e Premium entre 15% e 19%). O custo de envio depende do peso. Confira no seu painel do Mercado Livre e ajuste aqui.</p>
  <div class="h">Próxima etapa</div><div class="card"><b>Login oficial do Mercado Livre</b><p class="note" style="margin-top:4px">Com o login, a extensão passa a buscar a comissão exata da categoria e o custo de envio exato do anúncio direto da API do Mercado Livre.</p></div>`;
  el.querySelectorAll('[data-k]').forEach(i => i.addEventListener('change', async e => { const k = e.target.dataset.k; CFG[k] = e.target.tagName === 'SELECT' ? e.target.value : n(e.target.value); await store.set({ cfg: CFG }); toast('Padrão salvo'); }));
}

async function badges() {
  const s = await store.get(['compare', 'tracked']); const c = (s.compare || []).length, t = Object.keys(s.tracked || {}).length;
  $('#cmpN').hidden = !c; $('#cmpN').textContent = c; $('#trkN').hidden = !t; $('#trkN').textContent = t;
}

// ---------- navegação e eventos ----------
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; TAB = b.dataset.t; $$('#tabs button').forEach(x => x.setAttribute('aria-selected', x === b)); $$('main section').forEach(s => s.hidden = s.id !== 't-' + TAB); render(); });
$('#refresh').onclick = () => { read(); toast('Anúncio lido de novo'); };
chrome.tabs.onActivated.addListener(() => read());
chrome.tabs.onUpdated.addListener((id, info) => { if (id === TAB_ID && info.status === 'complete') setTimeout(read, 900); });
chrome.runtime.onMessage.addListener(msg => { if (msg && msg.type === 'BOUT_PAGE_CHANGED') setTimeout(read, 300); });

(async () => { const s = await store.get(['cfg']); CFG = { ...DEF, ...(s.cfg || {}) }; read(); })();
})();
