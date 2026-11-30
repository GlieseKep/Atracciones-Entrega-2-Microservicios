import { useCallback } from 'react';
import { buscarAtracciones } from '../api/catalogo';
import { usePaginado } from './usePaginado';

/** Catálogo con búsqueda y categoría. */
export function useCatalogo(texto: string, categoriaId: string | null) {
  return usePaginado(
    useCallback((pagina: number, signal: AbortSignal) => buscarAtracciones({ texto, categoriaId: categoriaId ?? undefined, pagina }, signal), [texto, categoriaId]),
  );
}
