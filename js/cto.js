/**
 * cto.js — Lançamento contínuo de CTOs vinculadas a um cabo
 */

let placingRamalContext = null; // { popId, ramalId, ponIndex, cableId, fiberIndex }

/** Prepara a interface para o lançamento sequencial de CTOs */
function preparePlaceCTO(popId, ramalId, cableId, fiberIndex) {
  const pop = STATE.olts.find(o => o.id === popId);
  if (!pop) return;

  let ponIndex = -1;
  pop.pons.forEach(p => {
    if (p.ramais && p.ramais.find(r => r.id === ramalId)) {
      ponIndex = p.index;
    }
  });

  if (ponIndex === -1) return;

  placingRamalContext = { popId, ramalId, ponIndex, cableId, fiberIndex };

  setTool('cto_place');
  toast('📦 Clique no cabo para lançar as CTOs (ESC para sair)');
}

/** Calcula distância ao quadrado entre dois pontos X,Y (pixels) */
function dist2(v, w) {
  return Math.pow(v.x - w.x, 2) + Math.pow(v.y - w.y, 2);
}

/** Encontra o ponto (L.Point) mais próximo de p num segmento v-w */
function getClosestPointOnSegment(p, v, w) {
  const l2 = dist2(v, w);
  if (l2 === 0) return v;
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return L.point(v.x + t * (w.x - v.x), v.y + t * (w.y - v.y));
}

/**
 * Encontra o ponto do traçado mais próximo de uma coordenada.
 * Retorna { segmentIndex, latlng, distancePx } ou null se o traçado tiver menos de 2 pontos.
 */
function findClosestOnPath(latlng, path) {
  if (!path || path.length < 2) return null;

  const pt = map.latLngToLayerPoint(latlng);
  let minDistanceSq = Infinity;
  let closestLayerPt = null;
  let segmentIndex = 0;

  for (let i = 0; i < path.length - 1; i++) {
    const p1 = map.latLngToLayerPoint(path[i]);
    const p2 = map.latLngToLayerPoint(path[i + 1]);
    const projPt = getClosestPointOnSegment(pt, p1, p2);
    const sqDist = dist2(pt, projPt);
    if (sqDist < minDistanceSq) {
      minDistanceSq = sqDist;
      closestLayerPt = projPt;
      segmentIndex = i;
    }
  }

  return {
    segmentIndex,
    latlng: map.layerPointToLatLng(closestLayerPt),
    distancePx: Math.sqrt(minDistanceSq),
  };
}

/** Retorna a coordenada com Snap (imã) e a distância em pixels até o cabo */
function snapToCable(lat, lng, cablePath) {
  return findClosestOnPath([lat, lng], cablePath);
}

/** Recebe o clique do mapa e adiciona uma nova CTO presa ao cabo */
function placeCTO(lat, lng) {
  if (!placingRamalContext) return;

  const { popId, ramalId, ponIndex, cableId, fiberIndex } = placingRamalContext;

  const cable = STATE.cables.find(c => c.id === cableId);
  if (!cable) {
     toast('⚠️ Cabo não encontrado!');
     return;
  }

  // Imã no cabo (tolerância de ~30 pixels)
  const snap = snapToCable(lat, lng, cable.path);
  if (!snap || snap.distancePx > 30) {
    toast('⚠️ A CTO deve ser colada sobre o cabo! Clique mais perto da linha.');
    return;
  }

  const pop = STATE.olts.find(o => o.id === popId);
  const pon = pop.pons.find(p => p.index === ponIndex);
  const ramal = pon.ramais.find(r => r.id === ramalId);

  if (!ramal.ctos) ramal.ctos = [];

  // Verifica se já existe uma CTO nesta mesma fibra ao longo deste cabo
  if (fiberIndex !== undefined && ramal.type !== 'desbalanceado') {
     const isFiberUsed = ramal.ctos.some(c => c.cableId === cableId && c.fiberIndex === fiberIndex);
     if (isFiberUsed) {
         alert('⚠️ Esta fibra já possui uma CTO conectada neste trecho! Em uma rede balanceada, você só pode colocar UMA CTO por fibra derivada do splitter.');
         setTool('select');
         return;
     }
  }

  // Busca a primeira CTO que ainda não foi posicionada no mapa
  const unplacedCto = ramal.ctos.find(c => !c.lat);
  let ctoName;

  if (unplacedCto) {
    unplacedCto.lat = snap.latlng.lat;
    unplacedCto.lng = snap.latlng.lng;
    unplacedCto.cableId = cableId;
    if (fiberIndex !== undefined) unplacedCto.fiberIndex = fiberIndex;
    ctoName = unplacedCto.name;
  } else {
    // Limite alcançado, não cria CTO nova além do especificado
    alert(`⚠️ Limite atingido! Você especificou apenas ${ramal.ctos.length} CTOs para o ramal "${ramal.name}". Se precisar de mais, aumente a quantidade no painel do POP.`);
    setTool('select');
    return;
  }

  saveLocal();
  renderAllCTOMarkers();
  if (STATE.selectedId === popId) renderPanel();

  toast(`✅ ${ctoName} fixada no cabo!`);
}

let ctoMarkersLayer = L.layerGroup().addTo(map);

