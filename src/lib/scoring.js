// Pontuação de similaridade: sobreposição de "seeds" (artigos da sua
// biblioteca que apontam para o candidato via related_works), recência,
// citações e um bônus leve por termos da sua biblioteca.

const STOPWORDS = new Set(
  ('a o e de da do das dos em no na nos nas um uma uns umas para por com sem sob sobre entre ao aos ' +
   'the of and in on for to with from by at as is are was were be been this that these those we our ' +
   'an or its their his her using based study results methods paper via new not can').split(/\s+/)
);

const Scoring = {
  // Constrói vocabulário de termos a partir de títulos/resumos/tags da biblioteca.
  buildLibraryTerms(items) {
    const counts = new Map();
    const bump = (raw) => {
      const t = String(raw || '').toLowerCase().replace(/[^a-zà-ú0-9\s-]/g, ' ').trim();
      if (!t) return;
      for (const word of t.split(/\s+/)) {
        if (word.length < 4 || STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
        counts.set(word, (counts.get(word) || 0) + 1);
      }
    };
    for (const it of items) {
      bump(it.title);
      bump(it.abstract);
      for (const tag of it.tags || []) bump(tag);
    }
    return new Set(
      [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 60)
        .map(([w]) => w)
    );
  },

  termBoost(article, libraryTerms) {
    if (!libraryTerms || libraryTerms.size === 0) return 0;
    const text = `${article.title || ''} ${article.abstract || ''}`.toLowerCase();
    let hits = 0;
    for (const term of libraryTerms) {
      if (text.includes(term)) hits += 1;
    }
    // Cada termo vale 1 ponto, limitado a 10.
    return Math.min(hits, 10);
  },

  // article: saída de OpenAlex.toArticle (sem related), overlap: nº de seeds ligadas a ele,
  // firstCheck: true na primeira execução (janela mais generosa).
  score(article, overlap, libraryTerms, firstCheck) {
    const recencyDays = article.publicationDate
      ? Math.max(0, (Date.now() - Date.parse(article.publicationDate)) / 86400000)
      : 3650;

    // Artigos muito novos valem mais (até 15 pontos).
    const recency = Math.max(0, 15 * (1 - Math.min(recencyDays, 365) / 365));

    // Citações: até 6 pontos, logarítmico.
    const citations = article.citedBy > 0 ? Math.min(6, Math.log10(article.citedBy + 1) * 3) : 0;

    // Sobreposição: é o sinal mais forte.
    const seedScore = Math.min(30, overlap * 10);

    // Acesso aberto facilita a leitura: 2 pontos.
    const oa = article.openAccess ? 2 : 0;

    let total = seedScore + recency + citations + oa + this.termBoost(article, libraryTerms);

    // Na primeira execução, a janela é larga; puxa um pouco o total para cima
    // apenas por sobreposição, para não inflar o histórico inicial.
    if (firstCheck && recencyDays > 90) total *= 0.85;

    return Math.round(total * 10) / 10;
  }
};
