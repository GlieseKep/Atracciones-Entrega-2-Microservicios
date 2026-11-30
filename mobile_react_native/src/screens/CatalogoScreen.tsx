import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listarCategorias } from '../api/catalogo';
import { Aviso, BandaError, Cargando } from '../components/Estados';
import { TarjetaAtraccion } from '../components/TarjetaAtraccion';
import { SONDEO_MS } from '../config';
import { useCatalogo } from '../hooks/useCatalogo';
import { useSondeo } from '../hooks/useSondeo';
import type { PropsPantalla } from '../navigation/rutas';
import { colores, radio } from '../theme';
import type { Atraccion, Categoria } from '../types';

const ESPERA_BUSQUEDA_MS = 400;
/** Un texto demasiado largo responde 400. */
const MAX_BUSQUEDA = 80;

/** Categorías de la API. Si no cargan, el catálogo sigue funcionando sin filtro y se reintenta en el siguiente sondeo. */
function useCategorias() {
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const ocupado = useRef(false);
  const cargar = useCallback(async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    try {
      setCategorias((await listarCategorias()).filter((c) => c.id !== ''));
    } catch {
      // Se conserva lo último mostrado.
    } finally {
      ocupado.current = false;
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);
  return { categorias, cargar };
}

export default function CatalogoScreen({ navigation }: PropsPantalla<'Catalogo'>) {
  const insets = useSafeAreaInsets();
  const [escrito, setEscrito] = useState('');
  const [texto, setTexto] = useState('');
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const { categorias, cargar: cargarCategorias } = useCategorias();
  const catalogo = useCatalogo(texto, categoriaId);
  const { refrescar, sondear, reintentar } = catalogo;

  useEffect(() => {
    const id = setTimeout(() => setTexto(escrito.trim()), ESPERA_BUSQUEDA_MS);
    return () => clearTimeout(id);
  }, [escrito]);

  const sinCategorias = categorias.length === 0;
  useSondeo(
    useCallback(() => {
      sondear();
      if (sinCategorias) void cargarCategorias();
    }, [sondear, sinCategorias, cargarCategorias]),
    SONDEO_MS,
  );

  const alRefrescar = useCallback(() => {
    refrescar();
    void cargarCategorias();
  }, [refrescar, cargarCategorias]);

  const alReintentar = useCallback(() => {
    reintentar();
    if (sinCategorias) void cargarCategorias();
  }, [reintentar, sinCategorias, cargarCategorias]);

  const abrir = useCallback((a: Atraccion) => navigation.navigate('Detalle', { id: a.id, nombre: a.nombre }), [navigation]);

  const hayItems = catalogo.items.length > 0;
  const filtrando = texto !== '' || categoriaId !== null;

  // Sin datos, el indicador ocupa la pantalla; el aviso solo sale cuando ya se sabe el resultado.
  const vacio =
    catalogo.ocupado === 'inicial' ? (
      <Cargando texto="Cargando experiencias…" />
    ) : catalogo.ocupado === 'refrescar' ? undefined : (
      <Aviso
        mensaje={catalogo.error ?? (filtrando ? 'No hay servicios disponibles para esta búsqueda.' : 'No hay servicios disponibles en este momento.')}
        onReintentar={alReintentar}
      />
    );

  return (
    <View style={styles.pantalla}>
      <View style={styles.filtros}>
        <TextInput
          value={escrito}
          onChangeText={setEscrito}
          placeholder="Busca un destino o experiencia"
          placeholderTextColor={colores.textoSuave}
          accessibilityLabel="Buscar experiencias"
          maxLength={MAX_BUSQUEDA}
          returnKeyType="search"
          onSubmitEditing={() => setTexto(escrito.trim())}
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={styles.buscador}
        />
        {!sinCategorias ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
            <Chip texto="Todas" activo={categoriaId === null} onPress={() => setCategoriaId(null)} />
            {categorias.map((c) => (
              <Chip key={c.id} texto={c.nombre} activo={categoriaId === c.id} onPress={() => setCategoriaId(c.id)} />
            ))}
          </ScrollView>
        ) : null}
      </View>

      <FlatList
        data={catalogo.items}
        keyExtractor={(a, i) => a.id || `sin-id-${i}`}
        renderItem={({ item }) => <TarjetaAtraccion atraccion={item} onPress={abrir} />}
        contentContainerStyle={[styles.lista, { paddingBottom: insets.bottom + 12 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl refreshing={catalogo.ocupado === 'refrescar'} onRefresh={alRefrescar} colors={[colores.marca]} tintColor={colores.marca} />
        }
        ListHeaderComponent={
          hayItems ? (
            <>
              {catalogo.error ? <BandaError mensaje={catalogo.error} onReintentar={alRefrescar} /> : null}
              <Text style={styles.total}>
                {catalogo.total} {catalogo.total === 1 ? 'experiencia' : 'experiencias'}
              </Text>
            </>
          ) : undefined
        }
        ListEmptyComponent={vacio}
        ListFooterComponent={
          catalogo.ocupado === 'mas' ? (
            <ActivityIndicator color={colores.marca} style={styles.pie} />
          ) : hayItems && catalogo.paginas < catalogo.totalPaginas ? (
            <Pressable onPress={catalogo.cargarMas} accessibilityRole="button" style={styles.pie}>
              <Text style={styles.enlace}>Cargar más</Text>
            </Pressable>
          ) : undefined
        }
        // Tras un error no se insiste solo: queda el botón "Cargar más".
        onEndReached={catalogo.error ? undefined : catalogo.cargarMas}
        onEndReachedThreshold={0.5}
      />
    </View>
  );
}

function Chip({ texto, activo, onPress }: { texto: string; activo: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: activo }}
      style={[styles.chip, activo && styles.chipActivo]}
    >
      <Text style={[styles.chipTexto, activo && styles.chipTextoActivo]}>{texto}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  filtros: { paddingVertical: 10, gap: 10, backgroundColor: colores.blanco, borderBottomWidth: 1, borderBottomColor: colores.linea },
  buscador: {
    marginHorizontal: 12,
    minHeight: 46,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: colores.linea,
    borderRadius: radio.pastilla,
    color: colores.texto,
    fontSize: 16,
  },
  chips: { paddingHorizontal: 12, gap: 8 },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 16, borderRadius: radio.pastilla, borderWidth: 1, borderColor: colores.linea },
  chipActivo: { backgroundColor: colores.marca, borderColor: colores.marca },
  chipTexto: { color: colores.texto, fontWeight: '600' },
  chipTextoActivo: { color: colores.blanco },
  lista: { flexGrow: 1 },
  total: { margin: 12, color: colores.textoSuave },
  pie: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  enlace: { color: colores.marca, fontWeight: '700' },
});
