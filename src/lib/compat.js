// Compat: usa a API `browser` do Firefox; cai para `chrome` se necessário.
const api = typeof browser !== 'undefined' ? browser : chrome;
