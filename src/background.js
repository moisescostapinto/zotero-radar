// Orquestra a verificação diária: Zotero -> OpenAlex -> recomendações.
const ALARM_NAME = 'zotero-radar-daily-check';
const TITLE_SEARCH_CAP = 15; // itens sem DOI resolvidos por título, por verificação

async function runCheck(trigger) {
  const settings = await Store.getSettings();
  if (!settings.apiKey || !settings.userId) {
    const msg = 'Configure sua chave de API e o ID de usuário do Zotero nas opções da extensão.';
    await Store.setMeta({ [Store.KEYS.lastError]: msg });
    return { ok: false, error: msg };
  }

  const stats = { trigger, seeds: 0, candidates: 0, added: 0, startedAt: new Date().toISOString() };
  try {
    // 1. Biblioteca Zotero
    const items = (await ZoteroAPI.fetchItems(settings)).map((it) => ZoteroAPI.extract(it));
    const libraryDois = [...new Set(items.map((it) => it.doi).filter(Boolean))];
    const libraryTerms = Scoring.buildLibraryTerms(items);

    // 2. Mapeia itens -> IDs OpenAlex (DOI primeiro; título como fallback limitado)
    const doiToId = await OpenAlex.resolveDois(libraryDois, settings);
    const itemsWithDoi = items.filter((it) => it.doi && doiToId.has(it.doi));
    let seeds = [...new Set(itemsWithDoi.map((it) => doiToId.get(it.doi)))];

    const withoutDoi = items.filter((it) => !it.doi && it.title);
    let titleLookups = 0;
    for (const it of withoutDoi) {
      if (seeds.length >= settings.maxSeeds || titleLookups >= TITLE_SEARCH_CAP) break;
      titleLookups += 1;
      const id = await OpenAlex.resolveTitle(it.title, settings);
      if (id) seeds.push(id);
    }
    seeds = [...new Set(seeds)];
    // Prioriza seeds mais recentes da biblioteca quando houver excesso.
    if (seeds.length > settings.maxSeeds) {
      seeds = seeds
        .sort(() => Math.random() - 0.5)
        .slice(0, settings.maxSeeds);
    }
    stats.seeds = seeds.length;
    if (seeds.length === 0) {
      throw new Error('Não foi possível relacionar nenhum item da biblioteca com a OpenAlex (verifique DOIs e títulos).');
    }

    // 3. related_works de cada seed (1 requisição por seed)
    const seedWorks = await OpenAlex.getWorksByIds(seeds, settings);
    const overlap = new Map(); // candidateId -> nº de seeds que o apontam
    const seedIds = new Set(seeds);
    for (const w of seedWorks) {
      for (const rel of w.related_works || []) {
        if (seedIds.has(rel)) continue;
        overlap.set(rel, (overlap.get(rel) || 0) + 1);
      }
    }

    // 4. Janela temporal
    const state = await Store.getState();
    const firstCheck = !state.lastCheck;
    const fromDate = new Date(
      state.lastCheck ? Date.parse(state.lastCheck) : Date.now() - settings.daysWindow * 86400000
    );
    fromDate.setDate(fromDate.getDate() - settings.daysWindow); // tolerância dupla para não perder nada
    const fromIso = fromDate.toISOString().slice(0, 10);

    // 5. Candidatos: mais sobrepostos primeiro
    const candidates = [...overlap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 300)
      .map(([id]) => id);

    const existing = await Store.getRecommendations();
    const knownIds = new Set(existing.map((r) => r.openalexId));
    const toFetch = candidates.filter((id) => !knownIds.has(id));
    stats.candidates = toFetch.length;

    // 6. Detalhes dos candidatos e filtragem/pontuação
    const works = await OpenAlex.getWorksByIds(toFetch.slice(0, 200), settings);
    const libraryIdSet = new Set(seeds);
    const libraryDoiSet = new Set(libraryDois);
    const newOnes = [];

    for (const w of works) {
      const article = OpenAlex.toArticle(w);
      if (libraryIdSet.has(article.openalexId)) continue;
      if (article.doi && libraryDoiSet.has(article.doi)) continue;
      if (!article.title) continue;
      if (article.publicationDate && article.publicationDate < fromIso) continue;
      if (existing.some((r) => article.doi && r.doi === article.doi)) continue;

      const score = Scoring.score(article, overlap.get(article.openalexId) || 0, libraryTerms, firstCheck);
      if (score < settings.minScore) continue;
      newOnes.push({
        ...article,
        seedsLinked: overlap.get(article.openalexId) || 0,
        score,
        addedAt: new Date().toISOString(),
        read: false
      });
    }
    stats.added = newOnes.length;

    if (newOnes.length > 0) {
      await Store.setRecommendations([...existing, ...newOnes]);
    }

    await Store.setMeta({
      [Store.KEYS.lastCheck]: new Date().toISOString(),
      [Store.KEYS.libraryDois]: libraryDois,
      [Store.KEYS.lastError]: null,
      [Store.KEYS.lastRunStats]: { ...stats, finishedAt: new Date().toISOString() }
    });
    await updateBadge();
    return { ok: true, ...stats };
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    await Store.setMeta({
      [Store.KEYS.lastError]: msg,
      [Store.KEYS.lastRunStats]: { ...stats, error: msg, finishedAt: new Date().toISOString() }
    });
    return { ok: false, error: msg };
  }
}

