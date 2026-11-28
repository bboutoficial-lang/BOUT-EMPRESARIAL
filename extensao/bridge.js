// Ponte entre a extensão e o app BOUT Empresarial (bout-empresarial.onrender.com)
// Entrega ao app os anúncios salvos na extensão, para entrarem na planilha de Produtos.
(() => {
  function deliver() {
    chrome.storage.local.get(['outbox'], r => {
      const items = r.outbox || [];
      if (!items.length) return;
      window.postMessage({ source: 'bout-ext', type: 'BOUT_IMPORT_PRODUCTS', items }, location.origin);
    });
  }
  window.addEventListener('message', e => {
    if (e.source !== window || !e.data || e.data.source !== 'bout-app') return;
    if (e.data.type === 'BOUT_IMPORT_DONE' && Array.isArray(e.data.ids)) {
      chrome.storage.local.get(['outbox'], r => {
        const rest = (r.outbox || []).filter(x => !e.data.ids.includes(x.uid));
        chrome.storage.local.set({ outbox: rest });
      });
    }
    if (e.data.type === 'BOUT_APP_READY') deliver();
  });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.outbox) deliver(); });
  deliver();
})();
