import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { obtenerAtraccion, obtenerTurnos } from '../api/catalogo';
import { useSesion } from '../auth/AuthContext';
import { ChipTurno } from '../components/ChipTurno';
import { Contador } from '../components/Contador';
import { Aviso, BandaError, Cargando } from '../components/Estados';
import { Foto } from '../components/Foto';
import { SelectorFecha } from '../components/SelectorFecha';
import { SONDEO_MS, SONDEO_TURNOS_MS } from '../config';
import { useConsulta } from '../hooks/useConsulta';
import { useSondeo } from '../hooks/useSondeo';
import type { PropsPantalla } from '../navigation/rutas';
import { colores, radio } from '../theme';
import type { AtraccionDetalle, Boletos, Turno } from '../types';
import { agotado, BOLETOS_INICIALES, lineasDe, MAX_BOLETOS, soloLineas, totalBoletos, totalEstimado, turnoNoDisponible } from '../utils/boletos';
import { formatoDinero, formatoPrecio } from '../utils/dinero';

export default function DetalleScreen({ route, navigation }: PropsPantalla<'Detalle'>) {
  const { id } = route.params;
  const insets = useSafeAreaInsets();
  const { estado: sesion } = useSesion();
  const [fecha, setFecha] = useState<string | null>(null);
  const [contados, setContados] = useState<Boletos>(BOLETOS_INICIALES);
  const [elegido, setElegido] = useState<Turno | null>(null);

  const ficha = useConsulta(useCallback((signal: AbortSignal) => obtenerAtraccion(id, signal), [id]));
  const pedirTurnos = useCallback((signal: AbortSignal) => obtenerTurnos(id, fecha ?? '', signal), [id, fecha]);
  const turnos = useConsulta(fecha ? pedirTurnos : null);
  useSondeo(ficha.sondear, SONDEO_MS);
  useSondeo(turnos.sondear, SONDEO_TURNOS_MS);

  const { refrescar: refrescarFicha } = ficha;
  const { refrescar: refrescarTurnos } = turnos;
  const refrescar = useCallback(() => {
    refrescarFicha();
    refrescarTurnos();
  }, [refrescarFicha, refrescarTurnos]);

  const cambiarFecha = useCallback(
    (nueva: string) => {
      if (nueva === fecha) return;
      setFecha(nueva);
      setElegido(null);
    },
    [fecha],
  );

  const a = ficha.datos;
  if (!a) {
    return (
      <View style={styles.pantalla}>
        {ficha.cargando ? (
          <Cargando texto="Cargando la experiencia…" />
        ) : (
          <Aviso mensaje={ficha.error ?? 'No se pudo cargar la experiencia.'} onReintentar={ficha.reintentar} />
        )}
      </View>
    );
  }

  // Si el sondeo trae la ficha sin alguna tarifa, sus boletos dejan de contar junto con su contador.
  const lineas = lineasDe(a.tarifas);
  const boletos = soloLineas(contados, lineas);
  const cantidad = totalBoletos(boletos);
  // Cupos en vivo del turno elegido. `undefined`: ya no está en la lista que envió el servidor.
  const vivo = elegido && turnos.datos ? turnos.datos.find((t) => t.slotId === elegido.slotId) : null;
  const perdido = elegido !== null && turnos.datos !== null && (!vivo || turnoNoDisponible(vivo, cantidad));
  const avisoTurno = !perdido
    ? null
    : !vivo
      ? 'El horario elegido ya no está disponible. Elige otro horario.'
      : agotado(vivo)
        ? 'El horario elegido se agotó. Elige otro horario.'
        : 'El horario elegido ya no tiene cupos suficientes. Elige otro horario o reduce los boletos.';

  // El tope sigue al turno elegido; sin turno, al que más cupos tenga ese día.
  const cupos = elegido ? (vivo ? vivo.cupos : elegido.cupos) : maximoCupos(turnos.datos);
  const tope = cupos ?? MAX_BOLETOS;
  const total = totalEstimado(boletos, a.tarifas);
  const listo = fecha !== null && vivo != null && !perdido;

  const reservar = () => {
    if (!fecha || !vivo || perdido) return;
    const destino = { atraccionId: a.id, nombre: a.nombre, tarifas: a.tarifas, fecha, slotId: vivo.slotId, hora: vivo.hora, boletos };
    if (sesion === 'activa') navigation.navigate('Confirmacion', destino);
    else navigation.navigate('Login', { destino });
  };

  return (
    <View style={styles.pantalla}>
      <ScrollView
        contentContainerStyle={styles.contenido}
        refreshControl={<RefreshControl refreshing={ficha.refrescando || turnos.refrescando} onRefresh={refrescar} colors={[colores.marca]} tintColor={colores.marca} />}
      >
        <Galeria fotos={a.fotos} />
        {ficha.error ? <BandaError mensaje={ficha.error} onReintentar={refrescarFicha} /> : null}
        <Encabezado a={a} />

        <Seccion titulo="Fecha">
          <SelectorFecha valor={fecha} onCambio={cambiarFecha} />
        </Seccion>

        <Seccion titulo={lineas.length > 1 ? 'Boletos' : 'Entradas'}>
          {lineas.map((l) => (
            <Contador
              key={l.tipo}
              nombre={l.nombre}
              detalle={[l.ayuda, formatoPrecio(a.tarifas[l.tipo], a.tarifas.moneda)].filter(Boolean).join(' · ')}
              valor={boletos[l.tipo]}
              minimo={l.tipo === 'adult' ? 1 : 0}
              puedeSumar={cantidad < tope}
              onCambio={(n) => setContados((b) => ({ ...b, [l.tipo]: n }))}
            />
          ))}
        </Seccion>

        <Seccion titulo="Horario">
          {!fecha ? (
            <Text style={styles.suave}>Elige una fecha para ver los horarios.</Text>
          ) : turnos.datos === null ? (
            turnos.error ? <BandaError mensaje={turnos.error} onReintentar={turnos.reintentar} /> : <ActivityIndicator color={colores.marca} style={styles.espera} />
          ) : (
            <>
              {turnos.error ? <BandaError mensaje={turnos.error} onReintentar={refrescarTurnos} /> : null}
              {turnos.datos.length === 0 ? (
                <Text style={styles.suave}>No hay horarios para esta fecha. Prueba con otro día.</Text>
              ) : (
                <View style={styles.chips} accessibilityRole="radiogroup">
                  {turnos.datos.map((t, i) => (
                    <ChipTurno key={t.slotId || `sin-id-${i}`} turno={t} cantidad={cantidad} elegido={elegido?.slotId === t.slotId} onElegir={setElegido} />
                  ))}
                </View>
              )}
              {avisoTurno ? (
                <Text style={styles.alerta} accessibilityLiveRegion="assertive">
                  {avisoTurno}
                </Text>
              ) : null}
              <Text style={styles.nota}>Hora de Ecuador continental.</Text>
            </>
          )}
        </Seccion>

        <Informacion a={a} />
      </ScrollView>

      <View style={[styles.barra, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.flex}>
          <Text style={styles.nota}>Total estimado</Text>
          <Text style={styles.total}>{total === null ? 'Precio no disponible' : total === 0 ? 'Gratis' : formatoDinero(total, a.tarifas.moneda)}</Text>
        </View>
        <Pressable
          onPress={reservar}
          disabled={!listo}
          accessibilityRole="button"
          accessibilityState={{ disabled: !listo }}
          style={({ pressed }) => [styles.boton, (!listo || pressed) && styles.apagado]}
        >
          <Text style={styles.botonTexto}>Reservar</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Máximo de cupos entre los turnos; `null` si no hay turnos o alguno no informa los suyos. */
function maximoCupos(turnos: Turno[] | null): number | null {
  if (!turnos) return null;
  let max = 0;
  for (const t of turnos) {
    if (t.cupos === null) return null;
    max = Math.max(max, t.cupos);
  }
  // Todo agotado o sin turnos: no limita los contadores, que se pueden preparar para otro día.
  return max > 0 ? max : null;
}

function Galeria({ fotos }: { fotos: string[] }) {
  const { width } = useWindowDimensions();
  const [actual, setActual] = useState(0);
  if (fotos.length <= 1) return <Foto uri={fotos[0]} alto={230} />;
  // Si el sondeo trae menos fotos, el punto activo no puede quedar fuera de la lista.
  const activo = Math.min(actual, fotos.length - 1);
  return (
    <View>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setActual(Math.round(e.nativeEvent.contentOffset.x / width))}
      >
        {fotos.map((uri) => (
          <View key={uri} style={{ width }}>
            <Foto uri={uri} alto={230} />
          </View>
        ))}
      </ScrollView>
      <View style={styles.puntos} pointerEvents="none" accessibilityLabel={`Foto ${activo + 1} de ${fotos.length}`}>
        {fotos.map((uri, i) => (
          <View key={uri} style={[styles.punto, i === activo && styles.puntoActivo]} />
        ))}
      </View>
    </View>
  );
}

function Encabezado({ a }: { a: AtraccionDetalle }) {
  const lugar = [a.ciudad, a.duracion].filter(Boolean).join(' · ');
  return (
    <View style={styles.seccion}>
      <Text style={styles.nombre} accessibilityRole="header">
        {a.nombre}
      </Text>
      {lugar ? <Text style={styles.suave}>{lugar}</Text> : null}
      {a.calificacion !== null ? (
        <Text style={styles.suave}>
          ★ {a.calificacion.toFixed(1)} / 10 ({a.opiniones})
        </Text>
      ) : null}
      <Text style={styles.precio}>
        {formatoPrecio(a.tarifas.adult, a.tarifas.moneda)}
        {a.tarifas.adult !== null ? <Text style={styles.suave}> por adulto</Text> : null}
      </Text>
      {a.descripcion ? <Text style={styles.parrafo}>{a.descripcion}</Text> : null}
    </View>
  );
}

/** Secciones informativas: las que la API no trae no se muestran. */
function Informacion({ a }: { a: AtraccionDetalle }) {
  const { direccion, indicaciones, mapsUrl } = a.puntoEncuentro;
  const url = mapsUrl && /^https?:\/\//i.test(mapsUrl) ? mapsUrl : null;
  return (
    <>
      {a.incluye.length > 0 ? <Lista titulo="Incluye" items={a.incluye} /> : null}
      {a.noIncluye.length > 0 ? <Lista titulo="No incluye" items={a.noIncluye} /> : null}
      {a.itinerario.length > 0 ? (
        <Seccion titulo="Itinerario">
          {a.itinerario.map((p, i) => (
            <View key={i}>
              <Text style={styles.fuerte}>{[p.hora, p.titulo].filter(Boolean).join(' · ')}</Text>
              {p.descripcion ? <Text style={styles.suave}>{p.descripcion}</Text> : null}
            </View>
          ))}
        </Seccion>
      ) : null}
      {direccion || indicaciones || url ? (
        <Seccion titulo="Punto de encuentro">
          {direccion ? <Text style={styles.parrafo}>{direccion}</Text> : null}
          {indicaciones ? <Text style={styles.suave}>{indicaciones}</Text> : null}
          {url ? (
            <Pressable onPress={() => void Linking.openURL(url).catch(() => undefined)} accessibilityRole="link" style={styles.enlace}>
              <Text style={styles.enlaceTexto}>Ver en el mapa</Text>
            </Pressable>
          ) : null}
        </Seccion>
      ) : null}
      {a.idiomas.length > 0 ? (
        <Seccion titulo="Idiomas del guía">
          <Text style={styles.parrafo}>{a.idiomas.join(', ')}</Text>
        </Seccion>
      ) : null}
      {a.politicaCancelacion ? (
        <Seccion titulo="Cancelación">
          <Text style={styles.parrafo}>{a.politicaCancelacion}</Text>
        </Seccion>
      ) : null}
      {a.proveedor ? (
        <Seccion titulo="Operador">
          <Text style={styles.parrafo}>{a.proveedor}</Text>
        </Seccion>
      ) : null}
    </>
  );
}

function Lista({ titulo, items }: { titulo: string; items: string[] }) {
  return (
    <Seccion titulo={titulo}>
      {items.map((x, i) => (
        <Text key={i} style={styles.parrafo}>
          • {x}
        </Text>
      ))}
    </Seccion>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={styles.seccion}>
      <Text style={styles.titulo} accessibilityRole="header">
        {titulo}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  flex: { flex: 1 },
  contenido: { paddingBottom: 24 },
  puntos: { position: 'absolute', left: 0, right: 0, bottom: 10, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  punto: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.55)' },
  puntoActivo: { backgroundColor: colores.blanco, transform: [{ scale: 1.25 }] },
  seccion: { paddingHorizontal: 16, paddingTop: 18, gap: 8 },
  nombre: { color: colores.texto, fontSize: 24, fontWeight: '800' },
  titulo: { color: colores.texto, fontSize: 18, fontWeight: '700' },
  precio: { color: colores.texto, fontSize: 20, fontWeight: '800' },
  parrafo: { color: colores.texto, fontSize: 15, lineHeight: 22 },
  fuerte: { color: colores.texto, fontSize: 15, fontWeight: '700' },
  suave: { color: colores.textoSuave, fontSize: 15, fontWeight: '400' },
  nota: { color: colores.textoSuave, fontSize: 13 },
  alerta: { color: colores.peligro, fontWeight: '600', padding: 12, borderRadius: radio.medio, backgroundColor: colores.fondoError },
  espera: { padding: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  enlace: { minHeight: 44, justifyContent: 'center' },
  enlaceTexto: { color: colores.marca, fontWeight: '700' },
  barra: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colores.blanco, borderTopWidth: 1, borderTopColor: colores.linea },
  total: { color: colores.texto, fontSize: 18, fontWeight: '800' },
  boton: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 28, borderRadius: radio.pastilla, backgroundColor: colores.marca },
  apagado: { opacity: 0.45 },
  botonTexto: { color: colores.blanco, fontSize: 16, fontWeight: '700' },
});
