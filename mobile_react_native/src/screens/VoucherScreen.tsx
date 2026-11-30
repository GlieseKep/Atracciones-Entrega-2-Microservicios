import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { obtenerReserva } from '../api/reservas';
import { useSesion } from '../auth/AuthContext';
import { BadgeEstado } from '../components/BadgeEstado';
import { DialogoCancelar } from '../components/DialogoCancelar';
import { Aviso, BandaError, Cargando } from '../components/Estados';
import { Boton, Enlace } from '../components/Formulario';
import { PedirSesion } from '../components/PedirSesion';
import { SONDEO_MS, SONDEO_PAGO_MS } from '../config';
import { useConsulta } from '../hooks/useConsulta';
import { useSondeo } from '../hooks/useSondeo';
import type { PropsPantalla } from '../navigation/rutas';
import { colores, radio } from '../theme';
import type { Reserva } from '../types';
import { describirBoletos } from '../utils/boletos';
import { formatoDinero } from '../utils/dinero';
import { formatoFecha } from '../utils/fechas';
import { cancelacion, muestraQr } from '../utils/reservas';

export default function VoucherScreen({ route, navigation }: PropsPantalla<'Voucher'>) {
  const { estado, usuario } = useSesion();
  if (estado === 'cargando') return <Cargando texto="Cargando…" />;
  if (estado !== 'activa' || !usuario) return <PedirSesion mensaje="Inicia sesión para ver tu reserva." onEntrar={() => navigation.navigate('Login')} />;
  return <Voucher key={`${usuario.id}:${route.params.id}`} id={route.params.id} usuarioId={usuario.id} onMisReservas={() => navigation.popTo('MisReservas')} />;
}

/** Reserva con su código QR, releída del servidor: el pago se confirma después y el check-in la cambia. */
function Voucher({ id, usuarioId, onMisReservas }: { id: string; usuarioId: string; onMisReservas: () => void }) {
  const insets = useSafeAreaInsets();
  const reserva = useConsulta(useCallback((signal: AbortSignal) => obtenerReserva(id, signal), [id]));
  const [cancelando, setCancelando] = useState<Reserva | null>(null);
  const r = reserva.datos;
  useSondeo(reserva.sondear, r?.estado === 'PENDING' ? SONDEO_PAGO_MS : SONDEO_MS);

  if (!r) {
    return (
      <View style={styles.pantalla}>
        {reserva.cargando ? <Cargando texto="Cargando tu reserva…" /> : <Aviso mensaje={reserva.error ?? 'No se pudo cargar la reserva.'} onReintentar={reserva.reintentar} />}
      </View>
    );
  }

  const permiso = cancelacion(r);
  return (
    <View style={styles.pantalla}>
      <ScrollView
        contentContainerStyle={[styles.contenido, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<RefreshControl refreshing={reserva.refrescando} onRefresh={reserva.refrescar} colors={[colores.marca]} tintColor={colores.marca} />}
      >
        {reserva.error ? <BandaError mensaje={reserva.error} onReintentar={reserva.refrescar} /> : null}
        <BadgeEstado estado={r.estado} />
        <Text style={styles.nombre}>{r.atraccionNombre ?? 'Tu experiencia'}</Text>

        {muestraQr(r) && r.voucherQr ? (
          <View style={styles.qr}>
            {/* Firmado por el servidor: se codifica tal cual, sin prefijo, o el check-in lo rechaza. */}
            <View accessible accessibilityRole="image" accessibilityLabel={`Código QR de la reserva ${r.codigo}`}>
              <QRCode value={r.voucherQr} size={250} quietZone={14} ecl="M" color="#000000" backgroundColor="#ffffff" />
            </View>
            <Text style={styles.codigo}>{r.codigo}</Text>
            <Text style={styles.centrado}>{r.estado === 'CHECKED_IN' ? 'Ya se registró tu ingreso.' : 'Muéstralo con tu documento en el punto de encuentro.'}</Text>
          </View>
        ) : (
          <Text style={styles.codigo}>{r.codigo}</Text>
        )}

        {r.estado === 'PENDING' ? (
          <View style={styles.pendiente} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colores.marca} />
            <Text style={styles.texto}>Confirmando pago… El código QR aparecerá aquí.</Text>
          </View>
        ) : null}
        {r.estado === 'CANCELLED' ? <Cancelada r={r} /> : null}

        <View style={styles.caja}>
          <Dato nombre="Fecha">{formatoFecha(r.fecha)}</Dato>
          <Dato nombre="Hora">{r.hora}</Dato>
          <Dato nombre="Boletos">{describirBoletos(r.boletos)}</Dato>
          {r.total !== null ? <Dato nombre="Total">{formatoDinero(r.total, r.moneda)}</Dato> : null}
          {r.titular ? <Dato nombre="Titular">{r.titular}</Dato> : null}
          {r.documento ? <Dato nombre="Documento">{r.documento}</Dato> : null}
          {r.puntoEncuentro ? <Dato nombre="Punto de encuentro">{r.puntoEncuentro}</Dato> : null}
          {r.guia ? <Dato nombre="Guía">{r.guia}</Dato> : null}
        </View>

        {permiso === 'si' ? <Boton texto="Cancelar reserva" onPress={() => setCancelando(r)} /> : null}
        {permiso === 'tarde' ? <Text style={styles.suave}>Ya no se puede cancelar: faltan menos de 24 horas para la actividad.</Text> : null}
        <Enlace texto="Ver mis reservas" onPress={onMisReservas} />
      </ScrollView>
      {cancelando ? (
        <DialogoCancelar reserva={cancelando} usuarioId={usuarioId} onCerrar={() => setCancelando(null)} onCancelada={reserva.aplicar} onRechazada={reserva.sondear} />
      ) : null}
    </View>
  );
}

/** Si el pago se rechazó, la API trae un código de reembolso con monto 0: no hubo nada que devolver. */
function Cancelada({ r }: { r: Reserva }) {
  const monto = r.montoReembolsado ?? 0;
  return (
    <View style={styles.caja}>
      {monto > 0 ? (
        <>
          <Dato nombre="Reembolso">{formatoDinero(monto, r.moneda)}</Dato>
          {r.reembolsoId ? <Dato nombre="Código de reembolso">{r.reembolsoId}</Dato> : null}
        </>
      ) : (
        <Text style={styles.texto}>La reserva se canceló sin cobro. Si elegiste tarjeta, el pago pudo ser rechazado.</Text>
      )}
    </View>
  );
}

function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <View>
      <Text style={styles.suave}>{nombre}</Text>
      <Text style={styles.texto}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, gap: 14 },
  nombre: { color: colores.texto, fontSize: 22, fontWeight: '800' },
  qr: { alignItems: 'center', gap: 8, padding: 16, borderWidth: 1, borderColor: colores.linea, borderRadius: radio.medio, backgroundColor: colores.blanco },
  codigo: { color: colores.marca, fontSize: 28, fontWeight: '800', letterSpacing: 1 },
  centrado: { color: colores.textoSuave, fontSize: 14, textAlign: 'center' },
  pendiente: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radio.medio, backgroundColor: colores.fondoRosa },
  caja: { padding: 16, gap: 10, borderWidth: 1, borderColor: colores.linea, borderRadius: radio.medio, backgroundColor: colores.blanco },
  texto: { flexShrink: 1, color: colores.texto, fontSize: 16 },
  suave: { color: colores.textoSuave, fontSize: 13 },
});
