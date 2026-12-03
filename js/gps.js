/**
 * gps.js — Minha localização em tempo real (para o técnico em campo)
 *
 * O botão 📍 GPS liga o acompanhamento: aparece um ponto azul onde o aparelho
 * está (com o círculo da precisão) e ele se move conforme a pessoa anda.
 * Com uma CTO, CEO ou POP aberto no painel, mostra a distância até ele e
 * uma linha tracejada ligando os dois. Clicar de novo desliga.
 */

let gpsWatchId = null;
let gpsPos = null;            // { lat, lng, acc }
let gpsCentered = false;
const gpsLayer = L.layerGroup().addTo(map);
let gpsDot = null, gpsCircle = null, gpsLine = null;

function toggleMyLocation() {
  if (gpsWatchId !== null) return stopMyLocation();
  if (!navigator.geolocation) return toast('⚠️ Este aparelho não tem GPS disponível no navegador.');
  toast('📍 Buscando sua localização...');
  gpsCentered = false;
  gpsWatchId = navigator.geolocation.watchPosition(onGpsPosition, onGpsError, {
    enableHighAccuracy: true, maximumAge: 5000, timeout: 20000,
  });
  document.getElementById('tool-gps')?.classList.add('active');
}

function stopMyLocation() {
  if (gpsWatchId !== null) navigator.geolocation.clearWatch(gpsWatchId);
  gpsWatchId = null;
  gpsPos = null;
  gpsLayer.clearLayers();
  gpsDot = gpsCircle = gpsLine = null;
  document.getElementById('tool-gps')?.classList.remove('active');
  updateGpsDistance();
  toast('📍 Localização desligada');
}

function onGpsPosition(p) {
  gpsPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 0 };
  const ll = [gpsPos.lat, gpsPos.lng];
  if (!gpsDot) {
    gpsCircle = L.circle(ll, { radius: gpsPos.acc, color: '#3b82f6', weight: 1, fillColor: '#3b82f6', fillOpacity: 0.12, interactive: false }).addTo(gpsLayer);
    gpsDot = L.marker(ll, {
      icon: L.divIcon({ className: 'gps-dot-wrap', html: '<div class="gps-dot"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
      interactive: false, zIndexOffset: 2000, keyboard: false,
    }).addTo(gpsLayer);
  } else {
    gpsDot.setLatLng(ll);
    gpsCircle.setLatLng(ll).setRadius(gpsPos.acc);
  }
  if (!gpsCentered) {
    gpsCentered = true;
    map.setView(ll, Math.max(map.getZoom(), 17));
    toast(`📍 Você está aqui (precisão de ${Math.round(gpsPos.acc)} m)`);
  }
  updateGpsDistance();
}

function onGpsError(e) {
  const msg = e.code === 1
    ? 'Permita o acesso à localização para este site (no cadeado da barra de endereço ou nas configurações do celular).'
    : e.code === 3 ? 'O GPS demorou a responder. Vá para um lugar aberto e tente de novo.' : 'Não foi possível pegar a localização.';
  toast('⚠️ ' + msg);
  if (e.code === 1) stopMyLocation();
}

/** Posição do elemento aberto no painel (CTO, CEO, POP ou marca no cabo) */
function selectedPoint() {
  const id = STATE.selectedId;
  if (!id) return null;
  const pop = STATE.olts.find(o => o.id === id);
  if (pop) return { lat: pop.lat, lng: pop.lng, name: pop.name };
  const sp = STATE.splices.find(s => s.id === id);
  if (sp) return { lat: sp.lat, lng: sp.lng, name: sp.name };
  for (const p of STATE.olts) for (const pon of p.pons || []) for (const r of pon.ramais || []) {
    const c = (r.ctos || []).find(x => x.id === id);
    if (c) return c.lat ? { lat: c.lat, lng: c.lng, name: c.name } : null;
  }
  const mark = typeof findCableMark === 'function' ? findCableMark(id) : null;
  if (mark && mark.mark) return { lat: mark.mark.lat, lng: mark.mark.lng, name: mark.kind === 'reserve' ? 'reserva técnica' : 'emenda' };
  return null;
}

function formatGpsDist(m) {
  return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2).replace('.', ',') + ' km';
}

/** Atualiza a distância no painel e a linha até o elemento aberto */
function updateGpsDistance() {
  const box = document.getElementById('gps-distance');
  const target = selectedPoint();
  if (gpsLine) { gpsLayer.removeLayer(gpsLine); gpsLine = null; }
  if (!gpsPos || !target) {
    if (box) box.innerHTML = gpsPos ? '' : `<span style="color:var(--text3);">📍 Ligue o <b>GPS</b> (barra da esquerda) para ver a que distância você está.</span>`;
    return;
  }
  const d = map.distance([gpsPos.lat, gpsPos.lng], [target.lat, target.lng]);
  gpsLine = L.polyline([[gpsPos.lat, gpsPos.lng], [target.lat, target.lng]], { color: '#3b82f6', weight: 2, dashArray: '6 6', interactive: false }).addTo(gpsLayer);
  if (box) {
    const near = d <= Math.max(25, gpsPos.acc);
    box.innerHTML = near
      ? `<b style="color:#4ade80;">📍 Você está no local (${formatGpsDist(d)})</b>`
      : `📍 Você está a <b style="color:#60a5fa;">${formatGpsDist(d)}</b> daqui <span style="color:var(--text3);">(precisão ${Math.round(gpsPos.acc)} m)</span>`;
  }
}

// Ao abrir outro elemento no painel, recalcula
new MutationObserver(() => updateGpsDistance()).observe(document.getElementById('panelBody'), { childList: true });
