import { useCallback, useEffect, useRef, useState } from 'react';
import { mensajeDeError } from '../api/errors';
import type { Pagina } from '../types';

type Operacion = 'inicial' | 'refrescar' | 'mas' | 'silenciosa';

interface Estado<T> {
  items: T[];
  total: number;
  totalPaginas: number;
  /** Páginas ya cargadas; 0 = todavía nada. */
  paginas: number;
  /** Operación visible en curso. */
  ocupado: Exclude<Operacion, 'silenciosa'> | null;
  error: string | null;
}

/** Si se crea un elemento entre dos páginas, el mismo puede venir en ambas. */
function sinRepetidos<T extends { id: string }>(items: T[]): T[] {
  const vistos = new Set<string>();
  return items.filter((x) => {
    if (!x.id) return true;
    if (vistos.has(x.id)) return false;
    vistos.add(x.id);
    return true;
  });
}

/**
 * Lista paginada. Refrescar y sondear releen todas las páginas cargadas. Cada operación visible cancela la anterior y
 * aumenta la versión, así una respuesta lenta no pisa a una más nueva. Un fallo nunca borra lo que ya se muestra.
 * `pedir` debe ser estable (`useCallback`): si cambia, se empieza de cero; con `null` no consulta.
 */
export function usePaginado<T extends { id: string }>(pedir: ((pagina: number, signal: AbortSignal) => Promise<Pagina<T>>) | null) {
  const [estado, setEstado] = useState<Estado<T>>(() => vacio<T>());
  const actual = useRef<Estado<T>>(estado);
  const version = useRef(0);
  const enCurso = useRef<{ operacion: Operacion; control: AbortController } | null>(null);

  const guardar = useCallback((cambio: Partial<Estado<T>>) => {
    actual.current = { ...actual.current, ...cambio };
    setEstado(actual.current);
  }, []);

  const ejecutar = useCallback(
    async (operacion: Operacion) => {
      if (!pedir) return;
      const previa = enCurso.current;
      // El sondeo cede ante cualquier otra operación, y "cargar más" ante todo menos el sondeo.
      if (previa && (operacion === 'silenciosa' || (operacion === 'mas' && previa.operacion !== 'silenciosa'))) return;
      const { paginas, totalPaginas } = actual.current;
      if (operacion === 'mas' && (paginas === 0 || paginas >= totalPaginas)) return;

      previa?.control.abort();
      const v = ++version.current;
      const control = new AbortController();
      enCurso.current = { operacion, control };
      if (operacion !== 'silenciosa') guardar({ ocupado: operacion, error: null });

      try {
        const hasta = operacion === 'mas' ? paginas + 1 : Math.max(1, paginas);
        const primera = await pedir(1, control.signal);
        const ultima = Math.min(hasta, Math.max(1, primera.totalPaginas));
        const resto = await Promise.all(Array.from({ length: ultima - 1 }, (_, i) => pedir(i + 2, control.signal)));
        if (v !== version.current) return;
        guardar({
          items: sinRepetidos([primera, ...resto].flatMap((p) => p.items)),
          total: primera.total,
          totalPaginas: primera.totalPaginas,
          paginas: ultima,
          ocupado: null,
          error: null,
        });
      } catch (e) {
        if (v !== version.current) return;
        if (operacion !== 'silenciosa') guardar({ ocupado: null, error: mensajeDeError(e) });
      } finally {
        if (v === version.current) enCurso.current = null;
        control.abort(); // si falló una página, no se espera al resto
      }
    },
    [pedir, guardar],
  );

  useEffect(() => {
    guardar(vacio<T>());
    void ejecutar('inicial');
    return () => {
      version.current++;
      enCurso.current?.control.abort();
      enCurso.current = null;
    };
  }, [ejecutar, guardar]);

  /** Pinta lo que devolvió una mutación y relee. Lo que se estaba leyendo traería el estado anterior: se descarta. */
  const aplicar = useCallback(
    (item: T) => {
      guardar({ items: actual.current.items.map((x) => (x.id === item.id ? item : x)) });
      version.current++;
      enCurso.current?.control.abort();
      enCurso.current = null;
      guardar({ ocupado: null });
      void ejecutar('silenciosa');
    },
    [ejecutar, guardar],
  );

  return {
    ...estado,
    aplicar,
    reintentar: useCallback(() => void ejecutar('inicial'), [ejecutar]),
    refrescar: useCallback(() => void ejecutar('refrescar'), [ejecutar]),
    cargarMas: useCallback(() => void ejecutar('mas'), [ejecutar]),
    sondear: useCallback(() => void ejecutar('silenciosa'), [ejecutar]),
  };
}

function vacio<T>(): Estado<T> {
  return { items: [], total: 0, totalPaginas: 1, paginas: 0, ocupado: 'inicial', error: null };
}
