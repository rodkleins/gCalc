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

  it('tem as 134 plantas enriquecidas de NC, Texas e Flórida e 31 alertas FDA', () => {
    const enr = data.plants.filter((x) => x.enriched);
    assert.equal(enr.length, 134);
    const by = (cl) => enr.filter((x) => x.cluster === cl).length;
    assert.equal(by('NC (Research Triangle & Região)'), 46);
    assert.equal(by('Texas'), 38);
    assert.equal(by('Flórida'), 50);
    assert.ok(enr.every((x) => x.profile !== 'big'));
    const alerts = data.plants.filter((x) => x.fdaAlert);
    assert.equal(alerts.length, 31);
    const alertBy = (cl) => alerts.filter((x) => x.cluster === cl).length;
    assert.equal(alertBy('NC (Research Triangle & Região)'), 7);
    assert.equal(alertBy('Texas'), 11);
    assert.equal(alertBy('Flórida'), 13);
    const onFda = (u) => /^https:\/\/(www\.)?fda\.gov\//.test(u || '');
    for (const x of alerts) assert.ok(onFda(x.evidenceUrl) || onFda(x.evidenceUrl2), x.name + ' sem link em fda.gov');
    for (const x of data.plants) assert.doesNotMatch(JSON.stringify(x), /\bVAI\b/, x.name);
    const endeavor = data.plants.filter((x) => x.name === 'Endeavor Pharma Services' && x.city === 'Morrisville');
    assert.equal(endeavor.length, 1);
    assert.equal(endeavor[0].fdaAlert, false);
    assert.doesNotMatch(html + app, /\bVAI\b/);
    assert.ok(app.includes('WL / 483 (fda.gov)'));
    assert.equal(enr.filter((x) => x.digitalStatus === 'Papel / Dor Detectada').length, 19);
  });

  it('traz os botões e filtros pedidos', () => {
    for (const s of ['Ocultar Big Pharma (Foco NEO)', 'Com Alerta FDA', 'EUA Continental', 'Porto Rico', 'Limpar filtros']) {
      assert.ok(html.includes(s), s);
    }
    for (const id of ['f-cluster', 'f-state', 'f-profile', 'f-op', 'f-digital', 'q', 'f-sort', 'download-csv']) {
      assert.ok(html.includes('id="' + id + '"'), id);
    }
  });

  it('tem tela cheia, filtro pela área do mapa e painel lateral', () => {
    for (const s of ['Tela cheia', 'Filtrar pela área do mapa', 'Desativar filtro de área']) assert.ok(html.includes(s), s);
    for (const id of ['toggle-fullscreen', 'toggle-area', 'area-indicator', 'side-panel', 'side-panel-close', 'map-stage']) {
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
});