// Nome, splitter e sinal em cima de cada CTO: só aparecem pelo botão 🏷️ Info CTO
let ctoLabelsOn = false;
try { ctoLabelsOn = localStorage.getItem('ctoLabelsOn') === '1'; } catch (e) {}
function applyCtoLabels() {
  document.getElementById('map').classList.toggle('hide-cto-labels', !ctoLabelsOn);
  document.getElementById('tool-ctoinfo')?.classList.toggle('active', ctoLabelsOn);
}
function toggleCtoLabels() {
  ctoLabelsOn = !ctoLabelsOn;
  try { localStorage.setItem('ctoLabelsOn', ctoLabelsOn ? '1' : '0'); } catch (e) {}
  applyCtoLabels();
  toast(ctoLabelsOn ? '🏷️ Nome, splitter e sinal das CTOs à mostra' : '🏷️ Informações das CTOs escondidas');
}
applyCtoLabels();
const ctoLabelEsc = s => String(s || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** Renderiza as CTOs e cuida do arraste mantendo o snap */
function renderAllCTOMarkers() {
  ctoMarkersLayer.clearLayers();

  STATE.olts.forEach(pop => {
    (pop.pons || []).forEach(pon => {
      (pon.ramais || []).forEach(ramal => {
        const signals = typeof ramalCtoSignals === 'function' ? ramalCtoSignals(pop, pon, ramal) : [];
        (ramal.ctos || []).forEach((cto, ctoIdx) => {
          if (cto.lat && cto.lng) {

            // Cor da fibra em que a CTO está; cinza tracejado quando o sinal não chega nela
            const hasSignal = !!getCtoSignal(cto).ramalId;
            const fColor = cto.fiberIndex ? FIBER_COLORS[(cto.fiberIndex - 1) % FIBER_COLORS.length] : null;
            const bgColor = !hasSignal ? '#64748b' : (fColor ? fColor.hex : (pon.color || '#3b82f6'));

            const icon = L.divIcon({
              html: `<div class="marker-cto" style="position:relative; background:${bgColor}; color:#000; border:2px ${hasSignal ? 'solid #fff' : 'dashed #ef4444'}; border-radius:4px; width:26px; height:26px; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:bold; box-shadow:0 2px 5px rgba(0,0,0,0.4);">
                       ${ctoIdx + 1}
                       <span class="cto-label"><b>${ctoLabelEsc(cto.name)}</b><span>${ctoLabelEsc(cto.ratio || '-')}${cto.attSplitter ? ' · ' + ctoLabelEsc(cto.attSplitter) : ''}</span><i style="color:${hasSignal ? signalColor(signals[ctoIdx]) : '#ef4444'}">${!hasSignal ? 'sem sinal' : signals[ctoIdx] !== null && signals[ctoIdx] !== undefined ? signals[ctoIdx].toFixed(2) + ' dBm' : '--'}</i></span>
                     </div>`,
              className: 'marker-cto',
              iconSize: [26, 26],
              iconAnchor: [13, 13],
            });

            const m = L.marker([cto.lat, cto.lng], {
              icon,
              draggable: true,
              zIndexOffset: 500,
            });

            // Tooltip lido na hora: renomear OLT/rota/ramal ou mudar fusões reflete aqui
            m.bindTooltip(() => {
              const s = getCtoSignal(cto);
              const info = getRamalInfo(s.ramalId);
              return `<b>${cto.name}</b><br>${info ? `${info.pop.name} · ${info.label}` : '⚠️ Sem sinal'}`
                + (s.cable && s.fiber ? `<br>${s.cable.name} · ${fiberLabel(s.fiber, s.cable.fibers)}` : '')
                + `<br>Splitter: ${cto.ratio}`;
            }, { direction: 'top', offset: [0, -10] });

            // Atualiza posição forçando Snap
            m.on('dragend', ev => {
              let { lat, lng } = ev.target.getLatLng();

              if (cto.cableId) {
                 const cable = STATE.cables.find(c => c.id === cto.cableId);
                 if (cable) {
                    const snap = snapToCable(lat, lng, cable.path);
                    // Puxa pro ponto mais perto da linha não importa o quão longe o usuário arrastou
                    if (snap) {
                        lat = snap.latlng.lat;
                        lng = snap.latlng.lng;
                        m.setLatLng([lat, lng]);
                        toast('🧲 CTO fixada de volta no cabo!');
                    }
                 }
              }

              cto.lat = lat;
              cto.lng = lng;
              saveLocal();
            });

            m.on('click', ev => {
                L.DomEvent.stopPropagation(ev);
                if (STATE.tool === 'eraser') {
                    ramal.ctos.splice(ramal.ctos.indexOf(cto), 1);
                    saveLocal(); // renumera as CTOs com nome padrão
                    renderAllCTOMarkers();
                    renderPanel();
                    toast('CTO removida!');
                } else {
                    setTool('select');
                    selectElement(cto.id);
                }
            });

            ctoMarkersLayer.addLayer(m);
          }
        });
      });
    });
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && STATE.tool === 'cto_place') {
    setTool('select');
    placingRamalContext = null;
    toast('✅ Lançamento de CTOs finalizado.');
  }
});
