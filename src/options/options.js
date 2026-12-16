const $ = (id) => document.getElementById(id);

function setStatus(text, isError) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('error', !!isError);
  el.classList.toggle('ok', !isError && text !== '');
}

async function loadSettings() {
  const obj = await api.storage.local.get('settings');
  const s = Object.assign(
    { apiKey: '', userId: '', collectionId: '', email: '', maxSeeds: 30, daysWindow: 30, minScore: 8 },
    obj.settings || {}
  );
  $('userId').value = s.userId;
  $('apiKey').value = s.apiKey;
  $('collectionId').value = s.collectionId;
  $('email').value = s.email;
  $('maxSeeds').value = s.maxSeeds;
  $('daysWindow').value = s.daysWindow;
  $('minScore').value = s.minScore;
}

async function collectSettings() {
  const clamp = (v, lo, hi, dflt) => {
    const n = parseInt(v, 10);
    if (Number.isNaN(n)) return dflt;
    return Math.min(hi, Math.max(lo, n));
  };
  return {
    userId: $('userId').value.trim().replace(/\D/g, ''),
    apiKey: $('apiKey').value.trim(),
    collectionId: $('collectionId').value.trim().replace(/\D/g, ''),
    email: $('email').value.trim(),
    maxSeeds: clamp($('maxSeeds').value, 10, 50, 30),
    daysWindow: clamp($('daysWindow').value, 7, 60, 30),
    minScore: clamp($('minScore').value, 0, 50, 8)
  };
}

$('save').addEventListener('click', async () => {
  const settings = await collectSettings();
  if (!settings.userId || !settings.apiKey) {
    setStatus('Informe o ID de usuário e a chave de API do Zotero.', true);
    return;
  }
  await api.storage.local.set({ settings });
  setStatus('Configurações salvas.', false);
});

$('test').addEventListener('click', async () => {
  setStatus('Testando conexão…', false);
  const settings = await collectSettings();
  if (!settings.userId || !settings.apiKey) {
    setStatus('Informe o ID de usuário e a chave de API antes de testar.', true);
    return;
  }
  api.runtime.sendMessage({ type: 'test-connection', settings }, (res) => {
    if (res && res.ok) {
      setStatus(`Conexão OK — ${res.itemCount} itens encontrados na biblioteca.`, false);
    } else {
      setStatus(`Falhou: ${(res && res.error) || 'erro desconhecido'}`, true);
    }
  });
});

$('check-now').addEventListener('click', async () => {
  setStatus('Verificando… isso pode levar um minuto.', false);
  api.runtime.sendMessage({ type: 'run-check' }, (res) => {
    if (res && res.ok) {
      setStatus(`Concluído: ${res.seeds} seeds, ${res.added} artigos novos.`, false);
    } else {
      setStatus(`Falhou: ${(res && res.error) || 'erro desconhecido'}`, true);
    }
  });
});

loadSettings();
