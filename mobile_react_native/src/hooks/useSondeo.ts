import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * Llama a `consultar` cada `intervaloMs` solo con la pantalla visible y la app en primer plano. Al volver a ella (desde
 * otra pantalla o desde segundo plano) consulta de inmediato. No llama al montar: la primera carga es de la pantalla.
 */
export function useSondeo(consultar: () => void, intervaloMs: number): void {
  const enfocada = useIsFocused();
  const ultima = useRef(consultar);
  const primeraVez = useRef(true);

  useEffect(() => {
    ultima.current = consultar;
  }, [consultar]);

  useEffect(() => {
    if (!enfocada) return;
    let id: ReturnType<typeof setInterval> | undefined;
    const detener = () => {
      clearInterval(id);
      id = undefined;
    };
    const iniciar = () => {
      detener();
      id = setInterval(() => ultima.current(), intervaloMs);
    };

    if (primeraVez.current) primeraVez.current = false;
    else ultima.current();
    // Al montar, `currentState` puede ser 'unknown': solo se espera si de verdad está en segundo plano.
    if (AppState.currentState !== 'background') iniciar();

    const suscripcion = AppState.addEventListener('change', (estado) => {
      if (estado !== 'active') detener();
      else if (id === undefined) {
        ultima.current();
        iniciar();
      }
    });
    return () => {
      detener();
      suscripcion.remove();
    };
  }, [enfocada, intervaloMs]);
}
