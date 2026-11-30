import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { obtenerEstado, restaurar, suscribir, type EstadoSesion } from './sesion';

const Contexto = createContext<EstadoSesion>(obtenerEstado());

export function AuthProvider({ children }: { children: ReactNode }) {
  const estado = useSyncExternalStore(suscribir, obtenerEstado);
  useEffect(() => {
    void restaurar();
  }, []);
  return <Contexto.Provider value={estado}>{children}</Contexto.Provider>;
}

export const useSesion = (): EstadoSesion => useContext(Contexto);
