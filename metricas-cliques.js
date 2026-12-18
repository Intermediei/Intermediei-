(() => {
  'use strict';
  const rotas = new Map([
    ['venda', '/metricas-clique-venda.txt'],
    ['piloto', '/metricas-clique-piloto.txt']
  ]);
  document.addEventListener('click', (evento) => {
    if (!evento.isTrusted || !(evento.target instanceof Element)) return;
    const botao = evento.target.closest('[data-metrica]');
    const rota = rotas.get(botao?.dataset.metrica);
    if (!rota) return;
    // A navegação original nunca depende da medição. Não envie valores, cookies ou URL de origem.
    fetch(rota, {
      cache: 'no-store', credentials: 'omit', keepalive: true,
      mode: 'same-origin', referrerPolicy: 'no-referrer'
    }).catch(() => {});
  }, { capture: true, passive: true });
})();
