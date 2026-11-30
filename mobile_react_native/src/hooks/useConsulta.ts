import { useCallback, useEffect, useRef, useState } from 'react';
import { mensajeDeError } from '../api/errors';

type Pedir<T> = (signal: AbortSignal) => Promise<T>;
type Operacion = 'inicial' | 'refrescar' | 'silenciosa';

interface Estado<T> {
  /** Consulta a la que pertenecen los datos: al cambiarla, los anteriores dejan de mostrarse en el mismo render. */
  de: Pedir<T> | null;
  datos: T | null;
  ocupado: 'inicial' | 'refrescar' | null;
  error: string | null;
}

/**
 * Lectura con refresco silencioso. `pedir` debe ser estable (`useCallback`): si cambia, se empieza de cero; con `null` no
 * consulta. Una respuesta vieja nunca pisa a una nueva y un fallo no borra lo mostrado.
 */
export function useConsulta<T>(pedir: Pedir<T> | null) {
  const [estado, setEstado] = useState<Estado<T>>({ de: null, datos: null, ocupado: null, error: null });
  const version = useRef(0);
  const enCurso = useRef<AbortController | null>(null);

  const ejecutar = useCallback(
    async (operacion: Operacion) => {
      if (!pedir || (operacion === 'silenciosa' && enCurso.current)) return;
      enCurso.current?.abort();
      const v = ++version.current;
      const control = new AbortController();
      enCurso.current = control;
      if (operacion !== 'silenciosa') {
        setEstado((e) => ({ de: pedir, datos: e.de === pedir ? e.datos : null, ocupado: operacion, error: null }));
      }
      try {
        const datos = await pedir(control.signal);
        if (v === version.current) setEstado({ de: pedir, datos, ocupado: null, error: null });
      } catch (e) {
        if (v !== version.current || operacion === 'silenciosa') return;
        const error = mensajeDeError(e);
        setEstado((previo) => ({ ...previo, ocupado: null, error }));
      } finally {
        if (v === version.current) enCurso.current = null;
      }
    },
    [pedir],
  );

  useEffect(() => {
    void ejecutar('inicial');
    return () => {
      version.current++;
      enCurso.current?.abort();
      enCurso.current = null;
    };
  }, [ejecutar]);

  /** Pinta lo que devolvió una mutación y relee. Lo que se estaba leyendo traería el estado anterior: se descarta. */
  const aplicar = useCallback(
    (datos: T) => {
      version.current++;
      enCurso.current?.abort();
      enCurso.current = null;
      setEstado({ de: pedir, datos, ocupado: null, error: null });
      void ejecutar('silenciosa');
    },
    [pedir, ejecutar],
  );

  const vigente = estado.de === pedir;
  return {
    datos: vigente ? estado.datos : null,
    error: vigente ? estado.error : null,
    cargando: pedir !== null && (!vigente || estado.ocupado === 'inicial'),
    refrescando: vigente && estado.ocupado === 'refrescar',
    aplicar,
    reintentar: useCallback(() => void ejecutar('inicial'), [ejecutar]),
    refrescar: useCallback(() => void ejecutar('refrescar'), [ejecutar]),
    sondear: useCallback(() => void ejecutar('silenciosa'), [ejecutar]),
  };
}
