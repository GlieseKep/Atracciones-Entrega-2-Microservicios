/* Diagramas de cajas y flechas (contexto, despliegue, estados) con el estilo común.
   cajas(id, {ancho, alto, titulo, grupos:[{x,y,w,h,titulo,detalle}], nodos:[{id,x,y,w,h,titulo,detalle,tipo}],
          flechas:[{de,a,texto,tipo,off,dx,dy,doble}]})
   tipo de nodo: persona | sistema | interno | externo | compartido | estado | final | inicio
   tipo de flecha: llamada (azul) | evento (ámbar, punteada) | fallo (rojo) | ok (verde) | suave (gris, discontinua) */
(function () {
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const COLOR = { llamada: 'var(--call)', evento: 'var(--event)', fallo: 'var(--fail)', ok: 'var(--ok)', suave: 'var(--soft)' };
  const GUION = { evento: '2 5', suave: '6 5' };

  /* Punto donde sale del rectángulo la recta desde su centro en la dirección (dx, dy). */
  function borde(n, dx, dy) {
    const hw = n.w / 2 + 3, hh = n.h / 2 + 3;
    if (n.tipo === 'inicio') { const r = n.w / 2 + 3, l = Math.hypot(dx, dy) || 1; return [dx / l * r, dy / l * r]; }
    const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return [dx * t, dy * t];
  }

  function lineas(texto) { return String(texto ?? '').split('\n').filter((l) => l !== ''); }

  function nodo(n) {
    const cx = n.x + n.w / 2, p = [];
    if (n.tipo === 'inicio') {
      p.push(`<circle cx="${cx}" cy="${n.y + n.h / 2}" r="${n.w / 2}" style="fill:var(--ink)"/>`);
      return p.join('');
    }
    const estilos = {
      persona: 'fill:var(--card);stroke:var(--call)',
      sistema: 'fill:color-mix(in srgb,var(--call) 14%,var(--bg));stroke:var(--call)',
      interno: 'fill:var(--bg);stroke:var(--ink)',
      externo: 'fill:var(--card);stroke:var(--soft)',
      compartido: 'fill:var(--card);stroke:var(--event);stroke-dasharray:6 4',
      estado: 'fill:var(--bg);stroke:var(--ink)',
      final: 'fill:var(--card);stroke:var(--ink)',
    };
    const radio = n.tipo === 'persona' ? 26 : n.tipo === 'estado' || n.tipo === 'final' ? 30 : 10;
    p.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${Math.min(radio, n.h / 2)}" style="${estilos[n.tipo] ?? estilos.interno}" stroke-width="${n.tipo === 'sistema' ? 2.5 : 1.6}"/>`);
    if (n.tipo === 'final') p.push(`<rect x="${n.x + 5}" y="${n.y + 5}" width="${n.w - 10}" height="${n.h - 10}" rx="${Math.min(radio, n.h / 2) - 5}" fill="none" style="stroke:var(--ink)" stroke-width="1"/>`);
    const det = lineas(n.detalle), alto = 20 + det.length * 17;
    let y = n.y + n.h / 2 - alto / 2 + 15;
    const peso = n.tipo === 'sistema' ? 800 : 700;
    p.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-size="${n.tipo === 'sistema' ? 17 : 15}" font-weight="${peso}" style="fill:var(--ink)">${esc(n.titulo)}</text>`);
    for (const l of det) { y += 17; p.push(`<text x="${cx}" y="${y}" text-anchor="middle" font-size="12.5" style="fill:var(--soft)">${esc(l)}</text>`); }
    return p.join('');
  }

  function grupo(g) {
    return `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="16" fill="none" style="stroke:var(--line)" stroke-width="2" stroke-dasharray="${g.guion ?? '0'}"/>`
      + `<text x="${g.x + 16}" y="${g.y + 24}" font-size="14" font-weight="800" style="fill:var(--soft)">${esc(g.titulo)}</text>`
      + lineas(g.detalle).map((l, i) => `<text x="${g.x + 16}" y="${g.y + 42 + i * 16}" font-size="12" style="fill:var(--soft)">${esc(l)}</text>`).join('');
  }

  function flecha(f, nodos) {
    const a = nodos[f.de], b = nodos[f.a];
    if (!a || !b) throw new Error(`flecha ${f.de} → ${f.a}: nodo inexistente`);
    const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
    let dx = bx - ax, dy = by - ay;
    const l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, off = f.off ?? 0;
    const [sx, sy] = borde(a, dx, dy), [ex, ey] = borde(b, -dx, -dy);
    const x1 = ax + sx + nx * off, y1 = ay + sy + ny * off, x2 = bx + ex + nx * off, y2 = by + ey + ny * off;
    const tipo = f.tipo ?? 'llamada', color = COLOR[tipo];
    const guion = GUION[tipo] ? ` stroke-dasharray="${GUION[tipo]}"` : '';
    const p = [`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" style="stroke:${color}" stroke-width="2.2"${guion} marker-end="url(#c-${tipo})"${f.doble ? ` marker-start="url(#c-${tipo})"` : ''}/>`];
    const t = lineas(f.texto);
    if (t.length) {
      const mx = (x1 + x2) / 2 + (f.dx ?? 0), my = (y1 + y2) / 2 + (f.dy ?? 0) - (t.length - 1) * 8 + 4;
      t.forEach((linea, i) => p.push(`<text class="et" x="${mx.toFixed(1)}" y="${(my + i * 16).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="600" style="fill:${tipo === 'suave' ? 'var(--soft)' : color}">${esc(linea)}</text>`));
    }
    return p.join('');
  }

  window.cajas = function (id, d) {
    const nodos = Object.fromEntries(d.nodos.map((n) => [n.id, n]));
    const marcas = Object.entries(COLOR).map(([t, c]) =>
      `<marker id="c-${t}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" style="fill:${c}"/></marker>`).join('');
    const svg = `<svg class="seq" viewBox="0 0 ${d.ancho} ${d.alto}" role="img" aria-label="${esc(d.titulo)}" style="width:100%;min-width:${Math.round(d.ancho * 0.72)}px;max-width:${Math.round(d.ancho * 1.05)}px;font-family:Figtree,system-ui,sans-serif">`
      + `<title>${esc(d.titulo)}</title><defs>${marcas}</defs>`
      + (d.grupos ?? []).map(grupo).join('')
      + d.flechas.map((f) => flecha(f, nodos)).join('')
      + d.nodos.map(nodo).join('')
      + `</svg>`;
    document.getElementById(id).innerHTML = svg;
  };
})();
