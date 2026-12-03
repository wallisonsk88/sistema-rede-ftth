/**
 * fieldedits.js — Troca de splitter feita pelo técnico em campo
 *
 * O login de técnico não grava o projeto. Quando ele troca o splitter de uma
 * CTO, a troca vai para users/{dono}/fieldEdits/{projectId}:
 *   { ctos: { [ctoId]: { ratio?, attSplitter?, at, by } } }
 * Ao abrir o projeto (dono ou técnico), essas trocas são aplicadas. Quando o
 * dono abre, elas passam para o projeto de vez e saem da lista.
 * Se o dono mudar o splitter da mesma CTO depois, vale a mudança do dono.
 */

function fieldEditsRef() {
  return fbDB.collection('users').doc(dataUid()).collection('fieldEdits').doc(currentProjectId);
}

function findCtoById(data, ctoId) {
  for (const pop of data.olts || []) for (const pon of pop.pons || []) for (const r of pon.ramais || []) {
    const c = (r.ctos || []).find(x => x.id === ctoId);
    if (c) return c;
  }
  return null;
}

/** Aplica no projeto (antes de desenhar) as trocas do técnico. Devolve os IDs aplicados. */
async function applyFieldEdits(data) {
  let doc;
  try { doc = await fieldEditsRef().get(); } catch (e) { console.warn('Trocas de campo não lidas:', e); return []; }
  const ctos = (doc.exists && doc.data().ctos) || {};
  const applied = [];
  Object.entries(ctos).forEach(([id, e]) => {
    const cto = findCtoById(data, id);
    if (!cto || !e) return;
    if (e.ratio && (SPLITTER_UNBAL[e.ratio] || SPLITTER_BAL[e.ratio])) {
      cto.ratio = e.ratio;
      cto.type = SPLITTER_UNBAL[e.ratio] ? 'desbalanceado' : 'balanceado';
    }
    if (e.attSplitter && SPLITTER_BAL[e.attSplitter]) cto.attSplitter = e.attSplitter;
    applied.push(id);
  });
  return applied;
}

/** Dono: grava no projeto as trocas aplicadas e limpa a lista */
async function commitFieldEdits(applied, json) {
  if (!applied.length || isTech()) return;
  try {
    const updatedAt = new Date().toISOString();
    const batch = fbDB.batch();
    batch.set(userProjectDataRef(currentUser.uid).doc(currentProjectId), { json, updatedAt });
    batch.set(userProjectsRef(currentUser.uid).doc(currentProjectId), { name: document.getElementById('projectName').value, updatedAt });
    const del = {};
    applied.forEach(id => { del[id] = firebase.firestore.FieldValue.delete(); });
    batch.set(fieldEditsRef(), { ctos: del }, { merge: true });
    await batch.commit();
    toast(`🎛️ ${applied.length} troca(s) de splitter feitas pelo técnico em campo foram aplicadas.`);
  } catch (e) {
    console.warn('Trocas de campo não gravadas no projeto:', e);
  }
}

/** Dono mudou o splitter da CTO: a troca antiga do técnico deixa de valer */
function clearFieldEdit(ctoId) {
  if (isTech() || !currentProjectId || !ctoId) return;
  fieldEditsRef().set({ ctos: { [ctoId]: firebase.firestore.FieldValue.delete() } }, { merge: true }).catch(() => {});
}

/** Técnico troca o splitter (ou o de atendimento) de uma CTO */
async function techSetCtoSplitter(ctoId, field, value) {
  if (!isTech()) return;
  const cto = findCtoById(STATE, ctoId);
  if (!cto || !value || !['ratio', 'attSplitter'].includes(field)) return;
  const old = cto[field];
  if (old === value) return;
  cto[field] = value;
  if (field === 'ratio') cto.type = SPLITTER_UNBAL[value] ? 'desbalanceado' : 'balanceado';
  // Aceita a mudança no modo visualização (sem desfazer) e sem gravar o projeto
  recomputeSignals();
  lockBaseJson = JSON.stringify(serializeState());
  if (typeof renderAllCTOMarkers === 'function') renderAllCTOMarkers();
  renderPanel();
  try {
    setSyncStatus('pending');
    await fieldEditsRef().set({ ctos: { [ctoId]: { [field]: value, at: new Date().toISOString(), by: currentUser.email || '' } } }, { merge: true });
    setSyncStatus('saved');
    const what = field === 'ratio' ? 'splitter' : 'splitter de atendimento';
    logChanges([{ t: `🎛️ CTO "${cto.name}": ${what} ${old || '-'} → ${value} (em campo)`, id: ctoId }]);
    toast(`🎛️ ${cto.name}: ${field === 'ratio' ? 'splitter' : 'atendimento'} ${value} salvo`);
  } catch (e) {
    setSyncStatus('error');
    toast('⚠️ Não foi possível salvar a troca: ' + e.message);
  }
}
