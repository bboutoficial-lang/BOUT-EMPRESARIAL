// Abre o painel lateral ao clicar no ícone da extensão
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Botão "BOUT" dentro do anúncio pede para abrir o painel
  if (msg && msg.type === 'BOUT_OPEN_PANEL' && sender.tab) {
    chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
    sendResponse({ ok: true });
  }
  // Baixar fotos do anúncio numa pasta organizada
  if (msg && msg.type === 'BOUT_DOWNLOAD' && Array.isArray(msg.urls)) {
    const folder = String(msg.folder || 'anuncio').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'anuncio';
    msg.urls.slice(0, 30).forEach((url, i) => {
      if (!/^https:\/\//.test(url)) return;
      const ext = (url.match(/\.(jpe?g|png|webp)(\?|$)/i) || [, 'jpg'])[1];
      chrome.downloads.download({ url, filename: `BOUT/${folder}/foto-${String(i + 1).padStart(2, '0')}.${ext}`, conflictAction: 'uniquify' });
    });
    sendResponse({ ok: true, count: Math.min(30, msg.urls.length) });
  }
  return true;
});
