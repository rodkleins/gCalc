(() => {
  'use strict';

  const ALL = 'Todos';
  const ENRICHED_ONLY = 'Somente analisadas (658 Alvo NEO)';
  const NOT_ANALYZED = 'Não analisado ainda';
  const DIGITAL_STATUSES = [
    'Papel / Dor Detectada',
    'Em Transição / Projeto EBR',
    'Já Usa MES/EBR',
    'QMS Digital / MES Não Confirmado',
    'Sem Sinal Público',
  ];
  const CLUSTERS = [
    'NJ / NY / PA (Corredor Nordeste)',
    'Midwest (IN / IL / MI / OH / WI / MN)',
    'Outros Estados dos EUA',
    'NC (Research Triangle & Região)',
    'Califórnia (Bay Area / San Diego / SoCal)',
    'Massachusetts / Nova Inglaterra',
    'Flórida',
    'Texas',
    'MD / DC / VA (BioHealth Capital)',
    'Porto Rico',
  ];
  const ENRICHED_CLUSTERS = ['NC (Research Triangle & Região)', 'Texas', 'Flórida'];
  const PROF_LABELS = {
    neo: 'Alvo NEO — PME / CDMO',
    '503b': 'Alvo NEO — 503B',
    big: 'Big Pharma / Âncora',
  };
  const COLORS = { neo: '#3b82f6', '503b': '#f59e0b', big: '#94a3b8' };
  const PAGE_SIZE = 50;
  // Enquadramento por limites: acompanha o tamanho do mapa (telas largas / 4K / tela cheia) sem sobrar oceano.
  const VIEWS = {
    us: { center: [39.5, -96.5], zoom: 4, bounds: [[24.3, -125.2], [49.6, -66.7]] },
    pr: { center: [18.22, -66.45], zoom: 9, bounds: [[17.85, -67.35], [18.56, -65.2]] },
  };
  let userMovedMap = false;
  let fittingView = false;

  function fitRegion(view) {
    if (!map) return;
    fittingView = true;
    map.fitBounds(VIEWS[view].bounds, { padding: [12, 12], animate: false });
    setTimeout(() => {
      fittingView = false;
    }, 50);
  }

  const state = {
    plants: [],
    hideBig: false,
    fdaOnly: false,
    q: '',
    cluster: ALL,
    uf: ALL,
    profile: ALL,
    op: ALL,
    digital: ALL,
    sort: 'perfil',
    page: 1,
    view: 'us',
    selectedId: null,
    expandedId: null,
    areaOn: false,
    areaBounds: null,
    fullscreen: false,
    panelOpen: false,
  };

  let programmaticMoves = 0;
  let suppressFit = false;

  let map = null;
  let layer = null;
  const markers = new Map();

  const $ = (id) => document.getElementById(id);

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function norm(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function fmt(n) {
    return Number(n).toLocaleString('pt-BR');
  }

  function profClass(p) {
    return p === 'neo' ? 'neo' : p === '503b' ? 'b503' : 'big';
  }

  function digitalClass(s) {
    if (s === 'Papel / Dor Detectada') return 'paper';
    if (s === 'Já Usa MES/EBR' || s === 'QMS Digital / MES Não Confirmado' || s === 'Em Transição / Projeto EBR') return 'digital';
    return 'neutral';
  }

  function mapsHref(p) {
    return 'https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lon;
  }

  function safeUrl(u) {
    return /^https?:\/\//i.test(u || '') ? u : '';
  }

  function link(href, label) {
    const u = safeUrl(href);
    if (!u) return '';
    return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a>';
  }

  function alertKind(p) {
    if (!p.fdaAlert) return '';
    const s = p.fdaSignal || '';
    const kinds = [];
    if (/Warning Letter/i.test(s)) kinds.push('Warning Letter');
    if (/483/.test(s)) kinds.push('Form 483');
    return kinds.join(' + ') || 'Alerta FDA';
  }

  function plantCard(p, compact) {
    const parts = [];
    parts.push('<div class="plant-card">');
    parts.push('<h3>' + esc(p.name) + '</h3>');
    parts.push('<div class="badges"><span class="tag ' + profClass(p.profile) + '">' + esc(PROF_LABELS[p.profile]) + '</span>');
    parts.push('<span class="tag ' + digitalClass(p.digitalStatus) + '">MES/EBR: ' + esc(p.digitalStatus) + '</span>');
    if (p.fdaAlert) parts.push('<span class="tag alert">Alerta FDA · ' + esc(alertKind(p)) + '</span>');
    parts.push('</div>');
    parts.push('<dl>');
    parts.push('<dt>Endereço</dt><dd>' + esc(p.address) + '</dd>');
    parts.push('<dt>Cidade / UF</dt><dd>' + esc(p.city) + ', ' + esc(p.state) + (p.zip ? ' ' + esc(p.zip) : '') + '</dd>');
    parts.push('<dt>FEI</dt><dd>' + (p.fei ? esc(p.fei) : '—') + '</dd>');
    parts.push('<dt>Cluster</dt><dd>' + esc(p.cluster) + '</dd>');
    parts.push('<dt>Tipo de operação</dt><dd>' + esc(p.opType) + '</dd>');
    parts.push('<dt>Fonte</dt><dd>' + esc(p.source) + '</dd>');
    if (p.enriched) {
      parts.push('<dt>Stack detectado</dt><dd>' + esc(p.detectedStack || '—') + '</dd>');
      parts.push('<dt>Sinal FDA</dt><dd>' + esc(p.fdaSignal || '—') + '</dd>');
    } else {
      parts.push('<dt>Enriquecimento</dt><dd>Não analisado ainda</dd>');
    }
    parts.push('</dl>');
    if (p.enriched && p.evidenceNote) parts.push('<div class="note">' + esc(p.evidenceNote) + '</div>');
    const links = [
      link(mapsHref(p), 'Abrir no Google Maps'),
      link(p.url, 'Site / Referência oficial'),
      link(p.evidenceUrl, 'Fonte da evidência'),
      link(p.evidenceUrl2, 'Evidência complementar'),
    ].filter(Boolean);
    parts.push('<div class="links">' + links.join('') + '</div>');
    if (!compact) {
      parts.push('<div class="links"><button type="button" class="link-btn" data-locate="' + p.id + '">Ver no mapa</button></div>');
    }
    parts.push('</div>');
    return parts.join('');
  }

  function sidePanelHtml(p) {
    const parts = [];
    parts.push('<div class="plant-card side-card">');
    parts.push('<h3>' + esc(p.name) + '</h3>');
    parts.push('<div class="badges"><span class="tag ' + profClass(p.profile) + '">' + esc(PROF_LABELS[p.profile]) + '</span>');
    if (p.fdaAlert) parts.push('<span class="tag alert">Alerta FDA · ' + esc(alertKind(p)) + '</span>');
    parts.push('<span class="tag ' + digitalClass(p.digitalStatus) + '">MES/EBR: ' + esc(p.digitalStatus) + '</span>');
    parts.push('</div>');
    parts.push('<dl>');
    parts.push('<dt>Endereço</dt><dd>' + esc(p.address || '—') + '</dd>');
    parts.push('<dt>Cidade / UF / CEP</dt><dd>' + esc(p.city) + ', ' + esc(p.state) + (p.zip ? ' ' + esc(p.zip) : '') + '</dd>');
    parts.push('<dt>FEI</dt><dd>' + (p.fei ? esc(p.fei) : '—') + '</dd>');
    parts.push('<dt>Cluster</dt><dd>' + esc(p.cluster) + '</dd>');
    parts.push('<dt>Tipo de operação</dt><dd>' + esc(p.opType) + '</dd>');
    parts.push('<dt>Fonte</dt><dd>' + esc(p.source) + '</dd>');
    parts.push('<dt>Coordenadas</dt><dd>' + esc(p.lat) + ', ' + esc(p.lon) + (p.geo ? ' <span class="small">(geocodificação: ' + esc(p.geo) + ')</span>' : '') + '</dd>');
    parts.push('</dl>');
    parts.push('<div class="side-detail"><h4>Enriquecimento MES/EBR/QMS</h4>');
    if (p.enriched) {
      parts.push('<dl><dt>Sinal MES/EBR</dt><dd>' + esc(p.digitalStatus) + '</dd>');
      parts.push('<dt>Stack detectado</dt><dd>' + esc(p.detectedStack || '—') + '</dd></dl>');
      if (p.evidenceNote) parts.push('<p style="margin-top:0.4rem">' + esc(p.evidenceNote) + '</p>');
    } else {
      parts.push('<p>Não analisado ainda. O enriquecimento cobre as 658 plantas Alvo NEO dos 10 clusters; as plantas Big Pharma / Âncora não foram analisadas.</p>');
    }
    parts.push('</div>');
    parts.push('<div class="side-detail"><h4>Alerta FDA</h4>');
    if (p.fdaAlert) {
      parts.push('<div class="badges"><span class="tag alert">' + esc(alertKind(p)) + '</span></div>');
      parts.push('<p style="margin-top:0.4rem">' + esc(p.fdaSignal || '') + '</p>');
    } else if (p.enriched) {
      parts.push('<p>' + esc(p.fdaSignal || 'Sem alerta público') + '</p>');
    } else {
      parts.push('<p>Não analisado ainda.</p>');
    }
    parts.push('</div>');
    const others = [link(p.url, 'Site / Referência oficial'), link(p.evidenceUrl, 'Fonte da evidência'), link(p.evidenceUrl2, 'Evidência complementar')].filter(Boolean);
    if (others.length) parts.push('<div class="side-detail"><h4>Evidências e referências</h4><div class="links">' + others.join('') + '</div></div>');
    parts.push('<div class="side-actions"><a class="gmaps" href="' + esc(mapsHref(p)) + '" target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a></div>');
    parts.push('</div>');
    return parts.join('');
  }

  function inArea(p) {
    if (!state.areaOn || !state.areaBounds || !map) return true;
    return state.areaBounds.contains([p.lat, p.lon]);
  }

  function matches(p) {
    if (!inArea(p)) return false;
    if (state.hideBig && p.profile === 'big') return false;
    if (state.fdaOnly && !p.fdaAlert) return false;
    if (state.cluster !== ALL && p.cluster !== state.cluster) return false;
    if (state.uf !== ALL && p.state !== state.uf) return false;
    if (state.profile !== ALL && PROF_LABELS[p.profile] !== state.profile) return false;
    if (state.op !== ALL && p.opType !== state.op) return false;
    if (state.digital === ENRICHED_ONLY) {
      if (!p.enriched) return false;
    } else if (state.digital !== ALL && p.digitalStatus !== state.digital) return false;
    const nq = norm(state.q.trim());
    if (nq) {
      const hay = norm([p.name, p.city, p.state, p.zip, p.fei, p.address, p.cluster, p.opType, p.digitalStatus, p.detectedStack, p.fdaSignal, p.evidenceNote].join(' '));
      const terms = nq.split(/\s+/);
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    return true;
  }

  function filteredPlants() {
    const list = state.plants.filter(matches);
    const order = { neo: 0, '503b': 1, big: 2 };
    const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR');
    return list.sort((a, b) => {
      if (state.sort === 'empresa') return byName(a, b);
      if (state.sort === 'cluster') return a.cluster.localeCompare(b.cluster, 'pt-BR') || byName(a, b);
      if (state.sort === 'estado') return a.state.localeCompare(b.state) || a.city.localeCompare(b.city) || byName(a, b);
      if (state.sort === 'alerta') return Number(b.fdaAlert) - Number(a.fdaAlert) || order[a.profile] - order[b.profile] || byName(a, b);
      return order[a.profile] - order[b.profile] || a.cluster.localeCompare(b.cluster, 'pt-BR') || byName(a, b);
    });
  }

  function isFiltered() {
    return state.areaOn || state.hideBig || state.fdaOnly || state.q.trim() !== '' || state.cluster !== ALL || state.uf !== ALL || state.profile !== ALL || state.op !== ALL || state.digital !== ALL;
  }

  function renderKpis(list) {
    const total = state.plants.length;
    const c = (fn, arr = list) => arr.filter(fn).length;
    const neo = c((p) => p.profile === 'neo');
    const b503 = c((p) => p.profile === '503b');
    const big = c((p) => p.profile === 'big');
    const enriched = c((p) => p.enriched);
    const alerts = c((p) => p.fdaAlert);
    const paper = c((p) => p.digitalStatus === 'Papel / Dor Detectada');
    const states = new Set(list.map((p) => p.state)).size;
    const items = [
      { v: list.length, l: 'Plantas exibidas', d: 'de ' + fmt(total) + ' verificadas · ' + states + ' UF', k: '' },
      { v: neo + b503, l: 'Alvo NEO (PME/CDMO + 503B)', d: Math.round(((neo + b503) / Math.max(1, list.length)) * 100) + '% das exibidas', k: 'target' },
      { v: neo, l: 'Alvo NEO — PME / CDMO', d: 'fabricantes independentes e CDMOs', k: 'neo' },
      { v: b503, l: 'Alvo NEO — 503B', d: 'estéreis registradas na FDA', k: 'b503' },
      { v: big, l: 'Big Pharma / Âncora', d: 'ocultáveis em 1 clique', k: 'big' },
      { v: enriched, l: 'Plantas enriquecidas', d: '658 Alvo NEO nos 10 clusters', k: '' },
      { v: alerts, l: 'Com alerta FDA', d: 'Warning Letter ou Form 483 (fda.gov)', k: 'alert' },
      { v: paper, l: 'Papel / Dor Detectada', d: 'sinal público de registro em papel', k: '' },
    ];
    $('kpis').innerHTML = items
      .map((i) => '<div class="kpi ' + i.k + '" data-kpi="' + esc(i.l) + '"><div class="kpi-value">' + fmt(i.v) + '</div><div class="kpi-label">' + esc(i.l) + '</div><div class="kpi-detail">' + esc(i.d) + '</div></div>')
      .join('');
    $('kpi-scope').textContent = isFiltered() ? 'Conforme os filtros: ' + fmt(list.length) + ' de ' + fmt(total) + ' plantas' : 'Todas as ' + fmt(total) + ' plantas';
    $('filtered-count').textContent = fmt(list.length) + ' de ' + fmt(total) + ' plantas na visão atual';
  }

  function pinIcon(p) {
    const size = p.profile === 'big' ? 9 : p.profile === '503b' ? 12 : 11;
    const cls = 'pin ' + (p.fdaAlert ? 'alert' : '') + (state.selectedId === p.id ? ' selected' : '');
    return L.divIcon({
      className: '',
      html: '<div class="' + cls + '" style="width:' + size + 'px;height:' + size + 'px;background:' + COLORS[p.profile] + ';opacity:' + (p.profile === 'big' && !p.fdaAlert ? 0.75 : 0.95) + '"></div>',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
    });
  }

  function renderMap(list) {
    if (!map) return;
    layer.clearLayers();
    markers.clear();
    const draw = { big: 0, neo: 1, '503b': 2 };
    const visible = list
      .filter((p) => (state.view === 'pr' ? p.state === 'PR' : p.state !== 'PR'))
      .sort((a, b) => draw[a.profile] - draw[b.profile] || Number(a.fdaAlert) - Number(b.fdaAlert));
    for (const p of visible) {
      const m = L.marker([p.lat, p.lon], {
        icon: pinIcon(p),
        title: p.name + ' (' + p.city + ', ' + p.state + ') — ' + PROF_LABELS[p.profile] + (p.fdaAlert ? ' — Alerta FDA' : ''),
        alt: p.name,
        keyboard: true,
        zIndexOffset: (p.fdaAlert ? 1000 : 0) + (p.profile === 'big' ? 0 : 100),
      });
      m.on('click', () => {
        openPanel(p.id);
      });
      m.addTo(layer);
      markers.set(p.id, m);
    }
    const region = state.view === 'us' ? 'EUA Continental' : 'Porto Rico';
    $('map-note').textContent = 'Exibindo ' + fmt(visible.length) + ' pinos em ' + region + ' (sincronizados com os filtros' + (state.areaOn ? ' e com a área visível do mapa' : '') + '). Clique em um pino para abrir o painel lateral com endereço, FEI, sinal MES/EBR, alerta FDA, evidências e Google Maps.';
  }

  function setView(view, fly) {
    state.view = view;
    $('view-us').setAttribute('aria-pressed', String(view === 'us'));
    $('view-pr').setAttribute('aria-pressed', String(view === 'pr'));
    if (map && fly !== false) {
      fitRegion(view);
      userMovedMap = false;
    }
  }

  function renderClusters(list) {
    const rows = CLUSTERS.map((cl) => {
      const ps = list.filter((p) => p.cluster === cl);
      const neo = ps.filter((p) => p.profile === 'neo').length;
      const b503 = ps.filter((p) => p.profile === '503b').length;
      const big = ps.filter((p) => p.profile === 'big').length;
      return { cl, neo, b503, big, tot: ps.length, enriched: ps.filter((p) => p.enriched).length, alerts: ps.filter((p) => p.fdaAlert).length };
    }).sort((a, b) => b.tot - a.tot);
    const max = Math.max(1, ...rows.map((r) => r.tot));
    $('cluster-chart').innerHTML = rows
      .map((r) => {
        const seg = (n, k, label) => (n ? '<div class="chart-seg ' + k + '" style="width:' + (n / max) * 100 + '%" title="' + esc(label + ': ' + n) + '">' + (n / max > 0.05 ? n : '') + '</div>' : '');
        return '<button type="button" class="chart-row' + (state.cluster === r.cl ? ' active' : '') + '" data-cluster="' + esc(r.cl) + '" aria-label="Filtrar por ' + esc(r.cl) + '">' +
          '<span class="chart-label">' + esc(r.cl) + '</span>' +
          '<span class="chart-bar">' + seg(r.neo, 'neo', 'Alvo NEO (PME / CDMO)') + seg(r.b503, 'b503', 'Alvo NEO (503B)') + seg(r.big, 'big', 'Big Pharma / Âncora') + '</span>' +
          '<span class="chart-total">' + fmt(r.tot) + '</span></button>';
      })
      .join('');
    const tb = $('cluster-table').querySelector('tbody');
    tb.innerHTML = rows
      .map((r) => '<tr><td><button type="button" class="cluster-link" data-cluster="' + esc(r.cl) + '">' + esc(r.cl) + '</button></td>' +
        '<td class="num">' + fmt(r.tot) + '</td><td class="num">' + fmt(r.neo) + '</td><td class="num">' + fmt(r.b503) + '</td><td class="num">' + fmt(r.big) + '</td>' +
        '<td class="num">' + (r.tot ? Math.round(((r.neo + r.b503) / r.tot) * 100) : 0) + '%</td><td class="num">' + fmt(r.enriched) + '</td><td class="num">' + fmt(r.alerts) + '</td></tr>')
      .join('');
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    const tot = sum('tot');
    $('cluster-table').querySelector('tfoot').innerHTML = '<tr><td>Total</td><td class="num">' + fmt(tot) + '</td><td class="num">' + fmt(sum('neo')) + '</td><td class="num">' + fmt(sum('b503')) + '</td><td class="num">' + fmt(sum('big')) + '</td><td class="num">' + (tot ? Math.round(((sum('neo') + sum('b503')) / tot) * 100) : 0) + '%</td><td class="num">' + fmt(sum('enriched')) + '</td><td class="num">' + fmt(sum('alerts')) + '</td></tr>';
  }

  function renderEnrichment() {
    const enr = state.plants.filter((p) => p.enriched);
    const alerts = (cl) => enr.filter((p) => p.fdaAlert && (!cl || p.cluster === cl)).length;
    const kind = (re, cl) => enr.filter((p) => p.fdaAlert && re.test(p.fdaSignal || '') && (!cl || p.cluster === cl)).length;
    const clusters = CLUSTERS.filter((cl) => enr.some((p) => p.cluster === cl));
    $('enrich-text').textContent = 'Foram analisadas ' + enr.length + ' plantas Alvo NEO (PME/CDMO e 503B) nos ' + clusters.length + ' clusters dos EUA e Porto Rico quanto à adoção pública de MES/EBR/QMS e a sinais oficiais de inspeção da FDA. Ao todo, ' + alerts() + ' plantas apresentam alerta oficial da FDA (Warning Letter ou Form 483, fda.gov). As ' + (state.plants.length - enr.length) + ' plantas Big Pharma / Âncora não foram analisadas e aparecem como “Não analisado ainda”.';
    const statusCount = (st) => enr.filter((p) => p.digitalStatus === st).length;
    const cards = [
      { v: enr.length, l: 'Alvo NEO analisadas', d: clusters.length + ' clusters' },
      { v: statusCount('Papel / Dor Detectada'), l: 'Papel / Dor Detectada', d: 'sinal público de registro em papel' },
      { v: statusCount('Já Usa MES/EBR'), l: 'Já Usa MES/EBR', d: statusCount('QMS Digital / MES Não Confirmado') + ' com QMS digital / MES não confirmado' },
      { v: alerts(), l: 'Com alerta FDA oficial', d: kind(/Warning Letter/i) + ' com Warning Letter · ' + kind(/483/) + ' com Form 483' },
    ];
    $('enrich-cards').innerHTML = cards.map((c) => '<div class="kpi"><div class="kpi-value">' + fmt(c.v) + '</div><div class="kpi-label">' + esc(c.l) + '</div><div class="kpi-detail">' + esc(c.d) + '</div></div>').join('');
    const rowFor = (label, cl, bold) => {
      const ps = enr.filter((p) => !cl || p.cluster === cl);
      const vals = [ps.length, ...DIGITAL_STATUSES.map((st) => ps.filter((p) => p.digitalStatus === st).length), alerts(cl), kind(/Warning Letter/i, cl), kind(/483/, cl)];
      const name = cl ? '<button type="button" class="cluster-link" data-cluster="' + esc(cl) + '">' + esc(label) + '</button>' : esc(label);
      return '<tr' + (bold ? ' style="font-weight:700"' : '') + '><td>' + name + '</td>' + vals.map((v) => '<td class="num">' + fmt(v) + '</td>').join('') + '</tr>';
    };
    const order = clusters
      .map((cl) => ({ cl, n: enr.filter((p) => p.cluster === cl).length }))
      .sort((a, b) => b.n - a.n)
      .map((x) => x.cl);
    $('enrich-table').querySelector('tbody').innerHTML = order.map((cl) => rowFor(cl, cl, false)).join('');
    $('enrich-table').querySelector('tfoot').innerHTML = rowFor('Total (' + enr.length + ')', null, true);
  }

  function renderDirectory(list) {
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    const start = (state.page - 1) * PAGE_SIZE;
    const rows = list.slice(start, start + PAGE_SIZE);
    const info = list.length === 0
      ? 'Nenhuma planta com os filtros atuais'
      : 'Mostrando ' + fmt(start + 1) + '–' + fmt(Math.min(start + PAGE_SIZE, list.length)) + ' de ' + fmt(list.length) + ' plantas (Página ' + state.page + ' de ' + totalPages + ')';
    $('page-info').textContent = info;
    $('page-info-2').textContent = info;
    for (const id of ['page-prev', 'page-prev-2']) $(id).disabled = state.page <= 1;
    for (const id of ['page-next', 'page-next-2']) $(id).disabled = state.page >= totalPages;
    const tb = $('dir-table').querySelector('tbody');
    if (!rows.length) {
      tb.innerHTML = '<tr><td colspan="9" class="muted">Nenhuma planta encontrada. Ajuste ou limpe os filtros.</td></tr>';
      return;
    }
    tb.innerHTML = rows
      .map((p) => {
        const name = safeUrl(p.url) ? link(p.url, p.name) : esc(p.name);
        const fda = p.enriched
          ? '<div class="stack-cell">' + (p.fdaAlert ? '<span class="tag alert">Alerta FDA · ' + esc(alertKind(p)) + '</span>' : '') + '<span class="small">' + esc(p.fdaSignal) + '</span></div>'
          : '<span class="small">Não analisado ainda</span>';
        const main = '<tr data-id="' + p.id + '">' +
          '<td>' + name + '</td>' +
          '<td>' + esc(p.city) + ', ' + esc(p.state) + (p.zip ? ' ' + esc(p.zip) : '') + '</td>' +
          '<td>' + esc(p.cluster) + '</td>' +
          '<td><span class="tag ' + profClass(p.profile) + '">' + esc(PROF_LABELS[p.profile]) + '</span></td>' +
          '<td>' + esc(p.opType) + '</td>' +
          '<td><div class="stack-cell"><span class="tag ' + digitalClass(p.digitalStatus) + '">' + esc(p.digitalStatus) + '</span>' + (p.enriched && p.detectedStack ? '<span class="small">' + esc(p.detectedStack) + '</span>' : '') + '</div></td>' +
          '<td>' + fda + '</td>' +
          '<td>' + (p.fei ? esc(p.fei) : '—') + '</td>' +
          '<td><div class="actions">' +
          '<button type="button" class="link-btn" data-locate="' + p.id + '">Ver no mapa</button>' +
          '<button type="button" class="link-btn" data-details="' + p.id + '" aria-expanded="' + (state.expandedId === p.id) + '">' + (state.expandedId === p.id ? 'Ocultar detalhes' : 'Detalhes') + '</button>' +
          link(mapsHref(p), 'Google Maps') +
          '</div></td></tr>';
        const detail = state.expandedId === p.id ? '<tr class="dir-detail"><td colspan="9">' + plantCard(p, false) + '</td></tr>' : '';
        return main + detail;
      })
      .join('');
  }

  function hudBottom() {
    const hud = $('hud');
    if (!hud) return 0;
    const hero = $('mapa').getBoundingClientRect();
    let bottom = 0;
    for (const card of hud.querySelectorAll('.hud-card')) {
      if (card.hidden || card.offsetParent === null) continue;
      bottom = Math.max(bottom, card.getBoundingClientRect().bottom - hero.top);
    }
    return bottom;
  }

  function updateHudMetrics() {
    const b = hudBottom();
    $('mapa').style.setProperty('--hud-bottom', Math.round(b + 10) + 'px');
  }

  function panelWidth() {
    if (!state.panelOpen || window.innerWidth <= 760) return 0;
    const p = $('side-panel');
    return p && !p.hidden ? p.getBoundingClientRect().width + 14 : 0;
  }

  function fitPadding() {
    const size = map.getSize();
    let top = Math.round(hudBottom() + 28);
    // No celular o HUD aberto ocupa quase toda a altura; limita o recuo para o enquadramento não abrir demais.
    const maxTop = Math.round(size.y * 0.38);
    if (top > maxTop) top = Math.max(24, maxTop);
    const side = size.x <= 760 ? 16 : 48;
    return {
      paddingTopLeft: [side, top],
      paddingBottomRight: [Math.round(panelWidth() + side), size.x <= 760 ? 40 : 64],
    };
  }

  // Enquadra as plantas que passam nos filtros (exceto o filtro de área), sem mexer quando o filtro de área está ativo.
  function fitToFiltered(animate) {
    if (!map || state.areaOn) return;
    // No celular, recolhe filtros e totais para o mapa enquadrado ficar visível e os pinos clicáveis.
    if (window.innerWidth <= 760 && isFiltered() && !$('hud-body').hidden) {
      $('hud-body').hidden = true;
      $('toggle-hud').textContent = 'Mostrar painel';
      $('toggle-hud').setAttribute('aria-pressed', 'true');
    }
    updateHudMetrics();
    const list = state.plants.filter((p) => matches(p) && (state.view === 'pr' ? p.state === 'PR' : p.state !== 'PR'));
    fittingView = true;
    if (!isFiltered() || list.length === 0) {
      map.fitBounds(VIEWS[state.view].bounds, { ...fitPadding(), animate: !!animate });
    } else if (list.length === 1) {
      map.setView([list[0].lat, list[0].lon], 10, { animate: !!animate });
    } else {
      const bounds = L.latLngBounds(list.map((p) => [p.lat, p.lon]));
      map.fitBounds(bounds, { ...fitPadding(), maxZoom: 11, animate: !!animate });
    }
    userMovedMap = false;
    setTimeout(() => {
      fittingView = false;
    }, 80);
  }

  let lastFitKey = null;
  function filterKey() {
    return [state.hideBig, state.fdaOnly, state.q.trim(), state.cluster, state.uf, state.profile, state.op, state.digital, state.view].join('|');
  }

  function render() {
    const list = filteredPlants();
    renderKpis(list);
    renderMap(list);
    renderClusters(list);
    renderDirectory(list);
    $('toggle-big').setAttribute('aria-pressed', String(state.hideBig));
    $('toggle-big').textContent = state.hideBig ? 'Mostrar Big Pharma' : 'Ocultar Big Pharma (Foco NEO)';
    $('toggle-fda').setAttribute('aria-pressed', String(state.fdaOnly));
    $('toggle-fda').textContent = state.fdaOnly ? 'Mostrar plantas com e sem alerta FDA' : 'Com Alerta FDA';
    syncAreaUi();
    if (state.panelOpen && state.selectedId !== null) {
      const sel = state.plants.find((x) => x.id === state.selectedId);
      if (!sel || !list.some((x) => x.id === sel.id)) closePanel();
    }
    updateHudMetrics();
    const key = filterKey();
    if (lastFitKey === null) {
      lastFitKey = key;
    } else if (key !== lastFitKey) {
      lastFitKey = key;
      if (!state.areaOn && !suppressFit) fitToFiltered(true);
    }
  }

  function syncAreaUi() {
    $('toggle-area').setAttribute('aria-pressed', String(state.areaOn));
    $('toggle-area').textContent = state.areaOn ? 'Filtro pela área do mapa: ativo' : 'Filtrar pela área do mapa';
    const ind = $('area-indicator');
    ind.hidden = !state.areaOn;
    if (state.areaOn) {
      $('area-indicator-text').textContent = 'Filtro pela área do mapa ativo: ' + fmt(filteredPlants().length) + ' plantas dentro da área visível. Dê zoom ou arraste o mapa para mudar a área.';
    }
  }

  function refreshSize() {
    if (!map) return;
    programmaticMoves += 1;
    map.invalidateSize({ pan: false });
    setTimeout(() => {
      programmaticMoves = Math.max(0, programmaticMoves - 1);
    }, 400);
  }

  function captureArea() {
    if (!map || !state.areaOn) return;
    state.areaBounds = map.getBounds();
  }

  function setArea(on) {
    state.areaOn = on;
    state.page = 1;
    if (on) captureArea();
    else state.areaBounds = null;
    render();
  }

  function onMapMoved() {
    if (!state.areaOn || !map) return;
    if (programmaticMoves > 0) {
      programmaticMoves -= 1;
      return;
    }
    captureArea();
    state.page = 1;
    render();
  }

  function openPanel(id) {
    const p = state.plants.find((x) => x.id === id);
    if (!p) return;
    state.selectedId = p.id;
    state.panelOpen = true;
    $('side-panel-body').innerHTML = sidePanelHtml(p);
    const panel = $('side-panel');
    panel.hidden = false;
    panel.setAttribute('aria-hidden', 'false');
    $('side-panel-body').scrollTop = 0;
    renderMap(filteredPlants());
    refreshSize();
  }

  function closePanel() {
    if (!state.panelOpen && state.selectedId === null) return;
    state.panelOpen = false;
    state.selectedId = null;
    const panel = $('side-panel');
    panel.hidden = true;
    panel.setAttribute('aria-hidden', 'true');
    $('side-panel-body').innerHTML = '';
    renderMap(filteredPlants());
    refreshSize();
  }

  function setFullscreen(on) {
    state.fullscreen = on;
    const sec = $('mapa');
    sec.classList.toggle('is-fullscreen', on);
    sec.classList.remove('filters-collapsed');
    document.body.classList.toggle('fs-lock', on);
    const btn = $('toggle-fullscreen');
    btn.textContent = on ? 'Sair da tela cheia' : 'Tela cheia';
    btn.setAttribute('aria-pressed', String(on));
    const fb = $('toggle-fs-filters');
    fb.hidden = !on;
    fb.textContent = 'Ocultar filtros';
    fb.setAttribute('aria-pressed', 'true');
    refreshSize();
    if (state.areaOn) {
      // A área visível muda com o tamanho do mapa; recaptura depois do redimensionamento.
      setTimeout(() => {
        captureArea();
        render();
      }, 60);
    }
    if (!on) sec.scrollIntoView({ block: 'start' });
  }

  function locate(id) {
    const p = state.plants.find((x) => x.id === id);
    if (!p || !map) return;
    if (!matches(p)) {
      resetFilters(false);
      render();
    }
    suppressFit = true;
    setView(p.state === 'PR' ? 'pr' : 'us', false);
    map.setView([p.lat, p.lon], p.state === 'PR' ? 11 : 9);
    // Centralizar em uma planta muda a área visível; desliga o filtro de área para não reduzir o dashboard a poucos pontos.
    state.areaOn = false;
    state.areaBounds = null;
    render();
    suppressFit = false;
    lastFitKey = filterKey();
    userMovedMap = true;
    openPanel(p.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetFilters(rerender = true) {
    Object.assign(state, { hideBig: false, fdaOnly: false, q: '', cluster: ALL, uf: ALL, profile: ALL, op: ALL, digital: ALL, sort: 'perfil', page: 1, expandedId: null, areaOn: false, areaBounds: null });
    $('q').value = '';
    $('f-cluster').value = ALL;
    $('f-state').value = ALL;
    $('f-profile').value = ALL;
    $('f-op').value = ALL;
    $('f-digital').value = ALL;
    $('f-sort').value = 'perfil';
    $('csv-msg').textContent = '';
    if (rerender) {
      setView('us', false);
      render();
      lastFitKey = filterKey();
      fitToFiltered(true);
    }
  }

  function csvCell(v) {
    return '"' + String(v ?? '').replace(/"/g, '""') + '"';
  }

  function buildCsv(list) {
    const header = [
      'Empresa', 'Perfil NEO', 'Cluster', 'Tipo de Operação', 'Endereço', 'Cidade', 'Estado', 'CEP', 'FEI', 'Fonte', 'Link da fonte',
      'Latitude', 'Longitude', 'Precisão da geocodificação',
      'Analisada (enriquecida)', 'Sinal MES/EBR', 'Stack detectado', 'Sinal FDA', 'Alerta FDA', 'Tipo de alerta FDA', 'Evidência', 'Link da evidência', 'Link complementar', 'Google Maps',
    ];
    const lines = [header.map(csvCell).join(',')];
    for (const p of list) {
      lines.push([
        p.name, PROF_LABELS[p.profile], p.cluster, p.opType, p.address, p.city, p.state, p.zip, p.fei, p.source, p.url,
        p.lat, p.lon, p.geo,
        p.enriched ? 'Sim' : 'Não', p.digitalStatus, p.detectedStack, p.fdaSignal, p.fdaAlert ? 'Sim' : 'Não', alertKind(p), p.evidenceNote, p.evidenceUrl, p.evidenceUrl2, mapsHref(p),
      ].map(csvCell).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  function downloadCsv() {
    const list = filteredPlants();
    try {
      const blob = new Blob([buildCsv(list)], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'plantas-farmaceuticas-eua-neo.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      $('csv-msg').textContent = 'CSV exportado com ' + fmt(list.length) + ' plantas.';
    } catch (e) {
      $('csv-msg').textContent = 'Não foi possível baixar o CSV neste navegador.';
    }
  }

  function fillSelect(id, options) {
    $(id).innerHTML = options.map((o) => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('');
  }

  function bind() {
    $('toggle-big').addEventListener('click', () => { state.hideBig = !state.hideBig; state.page = 1; render(); });
    $('toggle-fda').addEventListener('click', () => { state.fdaOnly = !state.fdaOnly; state.page = 1; render(); });
    $('clear-filters').addEventListener('click', () => resetFilters());
    $('download-csv').addEventListener('click', downloadCsv);
    $('download-csv-2').addEventListener('click', downloadCsv);
    $('q').addEventListener('input', (e) => { state.q = e.target.value; state.page = 1; render(); });
    const sel = (id, key, after) => $(id).addEventListener('change', (e) => {
      state[key] = e.target.value;
      state.page = 1;
      if (after) after(e.target.value);
      render();
    });
    sel('f-cluster', 'cluster', (v) => {
      if (v === 'Porto Rico') setView('pr');
      else if (state.view === 'pr' && v !== ALL) setView('us');
    });
    sel('f-state', 'uf', (v) => {
      if (v === 'PR') setView('pr');
      else if (state.view === 'pr' && v !== ALL) setView('us');
    });
    sel('f-profile', 'profile');
    sel('f-op', 'op');
    sel('f-digital', 'digital');
    sel('f-sort', 'sort');
    const switchView = (v) => {
      setView(v);
      // Com o filtro de área ativo, a nova região passa a ser a área filtrada (em vez de ficar presa na área anterior).
      if (state.areaOn) {
        captureArea();
        state.page = 1;
      }
      render();
    };
    $('view-us').addEventListener('click', () => switchView('us'));
    $('view-pr').addEventListener('click', () => switchView('pr'));
    $('toggle-area').addEventListener('click', () => setArea(!state.areaOn));
    $('area-off').addEventListener('click', () => setArea(false));
    $('toggle-fullscreen').addEventListener('click', () => setFullscreen(!state.fullscreen));
    $('toggle-fs-filters').addEventListener('click', () => {
      const collapsed = $('mapa').classList.toggle('filters-collapsed');
      $('toggle-fs-filters').textContent = collapsed ? 'Mostrar filtros' : 'Ocultar filtros';
      $('toggle-fs-filters').setAttribute('aria-pressed', String(!collapsed));
      refreshSize();
    });
    $('toggle-hud').addEventListener('click', () => {
      const body = $('hud-body');
      const hide = !body.hidden;
      body.hidden = hide;
      $('toggle-hud').textContent = hide ? 'Mostrar painel' : 'Ocultar painel';
      $('toggle-hud').setAttribute('aria-pressed', String(hide));
      updateHudMetrics();
    });
    $('goto-tables').addEventListener('click', (e) => {
      e.preventDefault();
      $('analises').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $('side-panel-close').addEventListener('click', () => closePanel());
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (state.panelOpen) {
        closePanel();
        return;
      }
      if (state.fullscreen) setFullscreen(false);
    });
    window.addEventListener('resize', () => {
      if (state.fullscreen) refreshSize();
    });
    const go = (d) => { state.page += d; renderDirectory(filteredPlants()); $('diretorio').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    $('page-prev').addEventListener('click', () => go(-1));
    $('page-prev-2').addEventListener('click', () => go(-1));
    $('page-next').addEventListener('click', () => go(1));
    $('page-next-2').addEventListener('click', () => go(1));
    const pick = (d) => { resetFilters(false); state.digital = d; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    $('show-enriched').addEventListener('click', () => pick(ENRICHED_ONLY));
    $('show-paper').addEventListener('click', () => pick('Papel / Dor Detectada'));
    $('show-alerts').addEventListener('click', () => { resetFilters(false); state.fdaOnly = true; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });

    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-cluster],[data-locate],[data-details]');
      if (!t) return;
      if (t.hasAttribute('data-cluster')) {
        const cl = t.getAttribute('data-cluster');
        state.cluster = state.cluster === cl ? ALL : cl;
        $('f-cluster').value = state.cluster;
        state.page = 1;
        if (state.cluster === 'Porto Rico') setView('pr');
        else if (state.view === 'pr' && state.cluster !== ALL) setView('us');
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (t.hasAttribute('data-locate')) {
        locate(Number(t.getAttribute('data-locate')));
      } else if (t.hasAttribute('data-details')) {
        const id = Number(t.getAttribute('data-details'));
        state.expandedId = state.expandedId === id ? null : id;
        renderDirectory(filteredPlants());
      }
    });
  }

  function initMap() {
    if (typeof L === 'undefined') {
      $('map').innerHTML = '<p class="muted" style="padding:1rem;color:#333">Não foi possível carregar o mapa (Leaflet). Os filtros, tabelas e o CSV continuam funcionando.</p>';
      return;
    }
    map = L.map('map', { preferCanvas: false, worldCopyJump: false, minZoom: 3, scrollWheelZoom: true, zoomSnap: 0.25, zoomDelta: 0.5, zoomControl: false });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    fitRegion('us');
    // CARTO passou a exigir chave de API nos basemaps (marca d'água "API KEY REQUIRED"), por isso usamos o OpenStreetMap.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    layer = L.layerGroup().addTo(map);
    map.on('moveend zoomend', onMapMoved);
    map.on('dragstart', () => {
      userMovedMap = true;
    });
    map.on('zoomstart', () => {
      if (!fittingView) userMovedMap = true;
    });
    // Ao mudar o tamanho da janela (ou entrar/sair da tela cheia), reenquadra a região se o usuário ainda não mexeu no mapa.
    map.on('resize', () => {
      updateHudMetrics();
      if (!userMovedMap && !state.areaOn) fitToFiltered(false);
    });
    window.addEventListener('resize', () => updateHudMetrics());
  }

  async function init() {
    bind();
    try {
      const res = await fetch('./data.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      state.plants = data.plants;
    } catch (e) {
      const s = $('load-status');
      s.textContent = 'Não foi possível carregar os dados das plantas (data.json).';
      s.classList.add('error');
      return;
    }
    $('load-status').classList.add('hidden');
    const states = Array.from(new Set(state.plants.map((p) => p.state))).sort();
    const ops = Array.from(new Set(state.plants.map((p) => p.opType)));
    fillSelect('f-cluster', [ALL, ...CLUSTERS]);
    fillSelect('f-state', [ALL, ...states]);
    fillSelect('f-profile', [ALL, PROF_LABELS.neo, PROF_LABELS['503b'], PROF_LABELS.big]);
    fillSelect('f-op', [ALL, ...ops]);
    fillSelect('f-digital', [ALL, ENRICHED_ONLY, ...DIGITAL_STATUSES, NOT_ANALYZED]);
    if (window.innerWidth <= 760) {
      $('hud-body').hidden = true;
      $('toggle-hud').textContent = 'Mostrar painel';
      $('toggle-hud').setAttribute('aria-pressed', 'true');
    }
    initMap();
    renderEnrichment();
    render();
    updateHudMetrics();
    fitToFiltered(false);
    window.__plantasEua = { state, filteredPlants, buildCsv, getMap: () => map };
  }

  init();
})();
