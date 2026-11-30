import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { cancelarReserva } from '../api/reservas';
import { useMutacionIdempotente } from '../hooks/useMutacionIdempotente';
import { colores, radio } from '../theme';
import type { Reserva } from '../types';
import { formatoDinero } from '../utils/dinero';
import { formatoFecha } from '../utils/fechas';
import { Boton, Campo, Enlace, Mensaje } from './Formulario';

const MAX_MOTIVO = 255;

interface Props {
  reserva: Reserva;
  usuarioId: string;
  onCerrar: () => void;
  onCancelada: (reserva: Reserva) => void;
  /** El servidor rechazó la cancelación: lo que se muestra puede estar desactualizado. */
  onRechazada: () => void;
}

/** Pide el motivo, cancela y muestra el reembolso que devolvió el servidor. */
export function DialogoCancelar({ reserva, usuarioId, onCerrar, onCancelada, onRechazada }: Props) {
  const [motivo, setMotivo] = useState('');
  const [revisar, setRevisar] = useState(false);
  const [hecha, setHecha] = useState<Reserva | null>(null);
  const { id } = reserva;
  const mutar = useCallback((m: string, clave: string) => cancelarReserva(id, m, clave), [id]);
  const { enviar, enviando, error, incierto } = useMutacionIdempotente(`cancelar:${usuarioId}:${id}`, mutar);

  const errorMotivo = motivo.trim() === '' ? 'Indica el motivo.' : null;

  const confirmar = async () => {
    setRevisar(true);
    if (errorMotivo) return;
    const r = await enviar(motivo.trim());
    if (!r) return;
    setHecha(r);
    onCancelada(r);
  };

  // Mientras se envía no se cierra. Al cerrar tras un fallo se relee: pudo cancelarse o haber cambiado de estado.
  const cerrar = () => {
    if (enviando) return;
    if (!hecha && error) onRechazada();
    onCerrar();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={cerrar}>
      <KeyboardAvoidingView behavior="padding" style={styles.fondo}>
        <ScrollView style={styles.caja} contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          {hecha ? (
            <>
              <Text style={styles.titulo}>Reserva cancelada</Text>
              {hecha.montoReembolsado !== null && hecha.montoReembolsado > 0 ? (
                <>
                  <Text style={styles.texto}>Reembolso: {formatoDinero(hecha.montoReembolsado, hecha.moneda)}</Text>
                  {hecha.reembolsoId ? <Text style={styles.texto}>Código: {hecha.reembolsoId}</Text> : null}
                </>
              ) : null}
              {hecha.mensaje ? <Text style={styles.suave}>{hecha.mensaje}</Text> : null}
              <Boton texto="Entendido" onPress={cerrar} />
            </>
          ) : (
            <>
              <Text style={styles.titulo}>Cancelar reserva</Text>
              <Text style={styles.texto}>
                {reserva.atraccionNombre ?? reserva.codigo} · {formatoFecha(reserva.fecha)} · {reserva.hora}
              </Text>
              <Text style={styles.suave}>Esta acción no se puede deshacer: se libera tu lugar en el horario.</Text>
              <Campo
                etiqueta="Motivo de la cancelación"
                value={motivo}
                onChangeText={setMotivo}
                error={revisar ? errorMotivo : null}
                editable={!enviando && !incierto}
                maxLength={MAX_MOTIVO}
                multiline
              />
              {error ? <Mensaje texto={incierto ? `${error.message} Reintenta: no se cancelará dos veces.` : error.message} /> : null}
              <Boton texto={incierto ? 'Reintentar' : 'Confirmar cancelación'} onPress={() => void confirmar()} ocupado={enviando} />
              <View style={enviando && styles.oculto}>
                <Enlace texto={error ? 'Cerrar' : 'Mantener reserva'} onPress={cerrar} deshabilitado={enviando} />
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(42, 27, 29, 0.55)' },
  caja: { flexGrow: 0, borderRadius: radio.medio, backgroundColor: colores.fondo },
  contenido: { padding: 20, gap: 12 },
  titulo: { color: colores.texto, fontSize: 20, fontWeight: '800' },
  texto: { color: colores.texto, fontSize: 16 },
  suave: { color: colores.textoSuave, fontSize: 14 },
  oculto: { opacity: 0 },
});
