import { usePreventRemove } from '@react-navigation/native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { obtenerTurnos } from '../api/catalogo';
import { errorDeCampo, type ApiError } from '../api/errors';
import { listarMetodosPago } from '../api/pagos';
import { crearReserva } from '../api/reservas';
import { useSesion } from '../auth/AuthContext';
import { BandaError } from '../components/Estados';
import { Boton, Campo, Enlace, Mensaje, Opciones, PantallaFormulario } from '../components/Formulario';
import { SONDEO_TURNOS_MS } from '../config';
import { useConsulta } from '../hooks/useConsulta';
import { useMutacionIdempotente } from '../hooks/useMutacionIdempotente';
import { useSondeo } from '../hooks/useSondeo';
import type { PropsPantalla } from '../navigation/rutas';
import { colores, radio } from '../theme';
import type { NuevaReserva, TipoDocumento, Usuario } from '../types';
import { agotado, describirBoletos, lineasDe, totalBoletos, totalEstimado, turnoNoDisponible } from '../utils/boletos';
import { formatoDinero } from '../utils/dinero';
import { formatoFecha } from '../utils/fechas';
import { esCedula, errorCorreo, errorDocumentoTitular, errorNombreCompleto, errorTarjeta, errorTelefonoTitular, telefonoNormal } from '../utils/validacion';

const DOCUMENTOS: { valor: TipoDocumento; texto: string }[] = [
  { valor: 'CEDULA', texto: 'Cédula' },
  { valor: 'PASAPORTE', texto: 'Pasaporte' },
  { valor: 'RUC', texto: 'RUC' },
];

/** Las que acepta ms-payment. */
const MARCAS = ['VISA', 'MASTERCARD', 'AMEX'].map((m) => ({ valor: m, texto: m }));

/** El turno ya no sirve: hay que elegir otro en la ficha. */
const CODIGOS_TURNO = new Set(['OUT_OF_STOCK', 'SLOT_TIME_MISMATCH', 'SLOT_MISMATCH', 'SLOT_NOT_FOUND', 'DATE_IN_PAST', 'DATE_BLOCKED']);

const titularDe = (u: Usuario | null) => ({
  nombre: u ? `${u.nombre} ${u.apellido}`.trim() : '',
  correo: u?.correo ?? '',
  telefono: u?.telefono ?? '',
  tipo: (u?.documento && !esCedula(u.documento) ? 'PASAPORTE' : 'CEDULA') as TipoDocumento,
  documento: u?.documento ?? '',
});

const TARJETA_VACIA = { marca: 'VISA', titular: '', ultimos4: '', mes: '', anio: '' };

