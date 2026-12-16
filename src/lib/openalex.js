// Cliente da OpenAlex. Sem autenticação; se o usuário informar um e-mail
// nas opções, entramos no "polite pool" (cota melhor).
const OpenAlex = {
  BASE: 'https://api.openalex.org',

  SELECT: [
    'id',
    'doi',
    'title',
    'display_name',
    'publication_date',
    'publication_year',
    'cited_by_count',
    'primary_location',
    'authorships',
    'abstract_inverted_index',
    'open_access',
    'type',
    'related_works'
  ].join(','),

  url(path, params, settings) {
    const qs = new URLSearchParams(params || {});
    const email = settings && settings.email;
    if (email) qs.set('mailto', email);
    return `${this.BASE}${path}?${qs.toString()}`;
  },

  async get(path, params, settings) {
    const res = await fetch(this.url(path, params, settings), {
      headers: { Accept: 'application/json' }
    });
    if (res.status === 429) {
      throw new Error('OpenAlex: limite de requisições atingido (HTTP 429). Tente de novo mais tarde.');
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`OpenAlex: erro HTTP ${res.status}. ${body.slice(0, 200)}`);
    }
    return res.json();
  },

  // Converte DOI em ID da OpenAlex (em lote via filtro OR).
  async resolveDois(dois, settings) {
    const map = new Map(); // doi -> openalexId
    const list = dois.filter(Boolean);
    for (let i = 0; i < list.length; i += 50) {
      const batch = list.slice(i, i + 50);
      try {
        const data = await this.get(
          '/works',
          {
            filter: `doi:${batch.join('|')}`,
            select: 'id,doi',
            'per-page': 50
          },
          settings
        );
        for (const w of data.results || []) {
          const doi = this.doiFromWork(w);
          if (doi && w.id) map.set(doi, w.id);
        }
      } catch (e) {
        // Falha em um lote não deve abortar a verificação inteira.
        console.warn('OpenAlex resolveDois: lote falhou', e);
      }
    }
    return map;
  },

  // Resolve um título para o ID da OpenAlex mais provável (usado quando o item não tem DOI).
  async resolveTitle(title, settings) {
    if (!title || title.length < 15) return null;
    try {
      const data = await this.get('/works', { search: title, 'per-page': 1, select: 'id,display_name' }, settings);
      const first = (data.results || [])[0];
      if (first && first.id) return first.id;
    } catch (e) {
      console.warn('OpenAlex resolveTitle falhou', e);
    }
    return null;
  },

  // Busca os detalhes de até N IDs em lotes de 50.
  async getWorksByIds(ids, settings) {
    const out = [];
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      try {
        const data = await this.get(
          '/works',
          {
            filter: `openalex_id:${batch.join('|')}`,
            select: this.SELECT,
            'per-page': 50
          },
          settings
        );
        out.push(...(data.results || []));
      } catch (e) {
        console.warn('OpenAlex getWorksByIds: lote falhou', e);
      }
    }
    return out;
  },

  doiFromWork(w) {
    if (!w) return null;
    let doi = w.doi || '';
    doi = String(doi).replace(/^https?:\/\/doi\.org\//, '').toLowerCase();
    return doi.startsWith('10.') ? doi : null;
  },

  // A OpenAlex devolve o resumo como índice invertido; reconstrói o texto.
  reconstructAbstract(invertedIndex) {
    if (!invertedIndex) return '';
    const words = [];
    for (const [word, positions] of Object.entries(invertedIndex)) {
      for (const p of positions) words[p] = word;
    }
    return words.filter(Boolean).join(' ');
  },

  // Extrai um objeto "artigo" a partir do work da OpenAlex.
  toArticle(w) {
    const authors = (w.authorships || []).slice(0, 4).map((a) => a.author && a.author.display_name).filter(Boolean);
    const extraAuthors = (w.authorships || []).length - authors.length;
    return {
      openalexId: w.id,
      doi: this.doiFromWork(w),
      title: w.display_name || w.title || '',
      authors,
      moreAuthors: extraAuthors > 0 ? extraAuthors : 0,
      publicationDate: w.publication_date || (w.publication_year ? `${w.publication_year}-01-01` : ''),
      venue: w.primary_location && w.primary_location.source ? w.primary_location.source.display_name : '',
      citedBy: w.cited_by_count || 0,
      oaUrl: (w.open_access && (w.open_access.oa_url || null)) || null,
      openAccess: !!(w.open_access && w.open_access.is_oa),
      type: w.type || '',
      abstract: this.reconstructAbstract(w.abstract_inverted_index),
      related: w.related_works || []
    };
  }
};
