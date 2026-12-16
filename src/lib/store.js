// Camada de persistência sobre storage.local.
const Store = {
  KEYS: {
    settings: 'settings',
    recommendations: 'recommendations',
    lastCheck: 'lastCheck',
    libraryDois: 'libraryDois',
    lastError: 'lastError',
    lastRunStats: 'lastRunStats'
  },

  DEFAULT_SETTINGS: {
    apiKey: '',
    userId: '',
    collectionId: '',
    email: '',
    maxSeeds: 30,
    daysWindow: 30,
    minScore: 8,
    maxStored: 500
  },

  async getSettings() {
    const obj = await api.storage.local.get(this.KEYS.settings);
    return Object.assign({}, this.DEFAULT_SETTINGS, obj[this.KEYS.settings] || {});
  },

  async saveSettings(partial) {
    const current = await this.getSettings();
    const next = Object.assign({}, current, partial);
    await api.storage.local.set({ [this.KEYS.settings]: next });
    return next;
  },

  async getRecommendations() {
    const obj = await api.storage.local.get(this.KEYS.recommendations);
    return obj[this.KEYS.recommendations] || [];
  },

  async setRecommendations(list) {
    const settings = await this.getSettings();
    const trimmed = list
      .sort((a, b) => b.score - a.score)
      .slice(0, settings.maxStored);
    await api.storage.local.set({ [this.KEYS.recommendations]: trimmed });
    return trimmed;
  },

  async patchRecommendation(openalexId, patch) {
    const list = await this.getRecommendations();
    const item = list.find((r) => r.openalexId === openalexId);
    if (!item) return;
    Object.assign(item, patch);
    await api.storage.local.set({ [this.KEYS.recommendations]: list });
  },

  async getState() {
    const obj = await api.storage.local.get([
      this.KEYS.lastCheck,
      this.KEYS.libraryDois,
      this.KEYS.lastError,
      this.KEYS.lastRunStats
    ]);
    return {
      lastCheck: obj[this.KEYS.lastCheck] || null,
      librarySize: (obj[this.KEYS.libraryDois] || []).length,
      lastError: obj[this.KEYS.lastError] || null,
      lastRunStats: obj[this.KEYS.lastRunStats] || null
    };
  },

  async setMeta(patch) {
    await api.storage.local.set(patch);
  }
};
