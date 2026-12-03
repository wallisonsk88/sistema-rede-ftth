/**
 * dashboard.js — Gerenciamento de Projetos via Firebase (Firestore)
 */

// Chaves do modo local antigo (usadas só para migrar projetos para a nuvem)
const LEGACY_PROJECTS_KEY = 'meganet_projects_list';
const LEGACY_PROJECT_PREFIX = 'meganet_ftth_project_';

let currentUser = null;

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = await requireAuth();
  document.getElementById('user-email').innerText = currentUser.email;
  if (isTech()) {
    // Técnico: só abre os projetos do responsável (sem criar, excluir ou cadastrar técnicos)
    document.body.classList.add('tech-mode');
    document.getElementById('page-title').innerText = 'Projetos da rede';
    document.getElementById('user-email').innerText = '👷 ' + (ACCESS.name || displayUser(currentUser.email)) + ' · técnico';
  } else {
    await migrateLocalProjects();
  }
  loadProjects();
});

function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

/**
 * Envia para a conta do usuário os projetos que estavam salvos só no navegador
 * (versão antiga em localStorage). Roda uma única vez neste navegador, para a
 * primeira conta que entrar, para não copiar os projetos para outras contas.
 */
async function migrateLocalProjects() {
  const flagKey = 'meganet_legacy_migrated';
  if (localStorage.getItem(flagKey)) return;

  let localProjects = [];
  try { localProjects = JSON.parse(localStorage.getItem(LEGACY_PROJECTS_KEY)) || []; } catch (e) {}

  try {
    for (const p of localProjects) {
      const json = localStorage.getItem(LEGACY_PROJECT_PREFIX + p.id);
      if (!json) continue;
      const updatedAt = p.updatedAt || new Date().toISOString();
      const batch = fbDB.batch();
      batch.set(userProjectsRef(currentUser.uid).doc(p.id), { name: p.name, updatedAt });
      batch.set(userProjectDataRef(currentUser.uid).doc(p.id), { json, updatedAt });
      await batch.commit();
    }
    localStorage.setItem(flagKey, '1');
  } catch (e) {
    console.error('Erro ao migrar projetos locais:', e);
  }
}

