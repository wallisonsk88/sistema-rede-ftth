/**
 * pwa.js — Instalar o sistema como aplicativo (celular e computador)
 *
 * Android/Chrome/Edge: aparece o botão "📲 Instalar app" (usa o pedido de
 * instalação do navegador). iPhone/iPad (Safari): mostra como adicionar à
 * Tela de Início, que é o único jeito que a Apple permite.
 */
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(e => console.warn('SW:', e)));
  }

  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) return;

  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const DISMISS_KEY = 'megafttx_install_dismissed';
  const dismissed = () => { try { return Date.now() - parseInt(localStorage.getItem(DISMISS_KEY) || '0') < 7 * 864e5; } catch (e) { return false; } };
  let deferred = null;

  const style = document.createElement('style');
  style.textContent = `
    #pwa-install { position: fixed; left: 50%; transform: translateX(-50%); bottom: 42px; z-index: 99990;
      display: flex; align-items: center; gap: 10px; width: min(440px, calc(100vw - 24px)); box-sizing: border-box;
      background: #3d1c09; color: #f1f5f9; border: 1px solid #f97316; border-radius: 12px;
      padding: 10px 12px; box-shadow: 0 8px 24px rgba(0,0,0,.45); font: 13px Inter, sans-serif; }
    #pwa-install img { width: 34px; height: 34px; border-radius: 8px; }
    #pwa-install .go { background: #f97316; color: #fff; border: 0; border-radius: 8px; padding: 8px 12px; font-weight: 700; cursor: pointer; white-space: nowrap; }
    #pwa-install .x { background: none; border: 0; color: #94a3b8; font-size: 18px; cursor: pointer; padding: 0 4px; }
    #pwa-ios { position: fixed; inset: 0; z-index: 99995; background: rgba(0,0,0,.7); display: flex; align-items: flex-end; justify-content: center; }
    #pwa-ios > div { background: #3d1c09; color: #f1f5f9; border-radius: 16px 16px 0 0; padding: 20px; width: 100%; max-width: 480px; font: 14px/1.5 Inter, sans-serif; }
    #pwa-ios ol { margin: 10px 0 14px 20px; } #pwa-ios b { color: #f97316; }
    #pwa-ios button { width: 100%; background: #f97316; color: #fff; border: 0; border-radius: 10px; padding: 12px; font-weight: 700; }`;
  document.head.appendChild(style);

  function showBanner() {
    if (dismissed() || document.getElementById('pwa-install')) return;
    const el = document.createElement('div');
    el.id = 'pwa-install';
    el.innerHTML = `<img src="/img/icons/icon-192.png" alt="">
      <div style="flex:1; min-width:0;"><b>Instalar o MEGA FTTX</b><br><span style="font-size:11px; color:#94a3b8;">Abre como aplicativo, com ícone na tela</span></div>
      <button class="go">📲 Instalar</button><button class="x" title="Agora não">✕</button>`;
    el.querySelector('.go').onclick = installApp;
    el.querySelector('.x').onclick = () => { try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) {} el.remove(); };
    document.body.appendChild(el);
  }

  function showIOSHelp() {
    const el = document.createElement('div');
    el.id = 'pwa-ios';
    el.innerHTML = `<div><b style="font-size:16px;">📲 Instalar no iPhone / iPad</b>
      <ol><li>Abra este site no <b>Safari</b>.</li>
      <li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima ⬆️).</li>
      <li>Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>.</li></ol>
      <button>Entendi</button></div>`;
    el.onclick = e => { if (e.target === el || e.target.tagName === 'BUTTON') el.remove(); };
    document.body.appendChild(el);
  }

  async function installApp() {
    if (deferred) {
      deferred.prompt();
      const { outcome } = await deferred.userChoice;
      deferred = null;
      document.getElementById('pwa-install')?.remove();
      if (outcome === 'accepted' && typeof toast === 'function') toast('✅ Aplicativo instalado! Procure o ícone MEGA FTTX.');
    } else if (isIOS) {
      showIOSHelp();
    } else {
      alert('Para instalar: abra o menu do navegador (⋮) e escolha "Instalar aplicativo" ou "Adicionar à tela inicial".');
    }
  }
  window.installApp = installApp;

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    showBanner();
  });
  window.addEventListener('appinstalled', () => document.getElementById('pwa-install')?.remove());
  if (isIOS) window.addEventListener('load', () => setTimeout(showBanner, 1500));
})();
