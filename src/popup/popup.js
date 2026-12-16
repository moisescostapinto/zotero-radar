const $ = (id) => document.getElementById(id);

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

function renderRec(r) {
  const authors = r.authors && r.authors.length
    ? esc(r.authors.join(', ')) + (r.moreAuthors ? ` et al. (+${r.moreAuthors})` : '')
    : '<em>autores não informados</em>';
  const li = document.createElement('li');
  li.innerHTML = `
    <div class="title-line">
      <a href="${esc(r.doi ? 'https://doi.org/' + r.doi : r.openalexId)}" target="_blank" rel="noopener">
        ${esc(r.title)}
      </a>
      ${r.openAccess ? '<span class="oa" title="Acesso aberto">OA</span>' : ''}
    </div>
    <div class="meta">${authors}</div>
    <div class="meta">
      ${r.venue ? esc(r.venue) + ' · ' : ''}${fmtDate(r.publicationDate)}
      · ⭐ ${r.score} · ${r.seedsLinked} vínculo(s) com sua biblioteca
      ${r.citedBy ? `· ${r.citedBy} citações` : ''}
    </div>`;
  return li;
}

function render(data) {
  const recs = data.recommendations || [];
  const unread = recs.filter((r) => !r.read);
  const top = unread.sort((a, b) => b.score - a.score).slice(0, 5);

  if (data.state && data.state.lastError) {
    $('error').textContent = data.state.lastError;
    $('error').hidden = false;
  } else {
    $('error').hidden = true;
  }

  if (unread.length === 0) {
    $('summary').textContent = data.configured
      ? 'Nenhum artigo novo por aqui. Use "Verificar agora" para buscar.'
      : 'Sem artigos ainda.';
  } else {
    const last = data.state && data.state.lastCheck ? fmtDate(data.state.lastCheck) : 'nunca';
    $('summary').textContent = `${unread.length} artigo(s) novo(s) · última verificação: ${last}`;
    const list = $('list');
    list.innerHTML = '';
    for (const r of top) list.appendChild(renderRec(r));
    if (unread.length > top.length) {
      const li = document.createElement('li');
      li.className = 'more';
      li.textContent = `… e mais ${unread.length - top.length}. Abra o painel completo.`;
      list.appendChild(li);
    }
  }
}

function openPanel() {
  api.tabs.create({ url: api.runtime.getURL('src/panel/panel.html') });
  window.close();
}

$('open-options').addEventListener('click', openPanel);
$('settings').addEventListener('click', openPanel);
$('open-panel').addEventListener('click', openPanel);

$('check-now').addEventListener('click', () => {
  $('summary').textContent = 'Verificando… isso pode levar um minuto.';
  api.runtime.sendMessage({ type: 'run-check' }, (res) => {
    api.runtime.sendMessage({ type: 'get-all' }, (data) => {
      render(data);
      if (res && !res.ok && data.state && !data.state.lastError) {
        $('error').textContent = res.error || 'Falha na verificação.';
        $('error').hidden = false;
      }
    });
  });
});

api.runtime.sendMessage({ type: 'get-all' }, (data) => {
  if (data && data.configured) {
    $('content').hidden = false;
    $('not-configured').hidden = true;
    render(data);
  } else {
    $('content').hidden = true;
    $('not-configured').hidden = false;
  }
});
