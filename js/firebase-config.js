/**
 * firebase-config.js — Inicialização do Firebase (Auth + Firestore)
 *
 * Estrutura no Firestore (cada usuário só acessa os próprios dados; técnicos
 * cadastrados em technicians/{uid} só leem os do dono e adicionam fotos):
 *   users/{uid}/projects/{projectId}     -> { name, updatedAt }        (lista do dashboard)
 *   users/{uid}/projectData/{projectId}  -> { json, updatedAt }        (conteúdo do projeto)
 *   users/{uid}/photos/{photoId}         -> { projectId, elementId, data, caption, date } (fotos)
 *
 * O conteúdo é salvo como string JSON porque o Firestore não aceita arrays
 * aninhados (ex.: path do cabo = [[lat, lng], ...]).
 */

const firebaseConfig = {
  apiKey: 'AIzaSyAgyqNi_Xp2wC9ggZbmXSjCJD5CozXKJTA',
  authDomain: 'megafttx.firebaseapp.com',
  projectId: 'megafttx',
  storageBucket: 'megafttx.firebasestorage.app',
  messagingSenderId: '71099904307',
  appId: '1:71099904307:web:ecad94260349a520318e46',
};

firebase.initializeApp(firebaseConfig);
const fbAuth = firebase.auth();
const fbDB = firebase.firestore();

// Cache offline: continua funcionando sem internet e sincroniza quando voltar
fbDB.enablePersistence({ synchronizeTabs: true }).catch(e => console.warn('Cache offline indisponível:', e.code));

/** Referências das coleções do usuário logado */
function userProjectsRef(uid) {
  return fbDB.collection('users').doc(uid).collection('projects');
}
function userProjectDataRef(uid) {
  return fbDB.collection('users').doc(uid).collection('projectData');
}

/**
 * Tipo de acesso da conta logada:
 *   dono    -> { role: 'owner', ownerUid: uid }
 *   técnico -> { role: 'tech', ownerUid: uid do dono, name }  (só vê e põe fotos)
 * O cadastro do técnico fica em technicians/{uid}, criado pelo dono.
 */
let ACCESS = null;

/**
 * Técnicos entram só com o NOME DE USUÁRIO (ex.: "joao"). O Firebase exige
 * e-mail, então por baixo a conta é "joao@tecnico.megafttx.app" (nunca aparece).
 */
const TECH_EMAIL_DOMAIN = 'tecnico.megafttx.app';

/** "João Silva" -> "joao.silva" */
function normalizeUsername(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .trim().replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').replace(/\.{2,}/g, '.').replace(/^\.|\.$/g, '');
}

/** O que foi digitado no login: e-mail normal, ou usuário de técnico */
function loginToEmail(s) {
  s = String(s || '').trim();
  return s.includes('@') ? s : normalizeUsername(s) + '@' + TECH_EMAIL_DOMAIN;
}

/** Para mostrar na tela: técnico aparece pelo usuário, sem o e-mail interno */
function displayUser(email) {
  email = String(email || '');
  const suf = '@' + TECH_EMAIL_DOMAIN;
  return email.toLowerCase().endsWith(suf) ? '👷 ' + email.slice(0, -suf.length) : email;
}
const ACCESS_CACHE_KEY = 'megafttx_access_';

async function resolveAccess(user) {
  let doc = null;
  try {
    doc = await fbDB.collection('technicians').doc(user.uid).get();
  } catch (e) {
    // Sem internet e sem cache: usa o que foi visto da última vez neste aparelho
    try { const c = JSON.parse(localStorage.getItem(ACCESS_CACHE_KEY + user.uid)); if (c) return c; } catch (e2) {}
    console.warn('Não foi possível verificar o tipo de acesso:', e);
  }
  let access = { role: 'owner', ownerUid: user.uid };
  if (doc && doc.exists) {
    const t = doc.data();
    access = t.active === true
      ? { role: 'tech', ownerUid: t.ownerUid, name: t.name || '' }
      : { role: 'disabled', ownerUid: t.ownerUid, name: t.name || '' };
  }
  try { localStorage.setItem(ACCESS_CACHE_KEY + user.uid, JSON.stringify(access)); } catch (e) {}
  return access;
}

/** Conta técnica (somente visualização + fotos) */
function isTech() {
  return !!ACCESS && ACCESS.role === 'tech';
}

/** Dono dos dados abertos (o próprio usuário, ou o dono para quem o técnico trabalha) */
function dataUid() {
  return ACCESS ? ACCESS.ownerUid : (fbAuth.currentUser && fbAuth.currentUser.uid);
}

/**
 * Garante que há um usuário logado. Se não houver, manda para o login.
 * Resolve com o usuário do Firebase (e preenche ACCESS).
 */
function requireAuth() {
  return new Promise(resolve => {
    const unsub = fbAuth.onAuthStateChanged(async user => {
      unsub();
      if (!user) {
        window.location.href = 'login.html';
        return;
      }
      ACCESS = await resolveAccess(user);
      if (ACCESS.role === 'disabled') {
        alert('Seu acesso de técnico foi desativado. Fale com o responsável pela rede.');
        await fbAuth.signOut();
        window.location.href = 'login.html';
        return;
      }
      resolve(user);
    });
  });
}

function logout() {
  fbAuth.signOut().then(() => { window.location.href = 'login.html'; });
}