export default function ConfirmacionScreen({ route, navigation }: PropsPantalla<'Confirmacion'>) {
  const seleccion = route.params;
  const { estado: sesion, usuario } = useSesion();
  const [titular, setTitular] = useState(() => titularDe(usuario));
  const [metodo, setMetodo] = useState<string | null>(null);
  const [tarjeta, setTarjeta] = useState(() => ({ ...TARJETA_VACIA, titular: titularDe(usuario).nombre }));
  const [revisar, setRevisar] = useState(false);
  const [hecha, setHecha] = useState<string | null>(null);

  const metodos = useConsulta(listarMetodosPago);
  const turnos = useConsulta(useCallback((signal: AbortSignal) => obtenerTurnos(seleccion.atraccionId, seleccion.fecha, signal), [seleccion.atraccionId, seleccion.fecha]));
  useSondeo(turnos.sondear, SONDEO_TURNOS_MS);

  const compra = useMutacionIdempotente(`reserva:${usuario?.id ?? ''}`, crearReserva);
  const { enviando, error, incierto } = compra;

  // Mientras se envía no se puede salir; con resultado incierto se pide confirmación.
  usePreventRemove(enviando || incierto, ({ data }) => {
    if (enviando) return;
    Alert.alert('Tu reserva puede haberse registrado', 'Aún no sabemos si se completó. Si sales, revísala en Mis Reservas antes de comprar de nuevo.', [
      { text: 'Quedarme', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  // Se navega cuando el bloqueo de salida ya se levantó. Al reemplazar, "atrás" no permite reenviar.
  useEffect(() => {
    if (hecha && !enviando) navigation.replace('Voucher', { id: hecha });
  }, [hecha, enviando, navigation]);

  const lineas = lineasDe(seleccion.tarifas);
  const total = totalEstimado(seleccion.boletos, seleccion.tarifas);
  const elegido = metodos.datos?.find((m) => m.codigo === metodo) ?? null;
  const conTarjeta = elegido?.requiereDatos === true;

  const errores = {
    nombre: errorNombreCompleto(titular.nombre),
    correo: errorCorreo(titular.correo),
    telefono: errorTelefonoTitular(titular.telefono),
    documento: errorDocumentoTitular(titular.tipo, titular.documento),
  };
  const erroresTarjeta = errorTarjeta(tarjeta);
  const datosValidos = !Object.values(errores).some(Boolean) && elegido !== null && (!conTarjeta || !Object.values(erroresTarjeta).some(Boolean));

  const bloqueado = enviando || incierto || hecha !== null;

  // Con un intento incierto no se juzga el turno: los cupos que faltan pueden ser los de esta misma reserva.
  const vivo = turnos.datos?.find((t) => t.slotId === seleccion.slotId);
  const perdido = !bloqueado && turnos.datos !== null && (!vivo || turnoNoDisponible(vivo, totalBoletos(seleccion.boletos)));
  const errorTurno = error !== null && CODIGOS_TURNO.has(error.code ?? '');

  const pagar = async () => {
    setRevisar(true);
    if (hecha || !datosValidos || !elegido || perdido || total === 0) return;
    const body: NuevaReserva = {
      attraction_id: seleccion.atraccionId,
      slot_id: seleccion.slotId,
      date: seleccion.fecha,
      time: seleccion.hora,
      adult_count: seleccion.boletos.adult,
      child_count: seleccion.boletos.child,
      senior_count: seleccion.boletos.senior,
      infant_count: seleccion.boletos.infant,
      customer: {
        full_name: titular.nombre.trim().replace(/\s+/g, ' '),
        email: titular.correo.trim().toLowerCase(),
        phone: telefonoNormal(titular.telefono),
        document_type: titular.tipo,
        document_id: titular.documento.trim().toUpperCase(),
      },
      payment_method: { method: elegido.codigo },
      ...(conTarjeta
        ? { tarjeta: { marca: tarjeta.marca, ultimos4: tarjeta.ultimos4, titular: tarjeta.titular.trim(), mes: Number(tarjeta.mes), anio: Number(tarjeta.anio), pais: 'EC' } }
        : {}),
    };
    const reserva = await compra.enviar(body);
    if (reserva) setHecha(reserva.id);
  };

  const elegirOtro = () => navigation.goBack();
  const entrar = () => navigation.replace('Login', { destino: seleccion });

  if (sesion !== 'activa' && !bloqueado) {
    return (
      <PantallaFormulario>
        <Mensaje texto="Tu sesión terminó. Inicia sesión para continuar con la reserva." tono="info" />
        <Boton texto="Iniciar sesión" onPress={entrar} />
      </PantallaFormulario>
    );
  }

  const campo = (nombre: string, local: string | null) => (revisar ? local : null) ?? (error ? (errorDeCampo(error, nombre) ?? null) : null);

  return (
    <PantallaFormulario>
      <View style={styles.resumen}>
        <Text style={styles.nombre}>{seleccion.nombre}</Text>
        <Text style={styles.texto}>
          {formatoFecha(seleccion.fecha)} · {seleccion.hora}
        </Text>
        <Text style={styles.texto}>{describirBoletos(seleccion.boletos, lineas)}</Text>
        {lineas
          .filter((l) => seleccion.boletos[l.tipo] > 0)
          .map((l) => {
            const tarifa = seleccion.tarifas[l.tipo];
            return (
              <View key={l.tipo} style={styles.fila}>
                <Text style={styles.suave}>
                  {l.nombre} × {seleccion.boletos[l.tipo]}
                </Text>
                <Text style={styles.suave}>
                  {tarifa === null ? 'Precio no disponible' : tarifa === 0 ? 'Gratis' : formatoDinero(tarifa * seleccion.boletos[l.tipo], seleccion.tarifas.moneda)}
                </Text>
              </View>
            );
          })}
        <View style={styles.fila}>
          <Text style={styles.total}>Total estimado</Text>
          <Text style={styles.total}>{total === null ? 'Precio no disponible' : total === 0 ? 'Gratis' : formatoDinero(total, seleccion.tarifas.moneda)}</Text>
        </View>
      </View>

      <Text style={styles.titulo}>Titular</Text>
      <Text style={styles.suave}>Presentará este documento junto con el código QR.</Text>
      <Campo etiqueta="Nombre completo" value={titular.nombre} onChangeText={(v) => setTitular((t) => ({ ...t, nombre: v }))} error={campo('customer.full_name', errores.nombre)} editable={!bloqueado} autoCapitalize="words" autoComplete="name" maxLength={120} />
      <Campo etiqueta="Correo electrónico" value={titular.correo} onChangeText={(v) => setTitular((t) => ({ ...t, correo: v }))} error={campo('customer.email', errores.correo)} editable={!bloqueado} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={160} />
      <Campo etiqueta="Teléfono" value={titular.telefono} onChangeText={(v) => setTitular((t) => ({ ...t, telefono: v }))} error={campo('customer.phone', errores.telefono)} editable={!bloqueado} keyboardType="phone-pad" autoComplete="tel" placeholder="0991234567 o +593991234567" maxLength={20} />
      <Opciones etiqueta="Tipo de documento" opciones={DOCUMENTOS} valor={titular.tipo} onCambio={(v) => setTitular((t) => ({ ...t, tipo: v }))} deshabilitado={bloqueado} />
      <Campo etiqueta="Número de documento" value={titular.documento} onChangeText={(v) => setTitular((t) => ({ ...t, documento: v }))} error={campo('customer.document_id', errores.documento)} editable={!bloqueado} autoCapitalize="characters" autoCorrect={false} maxLength={13} />

      <Text style={styles.titulo}>Pago</Text>
      {metodos.datos === null ? (
        metodos.error ? <BandaError mensaje={metodos.error} onReintentar={metodos.reintentar} /> : <ActivityIndicator color={colores.marca} />
      ) : metodos.datos.length === 0 ? (
        <BandaError mensaje="No hay métodos de pago disponibles." onReintentar={metodos.reintentar} />
      ) : (
        <Opciones etiqueta="Método de pago" opciones={metodos.datos.map((m) => ({ valor: m.codigo, texto: m.nombre }))} valor={metodo} onCambio={setMetodo} error={revisar && !elegido ? 'Elige un método de pago.' : null} deshabilitado={bloqueado} />
      )}
      {conTarjeta ? (
        <>
          <Opciones etiqueta="Marca" opciones={MARCAS} valor={tarjeta.marca} onCambio={(v) => setTarjeta((t) => ({ ...t, marca: v }))} deshabilitado={bloqueado} />
          <Campo etiqueta="Titular de la tarjeta" value={tarjeta.titular} onChangeText={(v) => setTarjeta((t) => ({ ...t, titular: v }))} error={campo('tarjeta.titular', erroresTarjeta.titular)} editable={!bloqueado} autoCapitalize="words" maxLength={120} />
          <Campo etiqueta="Últimos 4 dígitos" value={tarjeta.ultimos4} onChangeText={(v) => setTarjeta((t) => ({ ...t, ultimos4: v.replace(/\D/g, '') }))} error={campo('tarjeta.ultimos4', erroresTarjeta.ultimos4)} editable={!bloqueado} keyboardType="number-pad" autoComplete="off" maxLength={4} />
          <Campo etiqueta="Mes de vencimiento (MM)" value={tarjeta.mes} onChangeText={(v) => setTarjeta((t) => ({ ...t, mes: v.replace(/\D/g, '') }))} error={campo('tarjeta.mes', erroresTarjeta.mes)} editable={!bloqueado} keyboardType="number-pad" autoComplete="off" maxLength={2} />
          <Campo etiqueta="Año de vencimiento (AAAA)" value={tarjeta.anio} onChangeText={(v) => setTarjeta((t) => ({ ...t, anio: v.replace(/\D/g, '') }))} error={campo('tarjeta.anio', erroresTarjeta.anio)} editable={!bloqueado} keyboardType="number-pad" autoComplete="off" maxLength={4} />
          <Text style={styles.suave}>Nunca pedimos el número completo ni el código de seguridad.</Text>
        </>
      ) : null}

      {error ? <Mensaje texto={textoError(error, incierto)} /> : null}
      {perdido && !errorTurno ? <Mensaje texto={vivo && !agotado(vivo) ? 'El horario ya no tiene cupos suficientes.' : 'El horario se agotó o ya no está disponible.'} /> : null}
      {total === 0 ? <Mensaje texto="Esta combinación no tiene costo y no se puede pagar desde la app." /> : null}
      {revisar && !datosValidos && !bloqueado ? <Mensaje texto="Revisa los datos marcados." /> : null}

      {perdido || errorTurno ? (
        <Boton texto="Elegir otro horario" onPress={elegirOtro} />
      ) : error?.status === 401 ? (
        <Boton texto="Iniciar sesión" onPress={entrar} />
      ) : (
        <Boton texto={incierto ? 'Reintentar' : 'Confirmar y pagar'} onPress={() => void pagar()} ocupado={enviando || hecha !== null} deshabilitado={total === 0} />
      )}
      {enviando ? <Text style={styles.centrado}>Procesando tu reserva. No cierres la app.</Text> : null}
      {incierto && !enviando ? <Enlace texto="Modificar los datos" onPress={() => confirmarCambio(compra.descartar)} /> : null}
    </PantallaFormulario>
  );
}

function textoError(error: ApiError, incierto: boolean): string {
  if (error.code === 'IDEMPOTENCY_CONFLICT') return 'Este intento ya se envió con otros datos. Revisa Mis Reservas antes de comprar de nuevo.';
  return incierto ? `${error.message} Reintenta: no se duplicará tu reserva.` : error.message;
}

/** Con otros datos la clave es otra: si el primer intento se completó, habría dos reservas. */
function confirmarCambio(seguir: () => void): void {
  Alert.alert('¿Modificar los datos?', 'El intento anterior puede haberse completado. Si cambias los datos podrías terminar con dos reservas.', [
    { text: 'No modificar', style: 'cancel' },
    { text: 'Modificar', style: 'destructive', onPress: seguir },
  ]);
}

const styles = StyleSheet.create({
  resumen: { padding: 16, gap: 6, borderWidth: 1, borderColor: colores.linea, borderRadius: radio.medio, backgroundColor: colores.blanco },
  nombre: { color: colores.texto, fontSize: 18, fontWeight: '800' },
  titulo: { marginTop: 8, color: colores.texto, fontSize: 18, fontWeight: '700' },
  texto: { color: colores.texto, fontSize: 15 },
  suave: { color: colores.textoSuave, fontSize: 14 },
  centrado: { color: colores.textoSuave, textAlign: 'center' },
  fila: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  total: { color: colores.texto, fontSize: 16, fontWeight: '800' },
});
