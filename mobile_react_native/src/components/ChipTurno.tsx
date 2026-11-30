import { memo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colores, radio } from '../theme';
import type { Turno } from '../types';
import { agotado, turnoNoDisponible } from '../utils/boletos';

interface Props {
  turno: Turno;
  cantidad: number;
  elegido: boolean;
  onElegir: (turno: Turno) => void;
}

function textoCupos(t: Turno, cantidad: number): string | null {
  if (agotado(t)) return 'Agotado';
  if (t.cupos === null) return null;
  const cupos = `${t.cupos} ${t.cupos === 1 ? 'cupo' : 'cupos'}`;
  return t.cupos < cantidad ? `Solo ${cupos}` : t.estado === 'ULTIMOS_CUPOS' ? `¡Últimos ${cupos}!` : cupos;
}

/** Un turno del día con sus cupos en vivo. Deshabilitado si está agotado o no alcanzan los cupos. */
export const ChipTurno = memo(function ChipTurno({ turno: t, cantidad, elegido, onElegir }: Props) {
  const bloqueado = turnoNoDisponible(t, cantidad);
  const cupos = textoCupos(t, cantidad);
  return (
    <Pressable
      onPress={() => onElegir(t)}
      disabled={bloqueado}
      accessibilityRole="radio"
      accessibilityState={{ checked: elegido, disabled: bloqueado }}
      accessibilityLabel={[t.hora, cupos].filter(Boolean).join(', ')}
      style={[styles.chip, elegido && styles.elegido, bloqueado && (elegido ? styles.perdido : styles.bloqueado)]}
    >
      <Text style={styles.hora}>{t.hora}</Text>
      {cupos ? <Text style={[styles.cupos, (bloqueado || t.estado === 'ULTIMOS_CUPOS') && styles.alerta]}>{cupos}</Text> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  chip: { minWidth: '47%', flexGrow: 1, minHeight: 56, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: colores.linea, borderRadius: radio.medio, backgroundColor: colores.blanco },
  elegido: { borderColor: colores.marca, borderWidth: 2, backgroundColor: colores.fondoRosa },
  bloqueado: { opacity: 0.5 },
  perdido: { borderColor: colores.peligro, backgroundColor: colores.fondoError },
  hora: { color: colores.texto, fontSize: 16, fontWeight: '700' },
  cupos: { color: colores.textoSuave, fontSize: 13 },
  alerta: { color: colores.peligro, fontWeight: '600' },
});
