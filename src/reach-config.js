'use strict';
module.exports = {
  prefix: 'zovoVueNuxt',
  triesKey: 'zovoVueNuxt.proTrial',
  slot: '#protools',
  tools: [
    { id: 'auditVueNuxtConfig', title: 'Audit Vue and Nuxt config', command: 'zovoVueNuxt.auditVueNuxtConfig' },
    { id: 'diffVueNuxtConfig', title: 'Compare two Vue/Nuxt configs', command: 'zovoVueNuxt.diffVueNuxtConfig' },
    { id: 'exportVueNuxtInventory', title: 'Export Vue/Nuxt config report', command: 'zovoVueNuxt.exportVueNuxtInventory' },
  ],
};
