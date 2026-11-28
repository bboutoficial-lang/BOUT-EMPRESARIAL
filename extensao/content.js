// BOUT Empresarial — leitura do anúncio do Mercado Livre (só leitura, nada é alterado no site)
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const txt = el => (el && el.textContent || '').replace(/\s+/g, ' ').trim();
  const num = s => {
    if (s == null) return NaN;
    if (typeof s === 'number') return s;
    const t = String(s).replace(/[^\d,.-]/g, '');
    if (!t) return NaN;
    // formato brasileiro: 1.234,56
    if (t.includes(',')) return parseFloat(t.replace(/\./g, '').replace(',', '.'));
    // "1.234" sem vírgula = milhar
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) return parseFloat(t.replace(/\./g, ''));
    return parseFloat(t);
  };

  function jsonLd() {
    const out = [];
    document.querySelectorAll('script[type="application/ld+json"]').forEach(s => {
      try { const j = JSON.parse(s.textContent); (Array.isArray(j) ? j : [j]).forEach(x => out.push(x)); } catch (e) {}
    });
    return out.find(x => x && (x['@type'] === 'Product' || (Array.isArray(x['@type']) && x['@type'].includes('Product')))) || null;
  }

  function soldFrom(text) {
    // "+100 vendidos", "+5mil vendidos", "Mais de 1.000 vendidos", "+1 mi vendidos"
    const m = String(text || '').match(/(\+|mais de)?\s*([\d.,]+)\s*(mil|milh[õo]es|mi)?\s*vendid\w*/i);
    if (!m) return null;
    let n = num(m[2]);
    const u = (m[3] || '').toLowerCase();
    if (u === 'mil') n *= 1000; else if (u === 'mi' || u.startsWith('milh')) n *= 1000000;
    return { value: Math.round(n), plus: !!m[1], label: m[0].replace(/\s+/g, ' ').trim() };
  }

  function extract() {
    const html = document.documentElement.innerHTML;
    const pick = re => { const m = html.match(re); return m ? m[1] : null; };
    const ld = jsonLd();
    const src = {};

    // ID do anúncio
    let itemId = pick(/"item_id"\s*:\s*"(MLB\d{6,})"/) || pick(/"id"\s*:\s*"(MLB\d{6,})"\s*,\s*"(?:site_id|title)"/);
    if (!itemId) { const m = location.href.match(/MLB-?(\d{6,})/i); if (m) itemId = 'MLB' + m[1]; }

    // Título
    const title = txt($('h1.ui-pdp-title')) || txt($('h1')) || (ld && ld.name) || ($('meta[property="og:title"]') || {}).content || '';

    // Preço atual
    let price = NaN;
    const metaPrice = $('meta[itemprop="price"]');
    if (metaPrice) { price = num(metaPrice.getAttribute('content')); src.price = 'página'; }
    if (!isFinite(price) && ld && ld.offers) { const o = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers; price = num(o.price || o.lowPrice); src.price = 'página'; }
    if (!isFinite(price)) {
      const box = $('.ui-pdp-price__second-line') || $('.ui-pdp-price');
      if (box) {
        const f = txt($('.andes-money-amount__fraction', box)), c = txt($('.andes-money-amount__cents', box));
        price = num(f + (c ? ',' + c : '')); src.price = 'página';
      }
    }
    // Preço original (riscado)
    const orig = $('.ui-pdp-price__original-value .andes-money-amount__fraction, s .andes-money-amount__fraction');
    const originalPrice = orig ? num(txt(orig) + (txt(orig.parentElement && $('.andes-money-amount__cents', orig.parentElement)) ? ',' + txt($('.andes-money-amount__cents', orig.parentElement)) : '')) : NaN;

    // Condição e vendidos
    const subtitle = txt($('.ui-pdp-subtitle')) || txt($('.ui-pdp-header__subtitle'));
    let sold = soldFrom(subtitle);
    if (!sold) sold = soldFrom(txt($('.ui-pdp-header'))) || soldFrom((html.match(/[+]?\s*[\d.,]+\s*(?:mil|mi)?\s*vendidos/i) || [])[0]);
    const condition = /usado/i.test(subtitle) ? 'Usado' : /recondicionado/i.test(subtitle) ? 'Recondicionado' : 'Novo';

    // Frete
    const shipEls = ['.ui-pdp-media__title', '.ui-pdp-shipping', '#shipping_summary', '.ui-pdp-container__row--shipping-summary', '[class*="shipping-summary"]', '.ui-pdp-buybox'];
    let shipText = '';
    for (const s of shipEls) { const el = $(s); if (el) { shipText += ' ' + txt(el); } }
    const freeHtml = pick(/"free_shipping"\s*:\s*(true|false)/);
    let freeShipping = freeHtml != null ? freeHtml === 'true' : /fr?ete gr[áa]tis|chegar[áa] gr[áa]tis|envio gr[áa]tis|gr[áa]tis/i.test(shipText);
    src.freeShipping = freeHtml != null ? 'página (dados)' : 'página';
    const logistic = pick(/"logistic_type"\s*:\s*"([a-z_]+)"/);
    const isFull = logistic === 'fulfillment' || /\bfull\b/i.test(txt($('.ui-pdp-promotions-pill-label'))) || !!$('[class*="fulfillment"]');
    const buyerShipping = (() => { if (freeShipping) return 0; const m = shipText.match(/R\$\s*([\d.,]+)/); return m ? num(m[1]) : NaN; })();

    // Tipo de anúncio (Premium = parcelamento sem juros)
    const lt = pick(/"listing_type_id"\s*:\s*"(gold_pro|gold_special|gold|free)"/);
    const installText = txt($('.ui-pdp-payment')) + ' ' + txt($('.ui-pdp-price__subtitles')) + ' ' + txt($('[class*="installments"]'));
    let listingType = lt === 'gold_pro' ? 'premium' : lt === 'gold_special' ? 'classico' : (/sem juros/i.test(installText) ? 'premium' : 'classico');
    src.listingType = lt ? 'página (dados)' : 'estimado pelo parcelamento';

    // Categoria, vendedor, avaliações, estoque
    const categoryId = pick(/"category_id"\s*:\s*"(MLB\d+)"/);
    const crumbs = [...document.querySelectorAll('.andes-breadcrumb__item a, .andes-breadcrumb a')].map(a => txt(a)).filter(Boolean);
    const seller = txt($('.ui-pdp-seller__header__title')) || txt($('.ui-pdp-seller__link-trigger')) || (pick(/"seller_name"\s*:\s*"([^"]{2,80})"/) || '');
    const rating = ld && ld.aggregateRating ? { value: num(ld.aggregateRating.ratingValue), count: num(ld.aggregateRating.reviewCount || ld.aggregateRating.ratingCount) } : null;
    const stockTxt = txt($('.ui-pdp-buybox__quantity__available'));
    const stock = stockTxt ? num(stockTxt) : NaN;

    // Data de criação (quando disponível nos dados da página)
    const created = pick(/"date_created"\s*:\s*"(\d{4}-\d{2}-\d{2}T[^"]+)"/) || pick(/"start_time"\s*:\s*"(\d{4}-\d{2}-\d{2}T[^"]+)"/);

    // Fotos
    let images = [];
    if (ld && ld.image) images = (Array.isArray(ld.image) ? ld.image : [ld.image]).filter(u => typeof u === 'string');
    document.querySelectorAll('.ui-pdp-gallery img, figure.ui-pdp-gallery__figure img').forEach(img => {
      const u = img.getAttribute('data-zoom') || img.getAttribute('data-src') || img.src; if (u && /^https:/.test(u)) images.push(u.replace(/-[A-Z]\.(jpe?g|webp)/, '-O.$1'));
    });
    images = [...new Set(images)].slice(0, 30);

    const isListing = !!(title && isFinite(price) && (itemId || $('.ui-pdp-container')));
    return {
      ok: isListing, url: location.href.split('#')[0], itemId, title, price, originalPrice, condition,
      sold, freeShipping, buyerShipping, isFull, logistic, listingType, categoryId, crumbs, seller,
      rating, stock, created, images, src, readAt: Date.now()
    };
  }

  // Responde ao painel lateral
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'BOUT_EXTRACT') { try { sendResponse(extract()); } catch (e) { sendResponse({ ok: false, error: String(e) }); } }
    return true;
  });

  // Registra histórico de anúncios acompanhados (uma vez por dia)
  function trackSnapshot() {
    const d = extract(); if (!d.ok || !d.itemId) return;
    chrome.storage.local.get(['tracked'], r => {
      const tracked = r.tracked || {}; const t = tracked[d.itemId]; if (!t) return;
      const day = new Date().toISOString().slice(0, 10), snaps = t.snaps || [];
      const snap = { d: day, price: d.price, sold: d.sold ? d.sold.value : null };
      if (snaps.length && snaps[snaps.length - 1].d === day) snaps[snaps.length - 1] = snap; else snaps.push(snap);
      t.snaps = snaps.slice(-120); t.title = d.title; tracked[d.itemId] = t;
      chrome.storage.local.set({ tracked });
    });
  }

  // Botão flutuante "BOUT" em anúncios
  function fab() {
    const d = extract(); if (!d.ok || document.getElementById('bout-fab')) return;
    const b = document.createElement('button');
    b.id = 'bout-fab'; b.type = 'button'; b.title = 'Abrir a calculadora BOUT ao lado do anúncio';
    const img = document.createElement('img'); img.src = chrome.runtime.getURL('icons/logo.png'); img.alt = '';
    const span = document.createElement('span'); span.textContent = 'Calcular lucro';
    const sm = document.createElement('small'); sm.textContent = 'BOUT Empresarial'; span.appendChild(sm);
    b.append(img, span);
    b.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'BOUT_OPEN_PANEL' }));
    document.body.appendChild(b);
  }

  setTimeout(() => { fab(); trackSnapshot(); }, 800);
  // páginas que mudam sem recarregar
  let last = location.href;
  setInterval(() => { if (location.href !== last) { last = location.href; const f = document.getElementById('bout-fab'); if (f) f.remove(); setTimeout(() => { fab(); trackSnapshot(); chrome.runtime.sendMessage({ type: 'BOUT_PAGE_CHANGED' }).catch?.(() => {}); }, 1200); } }, 1000);
})();