async function updateBadge() {
  const recs = await Store.getRecommendations();
  const unread = recs.filter((r) => !r.read).length;
  try {
    if (unread > 0) {
      api.browserAction.setBadgeText({ text: String(Math.min(unread, 99)) });
      api.browserAction.setBadgeBackgroundColor({ color: '#e2574c' });
    } else {
      api.browserAction.setBadgeText({ text: '' });
    }
  } catch (e) {
    // Badge é cosmético; ignora falhas.
  }
}

// ---- ciclo de vida ----

api.runtime.onInstalled.addListener(async (details) => {
  const settings = await Store.getSettings();
  api.alarms.create(ALARM_NAME, { periodInMinutes: 24 * 60, delayInMinutes: 1 });
  if (details.reason === 'install') {
    api.runtime.openOptionsPage();
  }
});

api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) runCheck('agendada');
});

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg && msg.type) {
      case 'run-check': {
        const result = await runCheck('manual');
        sendResponse(result);
        break;
      }
      case 'test-connection': {
        try {
          const items = await ZoteroAPI.fetchItems(msg.settings);
          sendResponse({ ok: true, itemCount: items.length });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
        break;
      }
      case 'get-all': {
        const [recs, state, settings] = await Promise.all([
          Store.getRecommendations(),
          Store.getState(),
          Store.getSettings()
        ]);
        sendResponse({
          recommendations: recs,
          state,
          configured: !!(settings.apiKey && settings.userId)
        });
        break;
      }
      case 'patch-rec': {
        await Store.patchRecommendation(msg.openalexId, msg.patch);
        await updateBadge();
        sendResponse({ ok: true });
        break;
      }
      case 'mark-all-read': {
        const recs = await Store.getRecommendations();
        for (const r of recs) if (!r.read) r.read = true;
        await Store.setRecommendations(recs);
        await updateBadge();
        sendResponse({ ok: true });
        break;
      }
      case 'delete-rec': {
        const recs = await Store.getRecommendations();
        await Store.setRecommendations(recs.filter((r) => r.openalexId !== msg.openalexId));
        await updateBadge();
        sendResponse({ ok: true });
        break;
      }
      case 'clear-all': {
        await Store.setRecommendations([]);
        await updateBadge();
        sendResponse({ ok: true });
        break;
      }
      default:
        sendResponse({ ok: false, error: 'Mensagem desconhecida' });
    }
  })();
  return true; // resposta assíncrona
});
