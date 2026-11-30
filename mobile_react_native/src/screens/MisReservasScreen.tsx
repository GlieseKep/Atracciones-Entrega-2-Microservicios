import { memo, useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listarMisReservas } from '../api/reservas';
import { useSesion } from '../auth/AuthContext';
import { BadgeEstado } from '../components/BadgeEstado';
import { DialogoCancelar } from '../components/DialogoCancelar';
import { Aviso, BandaError, Cargando } from '../components/Estados';
import { Enlace } from '../components/Formulario';
import { PedirSesion } from '../components/PedirSesion';
import { SONDEO_MS } from '../config';
import { usePaginado } from '../hooks/usePaginado';
import { useSondeo } from '../hooks/useSondeo';
import type { PropsPantalla } from '../navigation/rutas';
import { colores, radio } from '../theme';
import type { Reserva } from '../types';
import { describirBoletos } from '../utils/boletos';
import { formatoDinero } from '../utils/dinero';
import { formatoFecha } from '../utils/fechas';
import { cancelacion } from '../utils/reservas';

/** Cada reserva le cuesta varias consultas al servidor: páginas cortas. */
const POR_PAGINA = 20;
const pedir = (pagina: number, signal: AbortSignal) => listarMisReservas(pagina, POR_PAGINA, signal);

export default function MisReservasScreen({ navigation }: PropsPantalla<'MisReservas'>) {
  const { estado, usuario } = useSesion();
  if (estado === 'cargando') return <Cargando texto="Cargando…" />;
  if (estado !== 'activa' || !usuario) {
    return <PedirSesion mensaje="Inicia sesión para ver tus reservas." onEntrar={() => navigation.navigate('Login')} />;
  }
  // La clave descarta la lista si cambia el usuario.
  return <Lista key={usuario.id} usuarioId={usuario.id} onAbrir={(id) => navigation.navigate('Voucher', { id })} onExplorar={() => navigation.popTo('Catalogo')} />;
}

function Lista({ usuarioId, onAbrir, onExplorar }: { usuarioId: string; onAbrir: (id: string) => void; onExplorar: () => void }) {
  const insets = useSafeAreaInsets();
  const lista = usePaginado(pedir);
  const [cancelando, setCancelando] = useState<Reserva | null>(null);
  useSondeo(lista.sondear, SONDEO_MS);

  const { aplicar, sondear, refrescar } = lista;
  const hayMas = lista.paginas > 0 && lista.paginas < lista.totalPaginas;
  const abrir = useCallback((r: Reserva) => onAbrir(r.id), [onAbrir]);

  const vacio =
    lista.ocupado === 'inicial' ? (
      <Cargando texto="Cargando tus reservas…" />
    ) : lista.ocupado ? undefined : lista.error ? (
      <Aviso mensaje={lista.error} onReintentar={lista.reintentar} />
    ) : (
      <View style={styles.vacio}>
        <Aviso mensaje={hayMas ? 'No hay reservas en esta página.' : 'Todavía no tienes reservas.'} onReintentar={lista.reintentar} />
        {hayMas ? null : <Enlace texto="Explorar experiencias" onPress={onExplorar} />}
      </View>
    );

  return (
    <View style={styles.pantalla}>
      <FlatList
        data={lista.items}
        keyExtractor={(r, i) => r.id || `sin-id-${i}`}
        renderItem={({ item }) => <Tarjeta reserva={item} permiso={cancelacion(item)} onAbrir={abrir} onCancelar={setCancelando} />}
        contentContainerStyle={[styles.lista, { paddingBottom: insets.bottom + 12 }]}
        refreshControl={<RefreshControl refreshing={lista.ocupado === 'refrescar'} onRefresh={refrescar} colors={[colores.marca]} tintColor={colores.marca} />}
        ListHeaderComponent={lista.error && lista.items.length > 0 ? <BandaError mensaje={lista.error} onReintentar={refrescar} /> : undefined}
        ListEmptyComponent={vacio}
        ListFooterComponent={
          lista.ocupado === 'mas' ? <ActivityIndicator color={colores.marca} style={styles.pie} /> : hayMas ? <Enlace texto="Cargar más" onPress={lista.cargarMas} /> : undefined
        }
        onEndReached={lista.error ? undefined : lista.cargarMas}
        onEndReachedThreshold={0.5}
      />
      {cancelando ? (
        <DialogoCancelar key={cancelando.id} reserva={cancelando} usuarioId={usuarioId} onCerrar={() => setCancelando(null)} onCancelada={aplicar} onRechazada={sondear} />
      ) : null}
    </View>
  );
}

interface TarjetaProps {
  reserva: Reserva;
  permiso: ReturnType<typeof cancelacion>;
  onAbrir: (r: Reserva) => void;
  onCancelar: (r: Reserva) => void;
}

/** El sondeo crea objetos nuevos: solo se vuelve a pintar si cambió algo. `permiso` cambia con el paso del tiempo. */
const Tarjeta = memo(
  function Tarjeta({ reserva: r, permiso, onAbrir, onCancelar }: TarjetaProps) {
    return (
      <View style={styles.tarjeta}>
        <Pressable onPress={() => onAbrir(r)} disabled={!r.id} accessibilityRole="button" accessibilityLabel={`Ver reserva ${r.codigo}`} style={({ pressed }) => [styles.cuerpo, pressed && styles.presionado]}>
          <BadgeEstado estado={r.estado} />
          <Text style={styles.nombre}>{r.atraccionNombre ?? 'Experiencia'}</Text>
          <Text style={styles.texto}>
            {formatoFecha(r.fecha)} · {r.hora}
          </Text>
          <Text style={styles.suave}>{describirBoletos(r.boletos)}</Text>
          <View style={styles.fila}>
            <Text style={styles.codigo}>{r.codigo}</Text>
            {r.total !== null ? <Text style={styles.codigo}>{formatoDinero(r.total, r.moneda)}</Text> : null}
          </View>
        </Pressable>
        {permiso === 'si' ? <Enlace texto="Cancelar reserva" onPress={() => onCancelar(r)} /> : null}
        {permiso === 'tarde' ? <Text style={styles.nota}>Ya no se puede cancelar: faltan menos de 24 horas.</Text> : null}
      </View>
    );
  },
  (a, b) => a.permiso === b.permiso && a.onAbrir === b.onAbrir && a.onCancelar === b.onCancelar && JSON.stringify(a.reserva) === JSON.stringify(b.reserva),
);

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  lista: { flexGrow: 1, paddingTop: 12 },
  vacio: { flex: 1, paddingBottom: 32 },
  tarjeta: { marginHorizontal: 12, marginBottom: 12, borderWidth: 1, borderColor: colores.linea, borderRadius: radio.medio, backgroundColor: colores.blanco },
  cuerpo: { padding: 14, gap: 5 },
  presionado: { opacity: 0.7 },
  nombre: { color: colores.texto, fontSize: 17, fontWeight: '700' },
  texto: { color: colores.texto, fontSize: 15 },
  suave: { color: colores.textoSuave, fontSize: 14 },
  fila: { flexDirection: 'row', justifyContent: 'space-between' },
  codigo: { color: colores.texto, fontSize: 15, fontWeight: '700' },
  nota: { paddingHorizontal: 14, paddingBottom: 12, color: colores.textoSuave, fontSize: 13 },
  pie: { minHeight: 56 },
});