async function loadProjects() {
  const container = document.getElementById('projects-container');

  let projects = [];
  try {
    const snap = await userProjectsRef(dataUid()).orderBy('updatedAt', 'desc').get();
    projects = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) {
    console.error(e);
    container.innerHTML = `<div class="empty-state"><h3>Erro ao carregar projetos</h3><p style="color:var(--text2);">${escapeHTML(e.message)}</p></div>`;
    return;
  }

  if (projects.length === 0 && isTech()) {
    container.innerHTML = `<div class="empty-state"><h3>Nenhum projeto ainda</h3><p style="color:var(--text2);">Quando o responsável criar projetos, eles aparecem aqui.</p></div>`;
    return;
  }
  if (projects.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Nenhum projeto encontrado</h3>
        <p style="color:var(--text2); margin-bottom:15px;">Crie seu primeiro projeto para começar a desenhar sua rede.</p>
        <button class="btn-primary" style="margin: 0 auto;" onclick="createNewProject()">Criar Projeto</button>
      </div>
    `;
    return;
  }

  container.innerHTML = '';
  projects.forEach(p => {
    const date = new Date(p.updatedAt).toLocaleString('pt-BR');
    const card = document.createElement('div');
    card.className = 'project-card';
    card.onclick = () => window.location.href = `index.html?id=${p.id}`;
    card.innerHTML = `
      ${isTech() ? '' : `<button class="btn-delete" onclick="deleteProject(event, '${p.id}')" title="Excluir projeto">🗑️</button>`}
      <div class="project-title">${escapeHTML(p.name)}</div>
      <div class="project-date">Atualizado em: ${date}</div>
    `;
    container.appendChild(card);
  });
}

async function createNewProject() {
  const name = prompt("Qual o nome do novo projeto?");
  if (!name || name.trim() === '') return;

  const newId = crypto.randomUUID();
  const updatedAt = new Date().toISOString();
  const initialData = {
    projectName: name,
    nextOLTNum: 1,
    olts: [],
    cables: [],
    splices: []
  };

  try {
    const batch = fbDB.batch();
    batch.set(userProjectsRef(currentUser.uid).doc(newId), { name, updatedAt });
    batch.set(userProjectDataRef(currentUser.uid).doc(newId), { json: JSON.stringify(initialData), updatedAt });
    await batch.commit();
    window.location.href = `index.html?id=${newId}`;
  } catch (e) {
    console.error(e);
    alert('Erro ao criar projeto: ' + e.message);
  }
}

async function deleteProject(event, id) {
  event.stopPropagation();
  if (!confirm("Tem certeza que deseja excluir permanentemente este projeto?")) return;

  try {
    const batch = fbDB.batch();
    batch.delete(userProjectsRef(currentUser.uid).doc(id));
    batch.delete(userProjectDataRef(currentUser.uid).doc(id));
    await batch.commit();
    // Fotos do projeto (POP, CEO, CTO, rompimentos) também saem da nuvem
    const photos = await fbDB.collection('users').doc(currentUser.uid).collection('photos').where('projectId', '==', id).get();
    await Promise.all(photos.docs.map(d => d.ref.delete()));
    // Histórico de alterações do projeto
    const logs = await fbDB.collection('users').doc(currentUser.uid).collection('projectLogs').doc(id).collection('entries').get();
    await Promise.all(logs.docs.map(d => d.ref.delete()));
    // Trocas de splitter feitas em campo pelo técnico
    await fbDB.collection('users').doc(currentUser.uid).collection('fieldEdits').doc(id).delete();
    localStorage.removeItem(LEGACY_PROJECT_PREFIX + id);
  } catch (e) {
    console.error(e);
    alert('Erro ao excluir projeto: ' + e.message);
  }

  loadProjects();
}


// ================================================================
//  LOGINS DE TÉCNICO (só visualização + fotos em CTO, CEO, emenda e reserva)
// ================================================================

function techniciansRef() {
  return fbDB.collection('technicians');
}

function openTechModal() {
  document.getElementById('tech-modal').style.display = 'flex';
  document.getElementById('tech-error').style.display = 'none';
  loadTechnicians();
}

function closeTechModal() {
  document.getElementById('tech-modal').style.display = 'none';
}

async function loadTechnicians() {
  const list = document.getElementById('tech-list');
  list.innerHTML = '<div style="color:var(--text2); font-size:13px;">Carregando...</div>';
  try {
    const snap = await techniciansRef().where('ownerUid', '==', currentUser.uid).get();
    const techs = snap.docs.map(d => ({ uid: d.id, ...d.data() })).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    if (!techs.length) {
      list.innerHTML = '<div style="color:var(--text2); font-size:13px;">Nenhum técnico cadastrado.</div>';
      return;
    }
    list.innerHTML = techs.map(t => `
      <div class="tech-row${t.active ? '' : ' off'}">
        <div style="flex:1; min-width:0;">
          <div style="font-weight:600;">${escapeHTML(t.name || 'Técnico')} ${t.active ? '<span class="tech-tag on">ativo</span>' : '<span class="tech-tag">desativado</span>'}</div>
          <div style="font-size:12px; color:var(--text2); overflow:hidden; text-overflow:ellipsis;">usuário: <b style="color:var(--text1);">${escapeHTML(t.username || displayUser(t.email).replace('👷 ', ''))}</b></div>
        </div>
        <button class="btn-logout" onclick="setTechnicianActive('${t.uid}', ${!t.active})">${t.active ? '⛔ Desativar' : '✅ Reativar'}</button>
      </div>`).join('');
  } catch (e) {
    console.error(e);
    list.innerHTML = `<div style="color:var(--danger); font-size:13px;">Erro ao carregar: ${escapeHTML(e.message)}</div>`;
  }
}

/**
 * Cria a conta do técnico numa segunda instância do Firebase, para o dono
 * continuar logado, e registra em technicians/{uid} quem é o responsável.
 */
async function createTechnician(event) {
  event.preventDefault();
  const name = document.getElementById('tech-name').value.trim();
  const username = normalizeUsername(document.getElementById('tech-user').value || name);
  const email = username + '@' + TECH_EMAIL_DOMAIN;
  const password = document.getElementById('tech-password').value;
  const err = document.getElementById('tech-error');
  const btn = document.getElementById('tech-create-btn');
  err.style.display = 'none';
  if (username.length < 3) {
    err.innerText = 'O usuário precisa ter pelo menos 3 letras ou números.';
    err.style.display = 'block';
    return;
  }
  btn.disabled = true;
  btn.innerText = 'Criando...';
  try {
    const app = firebase.apps.find(a => a.name === 'tecnico') || firebase.initializeApp(firebaseConfig, 'tecnico');
    const auth = app.auth();
    await auth.setPersistence(firebase.auth.Auth.Persistence.NONE);
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    await techniciansRef().doc(cred.user.uid).set({
      ownerUid: currentUser.uid,
      ownerEmail: currentUser.email || '',
      name, username, email,
      active: true,
      createdAt: new Date().toISOString(),
    });
    await auth.signOut();
    document.getElementById('tech-form').reset();
    alert(`✅ Login criado!\n\nTécnico: ${name}\nUsuário: ${username}\nSenha: a que você digitou\n\nNa tela de login ele digita só o usuário "${username}" e a senha. Ele entra pelo mesmo site/app e só consegue ver os projetos e adicionar fotos em CTO, CEO, emenda e reserva técnica.`);
    loadTechnicians();
  } catch (e) {
    console.error(e);
    err.innerText = e.code === 'auth/email-already-in-use'
      ? `O usuário "${username}" já existe. Escolha outro (ex.: ${username}2 ou ${username}.silva). Se for um técnico que você desativou, use "Reativar" na lista abaixo.`
      : (typeof authErrorMessage === 'function' ? authErrorMessage(e) : e.message);
    err.style.display = 'block';
  } finally {
    btn.disabled = false;
    btn.innerText = '+ Criar login';
  }
}

async function setTechnicianActive(uid, active) {
  if (!active && !confirm('Desativar este técnico? Ele não vai mais conseguir entrar no sistema.')) return;
  try {
    await techniciansRef().doc(uid).update({ active, ownerUid: currentUser.uid, changedAt: new Date().toISOString() });
    loadTechnicians();
  } catch (e) {
    alert('Erro: ' + e.message);
  }
}

/** Sugere o usuário a partir do nome, até o dono mexer no campo */
function suggestTechUsername() {
  const u = document.getElementById('tech-user');
  if (u.dataset.touched) return;
  u.value = normalizeUsername(document.getElementById('tech-name').value);
}
