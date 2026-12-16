// Cliente da API Web do Zotero (v3). Somente leitura.
const ZoteroAPI = {
  MAX_ITEMS: 500,

  normalizeDoi(doi) {
    if (!doi || typeof doi !== 'string') return null;
    let d = doi.trim().toLowerCase();
    d = d.replace(/^https?:\/\/(dx\.)?doi\.org\//, '');
    d = d.replace(/^doi:\s*/, '');
    return d.startsWith('10.') ? d : null;
  },

  headers(apiKey) {
    const h = { 'Zotero-API-Version': '3' };
    if (apiKey) h['Authorization'] = `Bearer ${apiKey}`;
    return h;
  },

  base(settings) {
    const { userId, collectionId } = settings;
    if (collectionId) {
      return `https://api.zotero.org/users/${userId}/collections/${collectionId}/items`;
    }
    return `https://api.zotero.org/users/${userId}/items`;
  },

  // Retorna itens de topo (exclui anexos, notas e itens pais de anexos).
  async fetchItems(settings) {
    const limit = 100;
    let start = 0;
    const items = [];
    while (start < this.MAX_ITEMS) {
      const url =
        `${this.base(settings)}?format=json&limit=${limit}&start=${start}` +
        `&sort=dateModified&direction=desc`;
      const res = await fetch(url, { headers: this.headers(settings.apiKey) });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        if (res.status === 403 || res.status === 401) {
          throw new Error('Zotero: chave de API inválida ou sem permissão (HTTP ' + res.status + ').');
        }
        if (res.status === 404) {
          throw new Error('Zotero: usuário ou coleção não encontrados (HTTP 404).');
        }
        throw new Error(`Zotero: erro HTTP ${res.status}. ${body.slice(0, 200)}`);
      }
      const batch = await res.json();
      if (!Array.isArray(batch) || batch.length === 0) break;
      items.push(...batch);
      const total = parseInt(res.headers.get('Total-Results') || '0', 10);
      start += limit;
      if (items.length >= total) break;
    }
    return items.filter(
      (it) => it && it.data && !it.data.parentItem && it.data.itemType !== 'attachment' && it.data.itemType !== 'note'
    );
  },

  // Extrai os campos úteis de um item do Zotero.
  extract(item) {
    const d = item.data || {};
    const creators = Array.isArray(d.creators)
      ? d.creators.map((c) => [c.firstName, c.lastName].filter(Boolean).join(' ')).filter(Boolean)
      : [];
    const tags = Array.isArray(d.tags) ? d.tags.map((t) => t.tag).filter(Boolean) : [];
    return {
      key: d.key || null,
      doi: this.normalizeDoi(d.DOI),
      title: (d.title || '').trim(),
      abstract: (d.abstractNote || '').trim(),
      date: d.date || '',
      venue: d.publicationTitle || d.proceedingsTitle || d.bookTitle || '',
      creators,
      tags,
      itemType: d.itemType || ''
    };
  }
};
