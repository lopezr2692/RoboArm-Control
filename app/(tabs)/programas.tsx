import { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
} from "react-native";

import { useFocusEffect } from "expo-router";
import ReproductorPrograma from "@/components/ReproductorPrograma";

import {
  obtenerProgramas,
  eliminarPrograma,
  renombrarPrograma,
  obtenerMovimientos,
  type Programa,
  type Movimiento,
} from "@/database/database";

export default function ProgramasScreen() {
  const [programas, setProgramas] = useState<Programa[]>([]);
  const [programaReproduccion, setProgramaReproduccion] =
    useState<Programa | null>(null);

  const [movimientosReproduccion, setMovimientosReproduccion] = useState<
    Movimiento[]
  >([]);

  const [cargando, setCargando] = useState(true);

  const [modalVisible, setModalVisible] = useState(false);

  const [seleccionado, setSeleccionado] = useState<Programa | null>(null);

  const [nuevoNombre, setNuevoNombre] = useState("");

  const [procesando, setProcesando] = useState(false);

  // Consultar programas almacenados.
  const cargarProgramas = useCallback(async () => {
    setCargando(true);

    try {
      const registros = await obtenerProgramas();

      setProgramas(registros);

      console.log("Programas encontrados:", registros.length);
    } catch (error) {
      console.error(error);

      Alert.alert("Error", "No se pudieron consultar los programas.");
    } finally {
      setCargando(false);
    }
  }, []);

  // Actualizar al ingresar a la pestaña.
  useFocusEffect(
    useCallback(() => {
      void cargarProgramas();
    }, [cargarProgramas]),
  );

  // Solicitar confirmación antes de eliminar.
  const confirmarEliminacion = (programa: Programa) => {
    Alert.alert(
      "Eliminar programa",
      `¿Deseas eliminar "${programa.nombre}"? Esta acción no se puede deshacer.`,
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              await eliminarPrograma(programa.id);
              await cargarProgramas();
            } catch (error) {
              console.error(error);

              Alert.alert("Error", "No se pudo eliminar el programa.");
            }
          },
        },
      ],
    );
  };

  // Abrir formulario para cambiar nombre.
  const abrirRenombrar = (programa: Programa) => {
    setSeleccionado(programa);
    setNuevoNombre(programa.nombre);
    setModalVisible(true);
  };

  const cerrarModal = () => {
    if (procesando) return;

    setModalVisible(false);
    setSeleccionado(null);
    setNuevoNombre("");
  };

  const guardarNombre = async () => {
    if (!seleccionado || procesando) return;

    const nombre = nuevoNombre.trim();

    if (!nombre) {
      Alert.alert("Nombre requerido", "Ingresa un nombre válido.");
      return;
    }

    setProcesando(true);

    try {
      await renombrarPrograma(seleccionado.id, nombre);

      setModalVisible(false);
      setSeleccionado(null);
      setNuevoNombre("");

      await cargarProgramas();
    } catch (error) {
      console.error(error);

      Alert.alert("Error", "No se pudo cambiar el nombre.");
    } finally {
      setProcesando(false);
    }
  };

  const formatearFecha = (fecha: string) => {
    return new Date(fecha).toLocaleString("es-EC", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatearDuracion = (ms: number) => {
    return `${(ms / 1000).toFixed(2)} s`;
  };

  const abrirReproductor = async (programa: Programa) => {
    try {
      if (programa.formato === "pulsos_v1") {
        setMovimientosReproduccion([]);
        setProgramaReproduccion(programa);
        return;
      }

      if (programa.formato !== "angulos_v1") {
        Alert.alert(
          "Formato incompatible",
          "No se reconoce el formato del programa.",
        );
        return;
      }

      const registros = await obtenerMovimientos(programa.id);

      if (registros.length === 0) {
        Alert.alert("Programa vacío", "No existen movimientos registrados.");
        return;
      }

      setMovimientosReproduccion(registros);
      setProgramaReproduccion(programa);
    } catch (error) {
      console.error(error);

      Alert.alert("Error", "No se pudo recuperar la secuencia.");
    }
  };

  return (
    <View style={styles.container}>
      {/* Encabezado */}
      <View style={styles.header}>
        <Text style={styles.title}>Programas guardados</Text>

        <Text style={styles.subtitle}>Secuencias de movimientos del brazo</Text>
      </View>

      {/* Resumen */}
      <View style={styles.summary}>
        <View>
          <Text style={styles.summaryLabel}>Programas almacenados</Text>

          <Text style={styles.summaryValue}>{programas.length}</Text>
        </View>

        <View style={styles.databaseBadge}>
          <Text style={styles.databaseText}>SQLite local</Text>
        </View>
      </View>

      {cargando ? (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="large" color="#0284C7" />

          <Text style={styles.subtitle}>Consultando programas...</Text>
        </View>
      ) : (
        <FlatList
          data={programas}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          onRefresh={cargarProgramas}
          refreshing={cargando}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No hay programas guardados</Text>

              <Text style={styles.emptyText}>
                Ingresa a la pestaña Brazo y graba tu primera secuencia.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderInfo}>
                  <Text style={styles.programName}>{item.nombre}</Text>

                  <Text style={styles.date}>
                    {formatearFecha(item.fecha_creacion)}
                  </Text>
                </View>

                <View style={styles.idBadge}>
                  <Text style={styles.idText}>#{item.id}</Text>
                </View>
              </View>

              <Text style={styles.date}>
                {item.formato === "pulsos_v1"
                  ? "Control físico · Microsegundos"
                  : item.formato === "angulos_v1"
                    ? "Simulación · Grados"
                    : "Formato incompatible"}
              </Text>

              <View style={styles.metricsRow}>
                <View style={styles.metric}>
                  <Text style={styles.metricLabel}>Duración</Text>

                  <Text style={styles.metricValue}>
                    {formatearDuracion(item.duracion_ms)}
                  </Text>
                </View>

                <View style={styles.metric}>
                  <Text style={styles.metricLabel}>Registros</Text>

                  <Text style={styles.metricValue}>
                    {item.total_movimientos}
                  </Text>
                </View>
              </View>

              <Pressable
                style={styles.playButton}
                onPress={() => abrirReproductor(item)}
              >
                <Text style={styles.playText}>
                  {item.formato === "pulsos_v1"
                    ? "▶ Reproducir en robot"
                    : "▶ Simular programa"}
                </Text>
              </Pressable>

              <View style={styles.actions}>
                <Pressable
                  style={styles.renameButton}
                  onPress={() => abrirRenombrar(item)}
                >
                  <Text style={styles.renameText}>Renombrar</Text>
                </Pressable>

                <Pressable
                  style={styles.deleteButton}
                  onPress={() => confirmarEliminacion(item)}
                >
                  <Text style={styles.deleteText}>Eliminar</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}

      {/* Modal para renombrar */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={cerrarModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Renombrar programa</Text>

            <Text style={styles.subtitle}>Ingresa el nuevo nombre.</Text>

            <TextInput
              style={styles.input}
              value={nuevoNombre}
              onChangeText={setNuevoNombre}
              placeholder="Nombre del programa"
              placeholderTextColor="#94A3B8"
              maxLength={60}
              editable={!procesando}
              autoFocus
            />

            <Pressable
              style={[styles.playButton, procesando && styles.disabled]}
              onPress={guardarNombre}
              disabled={procesando}
            >
              <Text style={styles.playText}>
                {procesando ? "Guardando..." : "Guardar cambios"}
              </Text>
            </Pressable>

            <Pressable
              style={styles.cancelButton}
              onPress={cerrarModal}
              disabled={procesando}
            >
              <Text style={styles.cancelText}>Cancelar</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {programaReproduccion && (
        <ReproductorPrograma
          visible={true}
          programa={programaReproduccion}
          movimientos={movimientosReproduccion}
          onClose={() => {
            setProgramaReproduccion(null);
            setMovimientosReproduccion([]);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F1F5F9",
  },
  header: {
    padding: 16,
    gap: 4,
  },
  title: {
    fontSize: 23,
    fontWeight: "bold",
    color: "#0F172A",
  },
  subtitle: {
    fontSize: 13,
    color: "#64748B",
  },
  summary: {
    backgroundColor: "#0F172A",
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryLabel: {
    color: "#CBD5E1",
    fontSize: 12,
  },
  summaryValue: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "bold",
    marginTop: 4,
  },
  databaseBadge: {
    backgroundColor: "#1E293B",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  databaseText: {
    color: "#38BDF8",
    fontSize: 12,
    fontWeight: "600",
  },
  list: {
    padding: 16,
    paddingTop: 4,
    gap: 12,
    flexGrow: 1,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    gap: 12,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  cardHeaderInfo: {
    flex: 1,
  },
  programName: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#0F172A",
  },
  date: {
    fontSize: 11,
    color: "#64748B",
    marginTop: 4,
  },
  idBadge: {
    backgroundColor: "#E2E8F0",
    borderRadius: 8,
    padding: 8,
  },
  idText: {
    color: "#475569",
    fontWeight: "600",
    fontSize: 12,
  },
  metricsRow: {
    flexDirection: "row",
    gap: 10,
  },
  metric: {
    flex: 1,
    backgroundColor: "#F1F5F9",
    borderRadius: 12,
    padding: 12,
    alignItems: "center",
  },
  metricLabel: {
    fontSize: 12,
    color: "#64748B",
  },
  metricValue: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#0284C7",
    marginTop: 4,
  },
  playButton: {
    backgroundColor: "#0284C7",
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  playText: {
    color: "#FFFFFF",
    fontWeight: "bold",
    fontSize: 14,
  },
  actions: {
    flexDirection: "row",
    gap: 10,
  },
  renameButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    padding: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  renameText: {
    color: "#475569",
    fontWeight: "600",
  },
  deleteButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#FCA5A5",
    padding: 11,
    borderRadius: 10,
    alignItems: "center",
  },
  deleteText: {
    color: "#DC2626",
    fontWeight: "600",
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  emptyTitle: {
    color: "#0F172A",
    fontSize: 17,
    fontWeight: "600",
    textAlign: "center",
  },
  emptyText: {
    color: "#64748B",
    textAlign: "center",
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#0F172A",
  },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 12,
    color: "#0F172A",
    fontSize: 15,
  },
  cancelButton: {
    padding: 12,
    alignItems: "center",
  },
  cancelText: {
    color: "#64748B",
    fontWeight: "600",
  },
  disabled: {
    opacity: 0.5,
  },
});
