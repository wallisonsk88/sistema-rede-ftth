/**
 * panel.js — Renderização do painel lateral direito
 */

/** Troca a aba ativa do painel */
function switchTab(tab) {
  STATE.activeTab = tab;
  document.querySelectorAll('.panel-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('tab-' + tab)?.classList.add('active');
  renderPanel();
}

/** Renderiza o conteúdo do painel com base na aba ativa */
function renderPanel() {
  const body = document.getElementById('panelBody');
  switch (STATE.activeTab) {
    case 'props':
      body.innerHTML = renderProps();
      break;
    default:
      body.innerHTML = '';
      break;
  }

  // Controle Mobile
  const panel = document.getElementById('panelRight');
  if (panel) {
    if (STATE.selectedId) panel.classList.add('mobile-open');
    else panel.classList.remove('mobile-open');
    // POP abre o rack: painel mais largo
    const popOpen = STATE.activeTab === 'props' && STATE.olts.some(o => o.id === STATE.selectedId);
    panel.classList.toggle('panel-wide', popOpen);
    panel.classList.toggle('panel-full', popOpen && !!window.rackFull);
  }
  if (typeof afterRenderRack === 'function') afterRenderRack();
}

function closeMobilePanel() {
  const panel = document.getElementById('panelRight');
  if (panel) panel.classList.remove('mobile-open');
  STATE.selectedId = null;
  if (typeof updateSelectionStyle === 'function') updateSelectionStyle();
}

function toggleMobilePanel() {
  const panel = document.getElementById('panelRight');
  if (panel) {
    if (panel.classList.contains('mobile-open')) {
      closeMobilePanel();
    } else {
      panel.classList.add('mobile-open');
    }
  }
}

/** Renderiza o conteúdo da aba Propriedades */
function renderProps() {
  const id = STATE.selectedId;

  if (!id) {
    return `<div class="empty-panel">
      <div class="ep-icon">🖱️</div>
      <div class="ep-text">
        Selecione um elemento no mapa para ver suas propriedades.<br><br>
        <strong>Use a ferramenta POP</strong> na barra lateral para colocar um ponto de presença no mapa.
      </div>
    </div>`;
  }

  const pop = STATE.olts.find(o => o.id === id);
  if (pop) return renderPOPProps(pop);

  const cable = STATE.cables.find(c => c.id === id);
  if (cable) return renderCableProps(cable);

  const cableMark = typeof findCableMark === 'function' ? findCableMark(id) : null;
  if (cableMark) return renderCableMarkProps(cableMark);

  const splice = STATE.splices.find(s => s.id === id);
  if (splice) return renderSpliceProps(splice);

  // Verifica se é uma CTO
  let ctoContext = null;
  STATE.olts.forEach(pop => {
    (pop.pons || []).forEach(pon => {
      (pon.ramais || []).forEach(ramal => {
        (ramal.ctos || []).forEach(cto => {
          if (cto.id === id) {
            ctoContext = { pop, pon, ramal, cto };
          }
        });
      });
    });
  });

  if (ctoContext) return renderCTOProps(ctoContext.cto, ctoContext.pop, ctoContext.pon, ctoContext.ramal);

  return '';
}

// A página do POP (rack interativo) fica em rack.js

// ================================================================
//  SELEÇÃO E DELEÇÃO
// ================================================================

/** Lida com o clique em um elemento do mapa */
function handleElementClick(id, latlng) {
  if (STATE.tool === 'eraser') {
    deleteElement(id);
    return;
  }
  // O ponto clicado vale só para o elemento em que se clicou
  STATE.clickedLatLng = latlng || null;
  STATE.clickedOnId = latlng ? id : null;
  selectElement(id);
}

/** Ponto do cabo onde o usuário clicou (null se o cabo foi aberto de outro jeito) */
function cableClickPoint(cable) {
  return STATE.clickedLatLng && STATE.clickedOnId === cable.id ? STATE.clickedLatLng : null;
}

/** Volta a ver as fibras do cabo a partir da origem (sem ponto clicado) */
function viewCableFromOrigin(id) {
  STATE.clickedLatLng = null;
  STATE.clickedOnId = null;
  selectElement(id);
}

/** Seleciona um elemento e atualiza o painel */
function selectElement(id) {
  STATE.selectedId = id;
  renderPanel();
  if (typeof renderAllCableMarks === 'function') renderAllCableMarks(); // destaca a reserva/emenda selecionada
}

/** Deleta um elemento do mapa e do estado */
function deleteElement(id) {
  const pop = STATE.olts.find(o => o.id === id);
  if (pop) {
    map.removeLayer(pop.layer);
    STATE.olts = STATE.olts.filter(o => o.id !== id);
    toast('🗑️ POP removido');
  }

  if (STATE.selectedId === id) STATE.selectedId = null;
  updateStatusBar();
  renderPanel();
  saveLocal();
}

/** Renderiza as propriedades de um Cabo selecionado */
function renderCableProps(cable) {
  let originName = 'Origem Desconhecida';
  let rootPopId = null;
  let allRamais = [];

  let rootPop = null;
  if (cable.sourceType === 'pop' || cable.popId) {
     rootPop = STATE.olts.find(o => o.id === (cable.sourceId || cable.popId));
     if (rootPop) originName = 'POP: ' + rootPop.name;
  } else if (cable.sourceType === 'splice') {
     const splice = STATE.splices.find(s => s.id === cable.sourceId);
     if (splice) {
       originName = 'CEO: ' + splice.name;
       // Sobe pela árvore de CEOs até achar o cabo tronco que sai do POP
       let currentCable = STATE.cables.find(c => c.id === splice.cableId);
       while (currentCable && currentCable.sourceType === 'splice') {
           const parentSplice = STATE.splices.find(s => s.id === currentCable.sourceId);
           if (!parentSplice) break;
           currentCable = STATE.cables.find(c => c.id === parentSplice.cableId);
       }
       if (currentCable && (currentCable.sourceType === 'pop' || currentCable.popId)) {
           rootPop = STATE.olts.find(o => o.id === (currentCable.sourceId || currentCable.popId));
       }
     }
  }

  if (rootPop) {
     rootPopId = rootPop.id;
     const ponToOltMap = buildPonToOltMap(rootPop);
     (rootPop.pons || []).forEach(pon => {
       const accepts = cableAcceptsOlt(cable, ponToOltMap[pon.index]);
       (pon.ramais || []).forEach(r => {
         if (accepts || Object.values(cable.fiberMapping || {}).includes(r.id)) {
           allRamais.push({ id: r.id, name: getRamalInfo(r.id).label, color: pon.color });
         }
       });
     });
  }

  let html = `
    <div class="prop-group">
      <label>Nome do Cabo</label>
      <input type="text" class="input-full" value="${cable.name}" onchange="cableUpdate('${cable.id}', 'name', this.value)">
    </div>
    <div style="font-size:10px; opacity:0.8; margin-bottom:10px;">${originName}</div>
    ${rootPopId && isRootCable(cable) ? `
      <div class="prop-group">
        <label style="color:var(--primary); font-weight:bold;">Sai das OLTs (Opcional)</label>
        <div style="display:flex; flex-wrap:wrap; gap:6px 12px; background:var(--bg); padding:6px 8px; border-radius:6px; border:1px solid var(--border);">
          ${(STATE.olts.find(o => o.id === rootPopId).oltEquipments || []).map(o => `
            <label style="font-size:11px; display:flex; align-items:center; gap:5px; color:var(--text); cursor:pointer; margin:0; font-weight:normal;">
              <input type="checkbox" ${getCableOltIds(cable).includes(o.id) ? 'checked' : ''} onchange="toggleCableOltLink('${cable.id}', '${o.id}', this.checked)" style="accent-color:var(--primary);">
              ${o.name}
            </label>`).join('')}
        </div>
        <div style="font-size:9px; color:var(--text3); margin-top:2px;">Marque uma ou mais OLTs para listar só os ramais delas nas fibras abaixo. Nenhuma marcada = todas as OLTs do POP.</div>
      </div>
    ` : ''}

    <div class="prop-group">
      <label>Capacidade (Fibras)</label>
      <select class="input-full" onchange="cableUpdate('${cable.id}', 'fibers', parseInt(this.value))">
        ${[2, 4, 6, 12, 24, 36, 48, 72, 144].map(v => `<option value="${v}" ${cable.fibers === v ? 'selected' : ''}>${v} Fibras (FO)</option>`).join('')}
      </select>
    </div>

    <hr style="border:0; border-top:1px dashed var(--border); margin:15px 0;">
    <h3 style="margin-bottom:10px; font-size:12px; color:var(--text); text-transform:uppercase;">Tamanho, Reservas e Rompimentos</h3>
    ${renderCableMarksSection(cable)}
    <div style="margin-top:12px;">${typeof renderPhotoGallery === 'function' ? renderPhotoGallery(cable.id) : ''}</div>

    <hr style="border:0; border-top:1px dashed var(--border); margin:15px 0;">
    <h3 style="margin-bottom:10px; font-size:12px; color:var(--text); text-transform:uppercase;">Alocação de Fibras</h3>
  `;

  html += `<div style="display:flex; flex-direction:column; gap:8px;">`;

  // Calculate click distance
  let clickDist = 0;
  const clickPoint = cableClickPoint(cable);
  if (clickPoint) {
    clickDist = getDistanceAlongCable(clickPoint, cable.path);
  }

  // Mapeia onde cada ramal está sendo usado em OUTROS cabos tronco
  // (nos derivados ele chega por fusão, isso não é conflito)
  let ramalUsageMap = {};
  STATE.cables.forEach(c => {
     if (c.id === cable.id || !isRootCable(c)) return;
     if (c.fiberMapping) {
        for (let f in c.fiberMapping) {
           ramalUsageMap[c.fiberMapping[f]] = c.name || 'Outro Cabo';
        }
     }
  });

  const cuts = getFiberCuts(cable);
  const deadHere = Object.keys(cuts).filter(f => parseInt(f) <= cable.fibers && clickDist > cuts[f].dist + 1);
  if (deadHere.length) {
    const ceos = [...new Set(deadHere.map(f => cuts[f].splice.name))].join(', ');
    html += `
      <div style="font-size:11px; color:var(--text2); background:var(--surface2); border:1px dashed var(--border); border-radius:6px; padding:8px; margin-bottom:4px;">
        📍 Fibras vistas no ponto onde você clicou (${formatDist(clickDist)} da origem do cabo).
        As marcadas como cortadas foram fundidas na ${ceos}, antes deste ponto.
        <button class="btn-full" style="margin-top:6px;" onclick="viewCableFromOrigin('${cable.id}')">Ver fibras desde a origem do cabo</button>
      </div>`;
  }
  const isRoot = isRootCable(cable);
  const sourceSplice = isRoot ? null : STATE.splices.find(s => s.id === cable.sourceId);
  const sourceCable = sourceSplice ? STATE.cables.find(c => c.id === sourceSplice.cableId) : null;

  for(let i=1; i<=cable.fibers; i++) {
    const cIdx = (i - 1) % FIBER_COLORS.length;
    const fColor = FIBER_COLORS[cIdx];
    const mappedRamalId = cable.fiberMapping[i] || '';

    const earliestCutSplice = cuts[i] ? cuts[i].splice : null;

    // A fibra morre 1 metro após a CEO.
    let isDeadAtClick = earliestCutSplice && (clickDist > cuts[i].dist + 1);

    if (isDeadAtClick) {
      // Fibra morta (após a CEO) - SEM SELECTOR DE RAMAL
      html += `
        <div style="display:flex; align-items:center; gap:10px; background:var(--surface2); padding:6px; border-radius:6px; border:1px solid #dc2626; opacity:0.8;">
          <div style="width:16px; height:16px; border-radius:50%; background:${fColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
          <div style="flex:1;">
            <div style="font-size:10px; font-weight:600; margin-bottom:2px; color:var(--text2)">${fiberLabel(i, cable.fibers)}</div>
            <div style="width:100%; font-size:11px; padding:4px; background:rgba(220, 38, 38, 0.1); border:1px solid rgba(220, 38, 38, 0.4); color:#ef4444; border-radius:4px;">
              ✂️ Cortada (Sangria na ${earliestCutSplice.name})
            </div>
          </div>
          <div style="width:52px"></div>
        </div>
      `;
    } else {
      // Fibra normal
      let options = `<option value="">-- Livre --</option>`;
      allRamais.forEach(r => {
        const isUsed = ramalUsageMap[r.id];
        const isUsedText = isUsed ? ` (Usado: ${isUsed})` : '';
        // Se estiver sendo usado em outro cabo, mostramos visualmente e desabilitamos para evitar conflito
        options += `<option value="${r.id}" ${mappedRamalId === r.id ? 'selected' : ''} ${isUsed ? 'disabled' : ''}>${r.name}${isUsedText}</option>`;
      });

      // No tronco o usuário escolhe; no derivado a informação vem da fusão na CEO de origem
      let fiberControl;
      if (isRoot) {
        fiberControl = `
            <select style="width:100%; font-size:11px; padding:4px; background:var(--surface); border:1px solid var(--border); color:var(--text); border-radius:4px; outline:none;"
                    onchange="setFiberMapping('${cable.id}', ${i}, this.value)">
              ${options}
            </select>`;
      } else {
        const src = sourceSplice && sourceSplice.fusions && sourceSplice.fusions[cable.id] ? sourceSplice.fusions[cable.id][i] : null;
        const srcText = !src ? '' : isSplitterOutput(src)
          ? (sourceSplice.splitter ? `${splitterName(sourceSplice.splitter)} · ${splitterOutLabel(sourceSplice.splitter, src)}` : 'Splitter removido')
          : (sourceCable ? `F${src} do ${sourceCable.name}` : `F${src} — ⚠️ a ${sourceSplice.name} está sem cabo de entrada`);
        const info = getRamalInfo(mappedRamalId);
        fiberControl = `
            <div style="width:100%; font-size:11px; padding:4px; background:var(--bg); border:1px solid var(--border); border-radius:4px; color:${info ? 'var(--text)' : 'var(--text3)'};">
              ${info ? info.label : (src ? 'Fusionada, mas a fibra de origem não tem rota' : 'Sem fusão — sem sinal')}
              ${src ? `<div style="font-size:9px; color:var(--text3); margin-top:2px;">⬅️ ${sourceSplice.name}: ${srcText}</div>` : ''}
            </div>`;
      }

      html += `
        <div style="display:flex; align-items:center; gap:10px; background:var(--surface2); padding:6px; border-radius:6px; border:1px solid var(--border);">
          <div style="width:16px; height:16px; border-radius:50%; background:${fColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
          <div style="flex:1;">
            <div style="font-size:10px; font-weight:600; margin-bottom:2px; color:var(--text2)">${fiberLabel(i, cable.fibers)}</div>
            ${fiberControl}
          </div>
          ${mappedRamalId && rootPopId ? `
            <div style="display:flex;">
              <button onclick="highlightRamal('${rootPopId}', '${mappedRamalId}')" title="Destacar ramal no cabo" style="background:none; border:none; cursor:pointer; font-size:14px; padding:4px;">🔍</button>
              <button onclick="preparePlaceCTO('${rootPopId}', '${mappedRamalId}', '${cable.id}', ${i})" title="Lançar CTOs no mapa" style="background:none; border:none; cursor:pointer; font-size:14px; padding:4px;">📦</button>
            </div>
          ` : `<div style="width:52px"></div>`}
        </div>
      `;
    }
  }

  html += `</div>`;

  html += `
    <div style="margin-top:15px; display:flex; flex-direction:column; gap:8px;">
      <button class="btn-full primary" onclick="resumeCableDraw('${cable.id}')">
        ${currentEditingCableId === cable.id ? '🛑 Parar Traçado' : '➕ Continuar Traçado (Ponta)'}
      </button>
      <button class="btn-full" style="background:var(--surface2); border:1px solid var(--border); color:var(--text);" onclick="toggleGeomanEditCable('${cable.id}')">
        ${(typeof isGeomanEditingCableId !== 'undefined' && isGeomanEditingCableId === cable.id) ? '💾 Salvar Ajuste Fino' : '✏️ Ajuste Fino (Meio/Pontas)'}
      </button>
      <button class="btn-full" style="background:#dc262622; color:#ef4444; border:1px solid #dc262644;" onclick="removeCable('${cable.id}')">🗑️ Excluir Cabo</button>
    </div>
  `;

  return html;
}


function renderSpliceProps(splice) {
  if (!splice.fusions) splice.fusions = {};
  const sourceCable = STATE.cables.find(c => c.id === splice.cableId);
  const derivedCables = STATE.cables.filter(c => c.sourceType === 'splice' && c.sourceId === splice.id);

  let html = `
    <div class="panel-section">
      <div class="panel-section-title">
        <img src="img/ceo.svg" style="width:16px; height:16px; margin-right:5px; vertical-align:middle;" alt="CEO"> CEO / Emenda
      </div>

      <div class="fp-group">
        <label class="fp-label">Nome da Caixa</label>
        <input class="fp-input" value="${splice.name}"
          onchange="updateSpliceField('${splice.id}','name',this.value)">
      </div>

      <div class="fp-group">
        <label class="fp-label">Observações</label>
        <textarea class="fp-input" style="height:60px; resize:vertical;"
          onchange="updateSpliceField('${splice.id}','obs',this.value)">${splice.obs || ''}</textarea>
      </div>

      <!-- CABO DE ENTRADA: de onde vem o sinal da OLT para esta CEO -->
      <div class="fp-group" style="background:var(--bg3); padding:10px; border-radius:6px; border:1px solid var(--border);">
        <label class="fp-label" style="color:var(--primary); font-weight:bold;">🔌 Cabo de entrada (sinal que chega da OLT)</label>
        <select class="fp-input" onchange="setSpliceInputCable('${splice.id}', this.value)">
          ${(() => {
            const pos = [splice.lat, splice.lng];
            const near = getCablesAtSplice(splice).map(x => x.cable);
            if (sourceCable && !near.includes(sourceCable)) near.unshift(sourceCable);
            return near.map(c => `<option value="${c.id}" ${c.id === splice.cableId ? 'selected' : ''}>${c.name} — ${countActiveFibersAt(c, pos)} fibra(s) ativa(s)</option>`).join('');
          })()}
        </select>
        ${sourceCable ? '' : '<div style="font-size:10px; color:var(--red); margin-top:4px;">⚠️ Nenhum cabo chega nesta CEO. Arraste a CEO para cima do cabo que leva o sinal ou termine um cabo nela.</div>'}
        <div style="font-size:9px; color:var(--text3); margin-top:2px;">Cabos que passam ou chegam nesta caixa. Trocar desfaz as fusões desta CEO.</div>
      </div>

      <!-- PAINEL DO SPLITTER FÍSICO NA CEO -->
      <div class="fp-group" style="background:var(--bg3); padding:10px; border-radius:6px; border:1px solid var(--border);">
        <div style="font-size:12px; font-weight:bold; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;">
          <span>🎛️ Splitter</span>
        </div>
        <label class="fp-label" style="font-size:10px;">Instalar Splitter (trocar desconecta as saídas do splitter)</label>
        <select class="fp-input" onchange="installSplitterInSplice('${splice.id}', this.value)">
          <option value="" ${!splice.splitter ? 'selected' : ''}>Nenhum Splitter Instalado</option>
          <optgroup label="Balanceado (corta a fibra)">
            ${[2, 4, 8, 16, 32].map(n => `<option value="${n}" ${splice.splitter && !splice.splitter.ratio && splice.splitter.outputs === n ? 'selected' : ''}>Splitter 1:${n}</option>`).join('')}
          </optgroup>
          <optgroup label="Desbalanceado (a passagem segue no cabo)">
            ${Object.keys(SPLITTER_UNBAL).map(r => `<option value="U:${r}" ${splice.splitter && splice.splitter.ratio === r ? 'selected' : ''}>Splitter ${r}</option>`).join('')}
          </optgroup>
        </select>
        ${isUnbalancedSplitter(splice.splitter) ? `<div style="font-size:9px; color:var(--text3); margin-top:4px;">Fusione a ${splitterOutLabel(splice.splitter, 'S1')} no cabo derivado. A ${splitterOutLabel(splice.splitter, 'S2')} segue na mesma fibra até a próxima CEO, a não ser que você a fusione em outro cabo.</div>` : ''}
      </div>

      ${typeof renderPhotoGallery === 'function' ? renderPhotoGallery(splice.id) : ''}
    </div>

    <div class="panel-header">
      <div style="font-size:14px; margin-bottom:5px; display:flex; align-items:center; gap:6px;">
        <img src="img/ceo.svg" style="width:16px; height:16px;" alt="CEO"> ${splice.name}
      </div>
      <div style="font-size:10px; opacity:0.8;">Painel de Fusão Kanban (Arrastar e Soltar)</div>
    </div>

    <div style="padding:15px;">
      <button class="btn-full primary" style="margin-bottom:15px;" onclick="startCableFromSplice('${splice.id}')">
        🔌 Lançar Cabo Derivado
      </button>
  `;

  // Sinal de cada fibra do cabo de entrada nesta CEO: de qual OLT/PON/rota/ramal ela vem
  // e o que acontece com ela aqui (sangria, splitter ou passa direto)
  const fiberSignals = {};
  if (sourceCable) {
    const alongUses = getSpliceUsesAlong(sourceCable);
    const here = alongUses.find(u => u.splice.id === splice.id);
    const cuts = getFiberCuts(sourceCable);
    let active = 0;
    let rows = '';
    for (let j = 1; j <= sourceCable.fibers; j++) {
      const info = getRamalInfo(getFiberSignalAt(sourceCable, j, [splice.lat, splice.lng]));
      fiberSignals[j] = info;
      const fColor = FIBER_COLORS[(j - 1) % FIBER_COLORS.length];
      let detail;
      if (info) {
        active++;
        const sangrias = [];
        derivedCables.forEach(dc => Object.entries(splice.fusions[dc.id] || {}).forEach(([childFiber, src]) => {
          if (String(src) === String(j)) sangrias.push(`${dc.name} F${childFiber}`);
        }));
        const next = alongUses.filter(u => u.dist > here.dist && (u.fibers.has(j) || u.taps.has(j))).sort((a, b) => a.dist - b.dist)[0];
        const action = splice.splitter && splice.splitter.inputFiber == j
          ? `🎛️ Entra no ${splitterName(splice.splitter)}${splitterCutsInput(splice) ? '' : ` — a passagem segue no cabo${next ? ` até a ${next.splice.name}` : ''}`}`
          : sangrias.length ? `✂️ Sangria ➡️ ${sangrias.join(', ')}`
          : `➡️ Passa direto${next ? ` (usada na ${next.splice.name})` : ''}`;
        detail = `<div style="font-size:10px; font-weight:600; color:var(--green);">🟢 ${info.label}</div>
                  <div style="font-size:9px; color:var(--text3);">${action}</div>`;
      } else {
        const cut = cuts[j];
        const cutBefore = cut && cut.splice.id !== splice.id && cut.dist < here.dist;
        detail = `<div style="font-size:10px; color:var(--text3);">${cutBefore ? `✂️ Cortada na ${cut.splice.name} — sem sinal aqui` : '⚪ Não conectada na OLT'}</div>`;
      }
      rows += `
        <div style="display:flex; align-items:center; gap:8px; padding:5px 6px; border-radius:4px; border:1px solid ${info ? 'rgba(16,185,129,0.35)' : 'var(--border)'}; background:${info ? 'rgba(16,185,129,0.06)' : 'transparent'}; opacity:${info ? 1 : 0.65};">
          <div style="width:12px; height:12px; flex-shrink:0; border-radius:50%; background:${fColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
          <div style="flex:1; min-width:0;">
            <div style="font-size:10px; color:var(--text2);">${fiberLabel(j, sourceCable.fibers)}</div>
            ${detail}
          </div>
        </div>`;
    }
    html += `
      <details open style="margin-bottom:15px; background:var(--surface2); border:1px solid var(--border); border-radius:8px;">
        <summary style="padding:10px; font-size:11px; font-weight:700; color:var(--text); cursor:pointer; outline:none;">
          📡 Fibras do ${sourceCable.name} nesta CEO — <span style="color:var(--green);">${active} ativa(s)</span> de ${sourceCable.fibers}
        </summary>
        <div style="display:flex; flex-direction:column; gap:4px; padding:0 10px 10px;">${rows}</div>
      </details>`;
  }
  // Etiqueta curta do sinal (rota e ramal) para o quadro de fusão; o texto completo fica no title
  const signalTag = info => info
    ? `<span title="${info.label}" style="margin-left:auto; font-size:8px; font-weight:600; color:var(--green); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:90px;">🟢 ${info.ramal.name}</span>`
    : '';

  if (derivedCables.length === 0) {
      html += `<div style="font-size:11px; color:var(--text2); text-align:center; padding:20px;">Nenhum cabo derivado ainda. Lance um cabo derivado para começar a fusão.</div></div>`;
      return html;
  }
  // Draw Kanban Board for each derived cable
  derivedCables.forEach(dc => {
    html += `
      <div style="background:var(--surface2); border:1px solid var(--border); border-radius:8px; margin-bottom:15px; padding:10px;">
        <div style="text-align:center; font-size:11px; font-weight:bold; margin-bottom:10px; color:var(--text);">Fusão: ${sourceCable ? sourceCable.name : 'Tronco'} ➡️ ${dc.name}</div>
        <div class="fusion-board">

          <!-- Left Column (Trunk Fibers) -->
          <div style="flex:1; display:flex; flex-direction:column; gap:6px; border-right:1px dashed var(--border); padding-right:5px;">
            <div style="font-size:10px; text-align:center; color:var(--text2); margin-bottom:4px; line-height:1.3;">
              <b style="color:var(--text1)">${sourceCable ? sourceCable.name : 'Cabo Tronco'}</b><br>
              ${sourceCable ? `<span style="font-size:8px; color:var(--primary);">${sourceCable.fibers} FO</span>` : ''}
            </div>
    `;

    // Check how many times each trunk fiber is used in THIS splice
    const trunkFiberUses = {};
    derivedCables.forEach(ddc => {
       if (splice.fusions[ddc.id]) {
          Object.values(splice.fusions[ddc.id]).forEach(f => {
              if (typeof f === 'number' || !isNaN(f)) {
                  trunkFiberUses[f] = (trunkFiberUses[f] || 0) + 1;
              }
              if (typeof f === 'string' && f.startsWith('S')) {
                  trunkFiberUses[f] = true;
              }
          });
       }
    });

    // Fibras do cabo de entrada cortadas numa CEO anterior ou usadas numa CEO mais à frente
    // (mesma regra da propagação do sinal: a CTO não corta a fibra)
    const cutUpstreamFibers = {};
    const usedDownstreamFibers = {};
    if (sourceCable) {
      const alongUses = getSpliceUsesAlong(sourceCable);
      const here = alongUses.find(u => u.splice.id === splice.id);
      alongUses.forEach(u => {
        if (u.splice.id === splice.id) return;
        u.fibers.forEach(f => {
          if (u.dist < here.dist) cutUpstreamFibers[f] = true;
          else usedDownstreamFibers[f] = true;
        });
      });
    }

    // Renderiza as Fibras do Tronco
    const trunkFibers = sourceCable ? sourceCable.fibers : 12;
    for (let j = 1; j <= trunkFibers; j++) {
       const srcFColor = FIBER_COLORS[(j-1) % FIBER_COLORS.length];

       let isInputFiber = (splice.splitter && splice.splitter.inputFiber == j);
       let limit = 1; // Straight fusion limit
       let uses = trunkFiberUses[j] || 0;

       if (isInputFiber) {
          html += `
            <div style="padding:4px; border-radius:4px; border:1px solid rgba(168, 85, 247, 0.4); background:rgba(168, 85, 247, 0.1); display:flex; align-items:center; gap:6px; opacity:0.8;" title="No Splitter">
              <div style="width:10px; height:10px; border-radius:50%; background:${srcFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
              <span style="font-size:9px; color:#d8b4fe; font-weight:bold;">F${j} ${srcFColor.name} (no splitter)</span>${signalTag(fiberSignals[j])}
            </div>
          `;
       } else if (uses >= limit) {
          html += `
            <div style="padding:4px; border-radius:4px; border:1px solid rgba(255,255,255,0.05); background:rgba(0,0,0,0.2); display:flex; align-items:center; gap:6px; opacity:0.5;">
              <div style="width:10px; height:10px; border-radius:50%; background:${srcFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
              <span style="font-size:9px; color:var(--text2)">F${j} ${srcFColor.name} (usada)</span>${signalTag(fiberSignals[j])}
            </div>
          `;
       } else if (cutUpstreamFibers[j]) {
          html += `
            <div style="padding:4px; border-radius:4px; border:1px solid rgba(239,68,68,0.2); background:rgba(239,68,68,0.05); display:flex; align-items:center; gap:6px; opacity:0.6;" title="Cortada Antes">
              <div style="width:10px; height:10px; border-radius:50%; background:${srcFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
              <span style="font-size:9px; color:var(--red)">F${j} ${srcFColor.name} (cortada)</span>${signalTag(fiberSignals[j])}
            </div>
          `;
       } else if (usedDownstreamFibers[j]) {
          html += `
            <div draggable="true" ondragstart="dragFiber(event, ${j})" style="padding:4px; border-radius:4px; border:1px solid #eab308; background:rgba(234, 179, 8, 0.1); display:flex; align-items:center; gap:6px; cursor:grab; box-shadow:0 2px 4px rgba(0,0,0,0.2);" title="Usada na Frente">
              <div style="width:10px; height:10px; border-radius:50%; background:${srcFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
              <span style="font-size:9px; font-weight:600; color:#ca8a04;">F${j} ${srcFColor.name} (na frente)</span>${signalTag(fiberSignals[j])}
            </div>
          `;
       } else {
          html += `
            <div draggable="true" ondragstart="dragFiber(event, ${j})" style="padding:4px; border-radius:4px; border:1px solid var(--border); background:var(--surface); display:flex; align-items:center; gap:6px; cursor:grab; box-shadow:0 2px 4px rgba(0,0,0,0.2);">
              <div style="width:10px; height:10px; border-radius:50%; background:${srcFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
              <span style="font-size:9px; font-weight:600;">F${j} - ${srcFColor.name}</span>${signalTag(fiberSignals[j])}
            </div>
          `;
       }
    }

    html += `</div>`;

    // Middle Column (Splitter)
    if (splice.splitter) {
        html += `
          <!-- Middle Column (Splitter) -->
          <div class="fb-splitter" style="flex:1.2; display:flex; flex-direction:column; align-items:center; border-right:1px dashed var(--border); padding:0 5px;">
            <div style="font-size:10px; font-weight:bold; color:var(--primary); margin-bottom:8px; display:flex; align-items:center; gap:4px;">
              <div style="width:0; height:0; border-top:6px solid transparent; border-bottom:6px solid transparent; border-left:8px solid var(--primary);"></div>
              ${splitterName(splice.splitter)}
            </div>

            <!-- Entrada do Splitter -->
            <div class="fusion-drop-zone" ondrop="dropFiberToSplitter(event, '${splice.id}')" ondragover="allowDrop(event)" style="width:100%; text-align:center; padding:8px; border:1px dashed ${splice.splitter.inputFiber ? 'var(--primary)' : 'var(--text2)'}; border-radius:4px; margin-bottom:10px; background:var(--surface2);">
              <div style="font-size:8px; color:var(--text2); margin-bottom:4px;">ENTRADA (IN)</div>
        `;

        if (splice.splitter.inputFiber) {
            const inf = splice.splitter.inputFiber;
            const infColor = FIBER_COLORS[(inf-1) % FIBER_COLORS.length];
            html += `
              <div style="display:inline-flex; align-items:center; gap:6px; background:rgba(168, 85, 247, 0.15); padding:4px 8px; border-radius:4px; border:1px solid rgba(168, 85, 247, 0.4);">
                <div style="width:10px; height:10px; border-radius:50%; background:${infColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
                <span style="font-size:10px; font-weight:bold; color:#d8b4fe;">F${inf} ${infColor.name}</span>${signalTag(fiberSignals[inf])}
                <span onclick="removeSplitterInput('${splice.id}')" style="cursor:pointer; color:#ef4444; font-size:10px; margin-left:4px; font-weight:bold;" title="Remover Fibra">✕</span>
              </div>
            `;
        } else {
            html += `<div style="font-size:9px; color:var(--text2);">Arraste a Fibra Tronco aqui</div>`;
        }

        html += `</div>
            <!-- Saídas do Splitter -->
            <div style="font-size:8px; color:var(--text2); margin-bottom:4px;">SAÍDAS (OUT)</div>
            <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:4px;">
        `;

        for (let j = 1; j <= splice.splitter.outputs; j++) {
            const sId = 'S' + j;
            const outColor = typeof FIBER_COLORS !== 'undefined' ? FIBER_COLORS[(j-1) % FIBER_COLORS.length] : { hex: 'var(--primary)', name: '' };

            if (trunkFiberUses[sId]) {
               html += `
                 <div style="padding:4px; border-radius:4px; border:1px solid rgba(255,255,255,0.05); background:rgba(0,0,0,0.2); display:flex; align-items:center; gap:4px; opacity:0.5;">
                   <div style="width:8px; height:8px; border-radius:50%; background:${outColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
                   <span style="font-size:8px; color:var(--text2)">${splitterOutLabel(splice.splitter, sId)} · ${outColor.name}</span>
                 </div>
               `;
            } else if (!splice.splitter.inputFiber) {
               html += `
                 <div style="padding:4px; border-radius:4px; border:1px solid var(--border); background:var(--surface2); display:flex; align-items:center; gap:4px; opacity:0.3;" title="Alimente o splitter primeiro!">
                   <div style="width:8px; height:8px; border-radius:50%; background:${outColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
                   <span style="font-size:8px; color:var(--text2)">${splitterOutLabel(splice.splitter, sId)} · ${outColor.name}</span>
                 </div>
               `;
            } else {
               html += `
                 <div draggable="true" ondragstart="dragFiber(event, '${sId}')" style="padding:4px; border-radius:4px; border:1px solid ${outColor.hex}; background:rgba(59, 130, 246, 0.05); display:flex; align-items:center; gap:4px; cursor:grab; box-shadow:0 1px 2px rgba(0,0,0,0.2);" title="${outColor.name}">
                   <div style="width:8px; height:8px; border-radius:50%; background:${outColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
                   <span style="font-size:8px; font-weight:bold; color:var(--text1)">${splitterOutLabel(splice.splitter, sId)} · ${outColor.name}</span>
                 </div>
               `;
            }
        }
        html += `</div></div>`;
    }

    html += `
          <!-- Right Column (Derived Fibers) -->
          <div style="flex:1; display:flex; flex-direction:column; gap:6px; padding-left:10px;">
            <div style="font-size:10px; text-align:center; color:var(--text2); margin-bottom:4px;">Cabo Derivado (Solte Aqui)</div>
    `;

    for (let i = 1; i <= dc.fibers; i++) {
       const subFColor = FIBER_COLORS[(i-1) % FIBER_COLORS.length];
       const currentSrcFiber = splice.fusions[dc.id] ? splice.fusions[dc.id][i] : null;

       if (currentSrcFiber) {
           let srcFColor, srcLabel, isDead;
           if (typeof currentSrcFiber === 'string' && currentSrcFiber.startsWith('S')) {
               srcFColor = { hex: '#3b82f6' }; // Azul primary
               srcLabel = splice.splitter ? 'SPL ' + splitterOutLabel(splice.splitter, currentSrcFiber) : 'SPL ' + currentSrcFiber;
               isDead = false; // Splitter local não "morre" no meio do caminho, depende do input dele (o que verificamos no setFusion)
           } else {
               srcFColor = FIBER_COLORS[(parseInt(currentSrcFiber)-1) % FIBER_COLORS.length];
               srcLabel = 'F' + currentSrcFiber + ' ' + srcFColor.name;
               isDead = cutUpstreamFibers[currentSrcFiber];
           }

           if (isDead) {
             html += `
               <div style="padding:6px; border-radius:4px; border:1px solid #ef4444; background:rgba(239, 68, 68, 0.15); display:flex; justify-content:space-between; align-items:center;" title="Atenção: A fibra de origem ${srcLabel} foi cortada em uma CEO anterior. O sinal não chega aqui!">
                 <div style="display:flex; align-items:center; gap:4px; opacity:0.6;">
                   <div style="width:8px; height:8px; border-radius:2px; background:${srcFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
                   <span style="font-size:10px; font-weight:bold; color:#fca5a5;"><strike>${srcLabel}</strike> (Sem Sinal) ➡️ F${i} ${subFColor.name}</span>
                   <div style="width:8px; height:8px; border-radius:50%; background:${subFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
                 </div>
                 <button onclick="removeFusion('${splice.id}', '${dc.id}', ${i})" style="background:none; border:none; cursor:pointer; color:#ef4444; font-size:12px; display:flex; align-items:center; justify-content:center; width:20px; height:20px;" title="Remover Fusão Morta">✖</button>
               </div>
             `;
           } else {
             html += `
               <div style="padding:6px; border-radius:4px; border:1px solid #f97316; background:rgba(249, 115, 22, 0.15); display:flex; justify-content:space-between; align-items:center;">
                 <div style="display:flex; align-items:center; gap:4px;">
                   <div style="width:8px; height:8px; border-radius:2px; background:${srcFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
                   <span style="font-size:10px; font-weight:bold; color:#fdba74;">${srcLabel} ➡️ F${i} ${subFColor.name}</span>
                   <div style="width:8px; height:8px; border-radius:50%; background:${subFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
                   ${signalTag(getRamalInfo(dc.fiberMapping[i]))}
                 </div>
                 <button onclick="removeFusion('${splice.id}', '${dc.id}', ${i})" style="background:none; border:none; cursor:pointer; color:#ef4444; font-size:12px; display:flex; align-items:center; justify-content:center; width:20px; height:20px;" title="Desfazer Fusão">✖</button>
               </div>
             `;
           }
       } else {
           html += `
             <div ondragover="allowDrop(event)" ondrop="dropFiber(event, '${splice.id}', '${dc.id}', ${i})"
                  style="padding:6px; border-radius:4px; border:1px dashed var(--border); background:rgba(255,255,255,0.02); display:flex; align-items:center; gap:6px; min-height:28px;">
               <div style="width:12px; height:12px; border-radius:50%; background:${subFColor.hex}; border:1px solid rgba(255,255,255,0.65);"></div>
               <span style="font-size:10px; color:var(--text2)">F${i} ${subFColor.name} — solte a fibra</span>
             </div>
           `;
       }
    }

    html += `</div></div></div>`;
  });

  html += `</div>`;
  return html;
}

// Funções de Arrastar e Soltar (Kanban)
window.dragFiber = function(ev, srcFiberIndex) {
  ev.dataTransfer.setData("srcFiber", srcFiberIndex);
}

window.allowDrop = function(ev) {
  ev.preventDefault();
}

window.dropFiber = function(ev, spliceId, destCableId, destFiberIndex) {
  ev.preventDefault();
  const srcFiber = ev.dataTransfer.getData("srcFiber");
  if (srcFiber) {
    setFusion(spliceId, destCableId, destFiberIndex, srcFiber);
  }
}

window.removeFusion = function(spliceId, destCableId, destFiberIndex) {
  setFusion(spliceId, destCableId, destFiberIndex, null);
}

// Manipulação do Splitter Físico
window.installSplitterInSplice = function(spliceId, value) {
  const splice = STATE.splices.find(s => s.id === spliceId);
  if (!splice) return;

  // Trocar ou remover o splitter desconecta as fusões que saíam dele (S1, S2...)
  Object.values(splice.fusions || {}).forEach(fus => {
    Object.keys(fus).forEach(f => { if (isSplitterOutput(fus[f])) delete fus[f]; });
  });
  const inputFiber = splice.splitter ? splice.splitter.inputFiber : null;

  if (!value) {
    delete splice.splitter;
  } else if (String(value).startsWith('U:')) {
    splice.splitter = { outputs: 2, ratio: value.slice(2), inputFiber };
  } else {
    splice.splitter = { outputs: parseInt(value), inputFiber };
  }
  saveLocal();
  renderPanel();
}

/** Troca o cabo de entrada da CEO (cabo que passa ou chega nela); desfaz as fusões porque as fibras mudam */
window.setSpliceInputCable = function(spliceId, cableId) {
  const splice = STATE.splices.find(s => s.id === spliceId);
  const cable = STATE.cables.find(c => c.id === cableId);
  if (!splice || !cable || splice.cableId === cableId) return;

  const hasFusions = Object.values(splice.fusions || {}).some(f => Object.keys(f).length) || (splice.splitter && splice.splitter.inputFiber);
  if (hasFusions && !confirm(`Trocar o cabo de entrada da ${splice.name} desfaz as fusões dela. Continuar?`)) {
    renderPanel();
    return;
  }
  splice.cableId = cableId;
  splice.fusions = {};
  if (splice.splitter) splice.splitter.inputFiber = null;

  // Encosta a CEO no traçado do novo cabo de entrada (e a ponta dos cabos que saem dela)
  const snap = snapToCable(splice.lat, splice.lng, cable.path);
  if (snap) {
    splice.lat = snap.latlng.lat;
    splice.lng = snap.latlng.lng;
    STATE.cables.forEach(c => {
      if (c.sourceType === 'splice' && c.sourceId === splice.id) {
        c.path[0] = [splice.lat, splice.lng];
        if (c.layer) c.layer.setLatLngs(c.path);
      }
    });
  }
  saveLocal();
  renderAllSplices();
  renderPanel();
  toast(`🔌 ${splice.name} agora recebe o sinal do ${cable.name}`);
}

window.dropFiberToSplitter = function(ev, spliceId) {
   ev.preventDefault();
   const srcFiber = ev.dataTransfer.getData("srcFiber");
   if (srcFiber && !srcFiber.startsWith('S')) { // Cannot drop a splitter output into a splitter input
      const splice = STATE.splices.find(s => s.id === spliceId);
      if (splice && splice.splitter) {
         splice.splitter.inputFiber = parseInt(srcFiber);
         saveLocal();
         toast('🔌 Fibra conectada à entrada do Splitter!');
         // Re-cascateia as saídas do splitter
         window.updateSplitterInput(spliceId, parseInt(srcFiber));
      }
   }
}

window.removeSplitterInput = function(spliceId) {
   const splice = STATE.splices.find(s => s.id === spliceId);
   if (splice && splice.splitter) {
      splice.splitter.inputFiber = null;
      saveLocal();
      toast('🔌 Fibra removida do Splitter.');
      window.updateSplitterInput(spliceId, null);
   }
}

window.updateSplitterInput = function(spliceId, fiberIndex) {
  const splice = STATE.splices.find(s => s.id === spliceId);
  if (!splice || !splice.splitter) return;
  splice.splitter.inputFiber = fiberIndex ? parseInt(fiberIndex) : null;
  saveLocal();

  // As saídas do splitter herdam o novo ramal automaticamente (recomputeSignals no saveLocal)
  renderPanel();
}

window.setFusion = function(spliceId, destCableId, destFiber, srcFiber) {
   const splice = STATE.splices.find(s => s.id === spliceId);
   if (splice) {
      if (!splice.fusions) splice.fusions = {};
      if (!splice.fusions[destCableId]) splice.fusions[destCableId] = {};

      if (srcFiber) {
         splice.fusions[destCableId][destFiber] = isSplitterOutput(srcFiber) ? srcFiber : parseInt(srcFiber);
      } else {
         delete splice.fusions[destCableId][destFiber];
      }
      saveLocal(); // o cabo derivado herda o ramal da OLT pela fusão (recomputeSignals)
      toast('🔗 Matriz de fusão atualizada!');
      renderPanel();
   }
}


window.updateSpliceField = function(spliceId, field, value) {
  const splice = STATE.splices.find(s => s.id === spliceId);
  if (splice) {
    splice[field] = value;
    saveLocal();
    // Atualiza tooltip no mapa
    if (typeof renderAllSplices === 'function' && field === 'name') renderAllSplices();
    renderPanel();
  }
}

function renderCTOProps(cto, pop, pon, ramal) {
  // A informação da CTO é o sinal que chega pela fibra em que ela está presa
  const signal = getCtoSignal(cto);
  const info = getRamalInfo(signal.ramalId);
  const fiberObj = signal.fiber ? FIBER_COLORS[(signal.fiber - 1) % FIBER_COLORS.length] : null;
  const fiberStr = signal.cable && signal.fiber ? `${signal.cable.name} · ${fiberLabel(signal.fiber, signal.cable.fibers)}` : 'Não está presa em um cabo';

  let html = `
  <div class="panel-section">
    <div class="panel-section-title" style="display:flex; justify-content:space-between; align-items:center;">
      <span>📦 CTO (Caixa de Terminação)</span>
      <button onclick="highlightRamal('${pop.id}', '${ramal.id}')" title="Destacar Rota no Mapa" style="background:none; border:none; cursor:pointer; font-size:16px; color:var(--primary); transition:transform 0.2s;" onmouseover="this.style.transform='scale(1.2)'" onmouseout="this.style.transform='scale(1)'">🔍</button>
    </div>

    <div style="font-size:11px; color:var(--text2); margin-bottom:15px;">
      ${info
        ? `Hierarquia: <b>${info.pop.name}</b> ➡️ ${info.oltName} ➡️ PON ${info.ponLabel} ➡️ ${info.pon.rotaName} ➡️ ${info.ramal.name}`
        : `<span style="color:var(--red);">⚠️ Sem sinal: a fibra desta CTO não tem rota da OLT ou foi cortada numa CEO antes dela.</span>`}
    </div>

    <div class="fp-group" style="margin-bottom: 20px; background:var(--bg3); padding:10px; border-radius:6px;">
      <label class="fp-label">Fibra Física no Cabo</label>
      <div style="display:flex; align-items:center; gap:10px; margin-top:5px;">
          <div style="width:20px; height:20px; border-radius:50%; background:${fiberObj ? fiberObj.hex : '#475569'}; border:2px solid #fff; box-shadow:0 2px 4px rgba(0,0,0,0.3);"></div>
          <span style="font-size:14px; font-weight:bold; color:var(--text1)">${fiberStr}</span>
      </div>
    </div>

    ${cto.lat ? `<div id="gps-distance" style="font-size:12px; margin:-8px 0 14px; padding:8px 10px; background:var(--bg3); border-radius:6px; border:1px solid var(--border);"></div>` : ''}

    <div class="fp-group">
      <label class="fp-label">Nome da CTO</label>
      <input class="fp-input" value="${cto.name}"
        onchange="updateCTOField('${pop.id}', '${pon.index}', '${ramal.id}', '${cto.id}', 'name', this.value)">
    </div>

    <div class="fp-row">
      <div class="fp-group">
        <label class="fp-label">Splitter da CTO</label>
        <select class="fp-input${isTech() ? ' allow-locked' : ''}" onchange="${isTech() ? `techSetCtoSplitter('${cto.id}', 'ratio', this.value)` : `updateCTOSplitter('${pop.id}', '${pon.index}', '${ramal.id}', '${cto.id}', this.value)`}">
          ${ctoSplitterOptions(cto, ramal)}
        </select>
      </div>
      <div class="fp-group">
        <label class="fp-label">Atendimento</label>
        <select class="fp-input${isTech() ? ' allow-locked' : ''}" onchange="${isTech() ? `techSetCtoSplitter('${cto.id}', 'attSplitter', this.value)` : `updateCTOField('${pop.id}', '${pon.index}', '${ramal.id}', '${cto.id}', 'attSplitter', this.value)`}">
          ${Object.keys(SPLITTER_BAL).map(k => `<option value="${k}" ${(cto.attSplitter || ramal.attSplitter || '1:8') === k ? 'selected' : ''}>${k}</option>`).join('')}
        </select>
      </div>
    </div>

    <div class="fp-row">
      <div class="fp-group">
        <label class="fp-label">Sinal Estimado</label>
        ${(() => {
          const rx = typeof ramalCtoSignals === 'function' ? ramalCtoSignals(pop, pon, ramal)[(ramal.ctos || []).indexOf(cto)] : null;
          const txt = !info ? 'Sem sinal' : rx !== null && rx !== undefined ? rx.toFixed(2) + ' dBm' : 'N/A';
          return `<input class="fp-input" value="${txt}" readonly style="font-weight:700; color:${info ? signalColor(rx) : '#ef4444'}">`;
        })()}
      </div>
    </div>

    <div class="fp-group">
      <label class="fp-label">Observações</label>
      <textarea class="fp-input" style="height:60px; resize:vertical;"
        onchange="updateCTOField('${pop.id}', '${pon.index}', '${ramal.id}', '${cto.id}', 'obs', this.value)">${cto.obs || ''}</textarea>
    </div>

    ${typeof renderPhotoGallery === 'function' ? renderPhotoGallery(cto.id) : ''}
  </div>`;
  return html;
}

/** Opções do splitter de entrada da CTO: desbalanceados e balanceados */
function ctoSplitterOptions(cto, ramal) {
  const cur = cto.ratio || '';
  const opt = k => `<option value="${k}" ${cur === k ? 'selected' : ''}>${k}</option>`;
  const unbal = Object.keys(SPLITTER_UNBAL), bal = Object.keys(SPLITTER_BAL);
  const extra = cur && !unbal.includes(cur) && !bal.includes(cur) ? `<option value="${cur}" selected>${cur}</option>` : '';
  return `${extra}<optgroup label="Desbalanceado">${unbal.map(opt).join('')}</optgroup>
    <optgroup label="Balanceado">${bal.map(opt).join('')}</optgroup>`;
}

/** Escolha manual do splitter de uma CTO (o tipo acompanha o splitter escolhido) */
window.updateCTOSplitter = function(popId, ponIndex, ramalId, ctoId, value) {
  const pop = STATE.olts.find(o => o.id === popId);
  const pon = pop && pop.pons.find(p => p.index === parseInt(ponIndex));
  const ramal = pon && pon.ramais.find(r => r.id === ramalId);
  const cto = ramal && ramal.ctos.find(c => c.id === ctoId);
  if (!cto || !value) return;
  cto.ratio = value;
  cto.type = SPLITTER_UNBAL[value] ? 'desbalanceado' : 'balanceado';
  if (typeof clearFieldEdit === 'function') clearFieldEdit(cto.id);
  saveLocal();
  if (typeof renderAllCTOMarkers === 'function') renderAllCTOMarkers();
  renderPanel();
  toast(`🎛️ ${cto.name}: splitter ${value}`);
};

window.updateCTOField = function(popId, ponIndex, ramalId, ctoId, field, value) {
  const pop = STATE.olts.find(o => o.id === popId);
  if (!pop) return;
  const pon = pop.pons.find(p => p.index === parseInt(ponIndex));
  if (!pon) return;
  const ramal = pon.ramais.find(r => r.id === ramalId);
  if (!ramal) return;
  const cto = ramal.ctos.find(c => c.id === ctoId);
  if (cto) {
    cto[field] = value;
    if ((field === 'ratio' || field === 'attSplitter') && typeof clearFieldEdit === 'function') clearFieldEdit(cto.id);
    saveLocal();
    // Atualiza o nome/splitter mostrado em cima da CTO no mapa
    if (typeof renderAllCTOMarkers === 'function' && ['name', 'ratio', 'attSplitter'].includes(field)) renderAllCTOMarkers();
    renderPanel();
  }
}

window.toggleCableOltLink = function(cableId, oltId, isLinked) {
   const cable = STATE.cables.find(c => c.id === cableId);
   if (cable) {
       const ids = getCableOltIds(cable).filter(id => id !== oltId);
       if (isLinked) ids.push(oltId);
       cable.oltIds = ids;
       delete cable.oltId;
   }

   saveLocal();
   renderPanel();
};
