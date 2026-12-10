/**
 * menu.js — Barra lateral organizada por categorias (Edição, Mapa, Projeto)
 *
 * Cada categoria abre um menu ao lado (no celular, acima da barra de baixo).
 * Escolher um item fecha o menu. A categoria fica destacada quando uma
 * ferramenta dela está ligada (ex.: cabo, régua, GPS).
 */
const flyMenus = {};
document.querySelectorAll('.fly-menu').forEach(m => {
  flyMenus[m.dataset.cat] = m;
  document.body.appendChild(m); // fora da barra, para ficar por cima do mapa
});

function closeMenuCats() {
  Object.values(flyMenus).forEach(m => m.classList.remove('open'));
  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('open'));
}

function toggleMenuCat(cat, btn) {
  const menu = flyMenus[cat];
  const wasOpen = menu.classList.contains('open');
  closeMenuCats();
  if (wasOpen) return;
  menu.classList.add('open');
  btn.classList.add('open');
  const r = btn.getBoundingClientRect();
  const mobile = window.innerWidth <= 768;
  if (mobile) {
    menu.style.top = 'auto';
    menu.style.bottom = (window.innerHeight - r.top + 6) + 'px';
    menu.style.left = Math.max(6, Math.min(r.left, window.innerWidth - menu.offsetWidth - 6)) + 'px';
  } else {
    menu.style.bottom = 'auto';
    menu.style.left = (r.right + 8) + 'px';
    menu.style.top = Math.max(6, Math.min(r.top, window.innerHeight - menu.offsetHeight - 6)) + 'px';
  }
}

document.addEventListener('click', e => {
  if (e.target.closest('.cat-btn')) return;
  if (e.target.closest('.fly-item, #editModeBtn') || !e.target.closest('.fly-menu')) closeMenuCats();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenuCats(); });

/** Destaca a categoria que tem ferramenta ligada e mostra o cadeado na Edição */
function updateMenuCats() {
  document.querySelectorAll('.cat-btn').forEach(b => {
    const on = !!flyMenus[b.dataset.cat]?.querySelector('.fly-item.active');
    if (b.classList.contains('has-active') !== on) b.classList.toggle('has-active', on);
  });
  const icon = document.getElementById('cat-edit-icon');
  const want = STATE.locked ? '🔒' : '✏️';
  if (icon && icon.textContent !== want) icon.textContent = want;
}
const menuObserver = new MutationObserver(updateMenuCats);
Object.values(flyMenus).forEach(m => menuObserver.observe(m, { subtree: true, attributes: true, attributeFilter: ['class'] }));
updateMenuCats();
