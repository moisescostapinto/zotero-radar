const $ = (id) => document.getElementById(id);

let ALL = [];
let STATE = null;

function esc(s) {
  const d = document.createElement('div');
  d.textContent = s == null ? '' : String(s);
  return d.innerHTML;
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? iso : d.toLocaleDateString('pt-BR');
}

function filtered() {
  const term = $('search').value.trim().toLowerCase();
  const onlyUnread = $('only-unread').checked;
  const sort = $('sort').value;
  let list = ALL.filter((r) => (onlyUnread ? !r.read : true));
  if (term) {
    list = list.filter((r) =>
      [r.title, (r.authors || []).join(' '), r.venue, r.doi].join(' ').toLowerCase().includes(term)
    );
  }
  list.sort((a, b) => {
    if (sort === 'date') return (b.publicationDate || '').localeCompare(a.publicationDate || '');
    if (sort === 'added') return (b.addedAt || '').localeCompare(a.addedAt || '');
    return b.score - a.score;
  });
  return list;
}

function render() {
  const list = filtered();
  const unread = ALL.filter((r) => !r.read).length;
  $('count').textContent = `${list.length} artigo(s) · ${unread} não lido(s)`;
  $('subtitle').textContent = STATE && STATE.lastCheck
    ? `Última verificação: ${fmtDate(STATE.lastCheck)} · ${STATE.librarySize || 0} DOI(s) na sua biblioteca`
    : 'Ainda não verificado — clique em "Verificar agora".';
  if (STATE && STATE.lastError) {
    $('error').textContent = STATE.lastError;
    $('error').hidden = false;
  } else {
    $('error').hidden = true;
  }

  const ul = $('list');
  ul.innerHTML = '';
  if (list.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = ALL.length === 0
      ? 'Nenhum artigo detectado ainda. Configure o Zotero (⚙) e clique em "Verificar agora".'
      : 'Nada corresponde aos filtros atuais.';
    ul.appendChild(empty);
    return;
  }

  for (const r of list) {
    const li = document.createElement('li');
    li.className = r.read ? 'rec read' : 'rec';
    const authors = r.authors && r.authors.length
      ? esc(r.authors.join(', ')) + (r.moreAuthors ? ` et al. (+${r.moreAuthors})` : '')
      : '<em>autores não informados</em>';
    const links = [];
    if (r.doi) links.push(`<a href="https://doi.org/${esc(r.doi)}" target="_blank" rel="noopener">DOI</a>`);
    if (r.oaUrl) links.push(`<a href="${esc(r.oaUrl)}" target="_blank" rel="noopener">PDF (OA)</a>`);
    links.push(`<a href="${esc(r.openalexId)}" target="_blank" rel="noopener">OpenAlex</a>`);
    li.innerHTML = `
      <div class="rec-top">
        <a class="rec-title" href="${esc(r.doi ? 'https://doi.org/' + r.doi : r.openalexId)}" target="_blank" rel="noopener">
          ${esc(r.title)}
        </a>
        ${r.openAccess ? '<span class="oa" title="Acesso aberto">OA</span>' : ''}
        <span class="score" title="Pontuação de similaridade">⭐ ${r.score}</span>
      </div>
      <div class="rec-meta">${authors}</div>
      <div class="rec-meta">
        ${r.venue ? esc(r.venue) + ' · ' : ''}${fmtDate(r.publicationDate)}
        · ${r.citedBy || 0} citações
        · ${r.seedsLinked} vínculo(s) com sua biblioteca
        · detectado em ${fmtDate(r.addedAt)}
      </div>
      ${r.abstract ? `<details><summary>Resumo</summary><p>${esc(r.abstract)}</p></details>` : ''}
      <div class="rec-actions">
        <button class="mini toggle-read" data-id="${esc(r.openalexId)}">${r.read ? 'Marcar como não lido' : 'Marcar como lido'}</button>
        <button class="mini danger del" data-id="${esc(r.openalexId)}">Remover</button>
        <span class="links">${links.join(' · ')}</span>
      </div>`;
    ul.appendChild(li);
  }
}

function patch(openalexId, patchObj) {
  api.runtime.sendMessage({ type: 'patch-rec', openalexId, patch: patchObj }, () => {
    const r = ALL.find((x) => x.openalexId === openalexId);
    if (r) Object.assign(r, patchObj);
    render();
  });
}

$('list').addEventListener('click', (ev) => {
  const btn = ev.target.closest('button');
  if (!btn) return;
  const id = btn.dataset.id;
  if (btn.classList.contains('toggle-read')) {
    const r = ALL.find((x) => x.openalexId === id);
    if (r) patch(id, { read: !r.read });
  } else if (btn.classList.contains('del')) {
    api.runtime.sendMessage({ type: 'delete-rec', openalexId: id }, () => {
      ALL = ALL.filter((x) => x.openalexId !== id);
      render();
    });
  }
});

$('search').addEventListener('input', render);
$('only-unread').addEventListener('change', render);
$('sort').addEventListener('change', render);

$('mark-all').addEventListener('click', () => {
  api.runtime.sendMessage({ type: 'mark-all-read' }, () => {
    for (const r of ALL) r.read = true;
    render();
  });
});

$('check-now').addEventListener('click', () => {
  $('subtitle').textContent = 'Verificando… isso pode levar um minuto.';
  api.runtime.sendMessage({ type: 'run-check' }, () => refresh());
});

$('open-settings').addEventListener('click', () => api.runtime.openOptionsPage());

function refresh() {
  api.runtime.sendMessage({ type: 'get-all' }, (data) => {
    ALL = (data && data.recommendations) || [];
    STATE = (data && data.state) || null;
    render();
  });
}

refresh();
