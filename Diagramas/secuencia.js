// Dibuja un diagrama de secuencia en SVG a partir de datos. Uso, en cada página:
//   dibujar('id-del-contenedor', { carriles: [...], pasos: [...] })
// carriles: { id, nombre, detalle? }
// pasos:    { de, a, texto, tipo? }   tipo: 'llamada' (defecto) | 'respuesta' | 'evento' | 'fallo'
//           { seccion: 'texto' }      franja que separa una parte del flujo
//           { nota: 'texto', en: 'id' | ['id1','id2'] }
// Sin librerías: solo SVG con currentColor para que se lea en tema claro y oscuro.
(function () {
  const ANCHO_CARRIL = 160, ALTO_CABECERA = 64, ALTO_PASO = 46, MARGEN = 24;
  const COLOR = { llamada: 'var(--call)', respuesta: 'var(--soft)', evento: 'var(--event)', fallo: 'var(--fail)' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  window.dibujar = function (id, { carriles, pasos, titulo }) {
    const x = Object.fromEntries(carriles.map((c, i) => [c.id, MARGEN + ANCHO_CARRIL / 2 + i * ANCHO_CARRIL]));
    const ancho = MARGEN * 2 + carriles.length * ANCHO_CARRIL;
    const alto = ALTO_CABECERA + 28 + pasos.length * ALTO_PASO + 20;
    let n = 0, y = ALTO_CABECERA + 30;
    const partes = [];

    for (const p of pasos) {
      if (p.seccion) {
        partes.push(`<rect x="${MARGEN / 2}" y="${y - 14}" width="${ancho - MARGEN}" height="30" rx="6" fill="currentColor" fill-opacity=".06"/>`,
          `<text x="${MARGEN}" y="${y + 6}" font-weight="800" font-size="13">${esc(p.seccion)}</text>`);
      } else if (p.nota) {
        const ids = Array.isArray(p.en) ? p.en : [p.en];
        const xs = ids.map((i) => x[i]);
        const centro = (Math.min(...xs) + Math.max(...xs)) / 2;
        const medio = Math.max(Math.max(...xs) - Math.min(...xs) + ANCHO_CARRIL - 24, p.nota.length * 6.3 + 28) / 2;
        const x1 = Math.max(MARGEN / 2, Math.min(centro - medio, ancho - MARGEN / 2 - 2 * medio)), x2 = x1 + 2 * medio;
        partes.push(`<rect x="${x1}" y="${y - 16}" width="${x2 - x1}" height="32" rx="6" style="fill:var(--bg);stroke:var(--line)" stroke-width="1.5"/>`,
          `<text x="${(x1 + x2) / 2}" y="${y + 5}" text-anchor="middle" font-size="12.5" style="fill:var(--soft)">${esc(p.nota)}</text>`);
      } else {
        n++;
        const tipo = p.tipo ?? 'llamada', color = COLOR[tipo];
        const guion = tipo === 'respuesta' ? ' stroke-dasharray="6 5"' : tipo === 'evento' ? ' stroke-dasharray="2 4"' : '';
        const marca = `url(#m-${tipo})`;
        const xa = x[p.de], xb = x[p.a];
        if (xa === xb) {
          partes.push(`<path d="M${xa} ${y - 6} h42 v18 h-38" fill="none" style="stroke:${color}" stroke-width="2.4"${guion} marker-end="${marca}"/>`,
            (xa + 50 + (p.texto.length + 4) * 6.6 > ancho - 6
            ? `<text x="${xa - 10}" y="${y + 3}" text-anchor="end" font-size="12.5" class="et">${n}. ${esc(p.texto)}</text>`
            : `<text x="${xa + 50}" y="${y + 3}" font-size="12.5" class="et">${n}. ${esc(p.texto)}</text>`));
        } else {
          const dir = Math.sign(xb - xa), fin = xb - dir * 6;
          partes.push(`<line x1="${xa}" y1="${y}" x2="${fin}" y2="${y}" style="stroke:${color}" stroke-width="2.4"${guion} marker-end="${marca}"/>`,
            `<text x="${(xa + xb) / 2}" y="${y - 7}" text-anchor="middle" font-size="12.5" class="et">${n}. ${esc(p.texto)}</text>`);
        }
      }
      y += ALTO_PASO;
    }

    const cabeceras = carriles.map((c) => `
      <line x1="${x[c.id]}" y1="${ALTO_CABECERA}" x2="${x[c.id]}" y2="${alto - 10}" style="stroke:var(--line)" stroke-width="2"/>
      <rect x="${x[c.id] - ANCHO_CARRIL / 2 + 10}" y="10" width="${ANCHO_CARRIL - 20}" height="${ALTO_CABECERA - 14}" rx="10" style="fill:var(--card)" stroke="currentColor" stroke-width="1.5"/>
      <text x="${x[c.id]}" y="${c.detalle ? 33 : 41}" text-anchor="middle" font-weight="800" font-size="14">${esc(c.nombre)}</text>
      ${c.detalle ? `<text x="${x[c.id]}" y="51" text-anchor="middle" font-size="11.5" style="fill:var(--soft)">${esc(c.detalle)}</text>` : ''}`).join('');

    const marcas = Object.entries(COLOR).map(([t, c]) =>
      `<marker id="m-${t}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:${c}"/></marker>`).join('');

    document.getElementById(id).innerHTML = `
      <svg class="seq" style="width:100%;min-width:${Math.round(ancho * 0.8)}px;max-width:${Math.round(ancho * 1.1)}px;height:auto" viewBox="0 0 ${ancho} ${alto}" role="img" aria-label="${esc(titulo ?? 'Diagrama de secuencia')}">
        <defs>${marcas}</defs>
        <g font-family="Figtree,system-ui,sans-serif" fill="currentColor">${cabeceras}${partes.join('')}</g>
      </svg>`;
  };
})();
