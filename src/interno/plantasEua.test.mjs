import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';

const root = join(import.meta.dirname, '../..');
const dir = join(root, 'public/interno/plantas-eua');
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const app = readFileSync(join(dir, 'app.js'), 'utf8');
const data = JSON.parse(readFileSync(join(dir, 'data.json'), 'utf8'));

describe('dashboard interno de plantas farmacêuticas nos EUA', () => {
  it('é noindex, nofollow, noarchive e fica fora de sitemap', () => {
    assert.match(html, /<meta name="robots" content="noindex, nofollow, noarchive" \/>/);
    assert.match(html, /<meta name="googlebot" content="noindex, nofollow, noarchive" \/>/);
    assert.match(readFileSync(join(root, 'public/robots.txt'), 'utf8'), /Disallow: \/interno\//);
    assert.equal(existsSync(join(root, 'public/sitemap.xml')), false);
    for (const f of readdirSync(join(root, 'public'))) assert.ok(!f.startsWith('sitemap'));
  });

  it('usa caminhos relativos e carrega os dados de ./data.json', () => {
    assert.doesNotMatch(html, /(src|href)="\/(?!\/)/);
    assert.match(app, /fetch\('\.\/data\.json'/);
    assert.match(html, /leaflet@1\.9\.4/);
  });

  it('tem as 872 plantas com os perfis esperados', () => {
    const p = data.plants;
    assert.equal(p.length, 872);
    const count = (f) => p.filter(f).length;
    assert.equal(count((x) => x.profile === 'neo'), 557);
    assert.equal(count((x) => x.profile === '503b'), 101);
    assert.equal(count((x) => x.profile === 'big'), 214);
    assert.equal(count((x) => x.state === 'PR'), 25);
  });

  it('tem as 658 plantas Alvo NEO enriquecidas nos 10 clusters e 131 alertas FDA', () => {
    const enr = data.plants.filter((x) => x.enriched);
    assert.equal(enr.length, 658);
    assert.ok(enr.every((x) => x.profile === 'neo' || x.profile === '503b'));
    assert.equal(data.plants.filter((x) => x.profile !== 'big' && !x.enriched).length, 0);
    const by = (cl) => enr.filter((x) => x.cluster === cl).length;
    const expectedEnriched = {
      'NJ / NY / PA (Corredor Nordeste)': 157,
      'Outros Estados dos EUA': 111,
      'Midwest (IN / IL / MI / OH / WI / MN)': 107,
      'Califórnia (Bay Area / San Diego / SoCal)': 73,
      'Flórida': 50,
      'Massachusetts / Nova Inglaterra': 48,
      'NC (Research Triangle & Região)': 46,
      'Texas': 38,
      'MD / DC / VA (BioHealth Capital)': 19,
      'Porto Rico': 9,
    };
    assert.equal(new Set(enr.map((x) => x.cluster)).size, 10);
    for (const [cl, n] of Object.entries(expectedEnriched)) assert.equal(by(cl), n, cl);
    const st = (s) => enr.filter((x) => x.digitalStatus === s).length;
    assert.equal(st('Papel / Dor Detectada'), 52);
    assert.equal(st('Em Transição / Projeto EBR'), 0);
    assert.equal(st('Já Usa MES/EBR'), 8);
    assert.equal(st('QMS Digital / MES Não Confirmado'), 8);
    assert.equal(st('Sem Sinal Público'), 590);
    assert.equal(enr.filter((x) => x.digitalStatus === 'Não analisado ainda').length, 0);
    const big = data.plants.filter((x) => x.profile === 'big');
    assert.equal(big.length, 214);
    assert.ok(big.every((x) => !x.enriched && x.digitalStatus === 'Não analisado ainda'));
    const alerts = data.plants.filter((x) => x.fdaAlert);
    assert.equal(alerts.length, 131);
    assert.ok(alerts.every((x) => x.enriched));
    const alertBy = (cl) => alerts.filter((x) => x.cluster === cl).length;
    const expectedAlerts = {
      'NJ / NY / PA (Corredor Nordeste)': 28,
      'Outros Estados dos EUA': 28,
      'Midwest (IN / IL / MI / OH / WI / MN)': 17,
      'Flórida': 13,
      'Texas': 11,
      'Massachusetts / Nova Inglaterra': 11,
      'Califórnia (Bay Area / San Diego / SoCal)': 10,
      'NC (Research Triangle & Região)': 7,
      'MD / DC / VA (BioHealth Capital)': 5,
      'Porto Rico': 1,
    };
    for (const [cl, n] of Object.entries(expectedAlerts)) assert.equal(alertBy(cl), n, cl);
    const onFda = (u) => /^https:\/\/(www\.)?fda\.gov\//.test(u || '');
    for (const x of alerts) assert.ok(onFda(x.evidenceUrl) || onFda(x.evidenceUrl2), x.name + ' sem link em fda.gov');
    for (const x of data.plants) assert.doesNotMatch(JSON.stringify(x), /\bVAI\b/, x.name);
    const endeavor = data.plants.filter((x) => x.name === 'Endeavor Pharma Services' && x.city === 'Morrisville');
    assert.equal(endeavor.length, 1);
    assert.equal(endeavor[0].fdaAlert, false);
    assert.doesNotMatch(html + app, /\bVAI\b/);
    assert.ok((html + app).includes('WL / 483 (fda.gov)'));
  });

  it('traz os botões e filtros pedidos', () => {
    for (const s of ['Ocultar Big Pharma (Foco NEO)', 'Com Alerta FDA', 'EUA Continental', 'Porto Rico', 'Limpar filtros']) {
      assert.ok(html.includes(s), s);
    }
    for (const id of ['f-cluster', 'f-state', 'f-profile', 'f-op', 'f-digital', 'q', 'f-sort', 'download-csv']) {
      assert.ok(html.includes('id="' + id + '"'), id);
    }
  });

  it('tem mapa em tela cheia no topo, filtro pela área do mapa e painel lateral', () => {
    for (const s of ['Tela cheia', 'Filtrar pela área do mapa', 'Desativar filtro de área']) assert.ok(html.includes(s), s);
    for (const id of ['toggle-fullscreen', 'hud', 'toggle-hud', 'goto-tables', 'toggle-area', 'area-indicator', 'side-panel', 'side-panel-close', 'map-stage']) {
      assert.ok(html.includes('id="' + id + '"'), id);
    }
    assert.match(app, /Sair da tela cheia/);
    assert.match(app, /map\.on\('moveend zoomend'/);
    assert.match(app, /getBounds\(\)/);
    assert.match(app, /invalidateSize/);
    assert.match(app, /e\.key !== 'Escape'/);
    assert.doesNotMatch(app, /bindPopup/);
    const css = readFileSync(join(dir, 'styles.css'), 'utf8');
    assert.match(css, /#mapa\.is-fullscreen \{\s*position: fixed;\s*inset: 0;\s*z-index: 9999;/);
    assert.match(css, /body\.fs-lock \{ overflow: hidden; \}/);
  });

  it('mostra o topo map-first e o enriquecimento nacional das 658 Alvo NEO', () => {
    for (const s2 of ['Plantas farmacêuticas nos EUA', 'Ocultar painel', 'Tabelas e diretório', 'Resumo do enriquecimento nacional — 658 plantas Alvo NEO (10 clusters)']) {
      assert.ok(html.includes(s2), s2);
    }
    assert.doesNotMatch(html + app, /134 plantas/);
    assert.match(html, /class="map-hero"/);
    assert.match(app, /fitToFiltered/);
    assert.match(app, /L\.control\.zoom\(\{ position: 'bottomright' \}\)/);
    const css = readFileSync(join(dir, 'styles.css'), 'utf8');
    assert.match(css, /\.map-hero \{[^}]*height: 100vh;/);
    assert.match(css, /\.hud \{[^}]*position: absolute;/);
  });
});
