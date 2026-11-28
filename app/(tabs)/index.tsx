import { useState, useRef, useCallback } from "react";

import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  AppState,
  Alert,
} from "react-native";

import { useFocusEffect } from "expo-router";

import Slider from "@react-native-community/slider";

import {
  obtenerEstado,
  moverVehiculo as enviarMovimiento,
  detenerVehiculo as enviarDetencion,
  paradaEmergencia as enviarEmergencia,
  type Direccion,
  type EstadoRobot,
} from "../../services/robot";

// ========================================
// CONFIGURACION
// ========================================

const INTERVALO_COMANDOS = 200;
const VELOCIDAD_MAXIMA = 50;

const estados: Record<Direccion, string> = {
  stop: "Detenido",
  forward: "Avanzando",
  backward: "Retrocediendo",
  left: "Girando a la izquierda",
  right: "Girando a la derecha",
};

export default function VehiculoScreen() {
  const [velocidad, setVelocidad] = useState(30);

  const [direccion, setDireccion] = useState<Direccion>("stop");

  const [conectado, setConectado] = useState(false);

  const [emergencia, setEmergencia] = useState(false);

  const [mensaje, setMensaje] = useState("Comprobando conexión...");

  // ========================================
  // REFERENCIAS
  // ========================================

  const velocidadRef = useRef(30);

  const direccionRef = useRef<Direccion>("stop");

  const conectadoRef = useRef(false);

  const emergenciaRef = useRef(false);

  const ocupadoRef = useRef(false);

  const activoRef = useRef(false);

  const generacionRef = useRef(0);

  const peticionRef = useRef<Promise<void> | null>(null);

  const intervaloRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ========================================
  // ACTUALIZAR ESTADO
  // ========================================

  const actualizarEstado = useCallback((estado: EstadoRobot) => {
    conectadoRef.current = estado.conectado;
    emergenciaRef.current = estado.emergencia;

    if (!activoRef.current) return;

    setConectado(estado.conectado);
    setEmergencia(estado.emergencia);
    setDireccion(estado.direccion);

    setMensaje(
      estado.emergencia
        ? "Parada de emergencia activada"
        : "Comunicación establecida",
    );
  }, []);

  // ========================================
  // ERROR DE COMUNICACION
  // ========================================

  const errorComunicacion = useCallback(() => {
    conectadoRef.current = false;
    direccionRef.current = "stop";

    generacionRef.current++;

    if (intervaloRef.current) {
      clearInterval(intervaloRef.current);
      intervaloRef.current = null;
    }

    if (activoRef.current) {
      setConectado(false);
      setDireccion("stop");

      setMensaje("Conexión perdida. Parada no confirmada.");
    }
  }, []);

  // ========================================
  // DETENER ENVIO PERIODICO
  // ========================================

  const cancelarMovimiento = useCallback(() => {
    generacionRef.current++;

    direccionRef.current = "stop";

    if (intervaloRef.current) {
      clearInterval(intervaloRef.current);
      intervaloRef.current = null;
    }
  }, []);

  // ========================================
  // COMPROBAR CONEXION
  // ========================================

  const comprobarConexion = useCallback(async () => {
    if (ocupadoRef.current) return;

    ocupadoRef.current = true;

    const generacion = generacionRef.current;

    try {
      const estado = await obtenerEstado();

      if (activoRef.current && generacion === generacionRef.current) {
        actualizarEstado(estado);
      }
    } catch {
      if (generacion === generacionRef.current) {
        errorComunicacion();
      }
    } finally {
      ocupadoRef.current = false;
    }
  }, [actualizarEstado, errorComunicacion]);

  // ========================================
  // ENVIAR MOVIMIENTO AL ESP32
  // ========================================

  const transmitirMovimiento = useCallback(() => {
    if (
      ocupadoRef.current ||
      peticionRef.current ||
      !activoRef.current ||
      !conectadoRef.current ||
      emergenciaRef.current ||
      direccionRef.current === "stop"
    ) {
      return;
    }

    const generacion = generacionRef.current;

    const movimiento = direccionRef.current;

    const potencia = velocidadRef.current;

    ocupadoRef.current = true;

    const peticion = (async () => {
      try {
        const estado = await enviarMovimiento(movimiento, potencia);

        if (generacion === generacionRef.current) {
          actualizarEstado(estado);

          if (estado.emergencia) {
            cancelarMovimiento();
          }
        }
      } catch {
        if (generacion === generacionRef.current) {
          errorComunicacion();
        }
      } finally {
        ocupadoRef.current = false;
        peticionRef.current = null;
      }
    })();

    peticionRef.current = peticion;
  }, [actualizarEstado, cancelarMovimiento, errorComunicacion]);

  // ========================================
  // INICIAR MOVIMIENTO
  // ========================================

  const moverVehiculo = (movimiento: Direccion) => {
    if (
      !conectadoRef.current ||
      emergenciaRef.current ||
      ocupadoRef.current ||
      !activoRef.current ||
      direccionRef.current !== "stop" ||
      velocidadRef.current === 0
    ) {
      return;
    }

    cancelarMovimiento();

    direccionRef.current = movimiento;

    transmitirMovimiento();

    intervaloRef.current = setInterval(
      transmitirMovimiento,
      INTERVALO_COMANDOS,
    );
  };

  // ========================================
  // DETENER VEHICULO
  // ========================================

  const detenerVehiculo = useCallback(async () => {
    cancelarMovimiento();

    const generacion = generacionRef.current;

    if (activoRef.current) {
      setMensaje("Deteniendo vehículo...");
    }

    // Esperar un comando de movimiento pendiente
    // antes de enviar STOP.

    if (peticionRef.current) {
      await peticionRef.current;
    }

    if (generacion !== generacionRef.current) {
      return;
    }

    ocupadoRef.current = true;

    try {
      const estado = await enviarDetencion();

      if (generacion === generacionRef.current) {
        actualizarEstado(estado);
      }
    } catch {
      if (generacion === generacionRef.current) {
        errorComunicacion();
      }
    } finally {
      ocupadoRef.current = false;
    }
  }, [cancelarMovimiento, actualizarEstado, errorComunicacion]);

  // ========================================
  // PARADA DE EMERGENCIA
  // ========================================

  const paradaEmergencia = async () => {
    cancelarMovimiento();

    emergenciaRef.current = true;

    setEmergencia(true);
    setVelocidad(0);

    velocidadRef.current = 0;

    setMensaje("Enviando parada de emergencia...");

    ocupadoRef.current = true;

    try {
      const estado = await enviarEmergencia();

      actualizarEstado(estado);
    } catch {
      errorComunicacion();

      Alert.alert(
        "Parada no confirmada",
        "No se pudo confirmar la emergencia. " +
          "Desconecta físicamente la alimentación " +
          "de los motores si continúan en movimiento.",
      );
    } finally {
      ocupadoRef.current = false;
    }
  };

  // ========================================
  // CAMBIAR VELOCIDAD
  // ========================================

  const cambiarVelocidad = (valor: number) => {
    velocidadRef.current = valor;

    setVelocidad(valor);

    if (valor === 0 && direccionRef.current !== "stop") {
      void detenerVehiculo();
    }
  };

  // ========================================
  // SEGURIDAD Y CICLO DE VIDA
  // ========================================

  useFocusEffect(
    useCallback(() => {
      activoRef.current = true;

      void detenerVehiculo();

      const monitor = setInterval(() => {
        if (direccionRef.current === "stop") {
          void comprobarConexion();
        }
      }, 2000);

      const suscripcion = AppState.addEventListener("change", (estado) => {
        if (estado !== "active") {
          activoRef.current = false;

          void detenerVehiculo();
        } else {
          activoRef.current = true;

          void comprobarConexion();
        }
      });

      return () => {
        activoRef.current = false;

        clearInterval(monitor);

        suscripcion.remove();

        void detenerVehiculo();
      };
    }, [comprobarConexion, detenerVehiculo]),
  );

  // ========================================
  // BOTONES DE DIRECCION
  // ========================================

  const controlesDeshabilitados = !conectado || emergencia || velocidad === 0;

  const botonDireccion = (
    simbolo: string,
    etiqueta: string,
    movimiento: Direccion,
  ) => (
    <Pressable
      style={({ pressed }) => [
        styles.directionButton,
        pressed && styles.buttonPressed,
        controlesDeshabilitados && styles.disabledButton,
      ]}
      disabled={controlesDeshabilitados}
      onPressIn={() => moverVehiculo(movimiento)}
      onPressOut={() => {
        void detenerVehiculo();
      }}
    >
      <Text style={styles.arrow}>{simbolo}</Text>

      <Text style={styles.buttonLabel}>{etiqueta}</Text>
    </Pressable>
  );

  // ========================================
  // INTERFAZ
  // ========================================

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      scrollEnabled={direccion === "stop"}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>RobotArm Control</Text>

          <Text style={styles.subtitle}>Control manual</Text>
        </View>

        <View
          style={[styles.connectionBadge, conectado && styles.connectedBadge]}
        >
          <Text
            style={[styles.connectionText, conectado && styles.connectedText]}
          >
            {conectado ? "Conectado" : "Desconectado"}
          </Text>
        </View>
      </View>

      {/* ESTADO DEL VEHICULO */}

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Estado del vehículo</Text>

        <Text
          style={[
            styles.status,
            conectado && direccion !== "stop" && styles.activeStatus,
            emergencia && styles.emergencyStatus,
          ]}
        >
          {emergencia
            ? "Emergencia"
            : !conectado
              ? "Sin confirmación"
              : estados[direccion]}
        </Text>

        <Text style={styles.message}>{mensaje}</Text>
      </View>

      {/* VELOCIDAD */}

      <View style={styles.card}>
        <View style={styles.speedHeader}>
          <Text style={styles.cardTitle}>Velocidad</Text>

          <Text style={styles.speedValue}>{velocidad}%</Text>
        </View>

        <Slider
          style={styles.slider}
          minimumValue={0}
          maximumValue={VELOCIDAD_MAXIMA}
          step={5}
          value={velocidad}
          onValueChange={cambiarVelocidad}
          disabled={emergencia}
          minimumTrackTintColor="#0284C7"
          maximumTrackTintColor="#CBD5E1"
          thumbTintColor="#0284C7"
        />

        <View style={styles.speedHeader}>
          <Text style={styles.subtitle}>0%</Text>

          <Text style={styles.subtitle}>50%</Text>
        </View>

        <Text style={styles.message}>Límite provisional de pruebas</Text>
      </View>

      {/* CONTROL DE DIRECCION */}

      <View style={styles.card}>
        <Text style={styles.directionTitle}>Control de dirección</Text>

        <View style={styles.controls}>
          <View style={styles.controlRow}>
            {botonDireccion("↑", "Avanzar", "forward")}
          </View>

          <View style={styles.controlRow}>
            {botonDireccion("←", "Izquierda", "left")}

            <Pressable
              style={styles.stopButton}
              onPress={() => {
                void detenerVehiculo();
              }}
            >
              <Text style={styles.arrow}>■</Text>

              <Text style={styles.buttonLabel}>STOP</Text>
            </Pressable>

            {botonDireccion("→", "Derecha", "right")}
          </View>

          <View style={styles.controlRow}>
            {botonDireccion("↓", "Retroceder", "backward")}
          </View>
        </View>
      </View>

      {/* EMERGENCIA */}

      <Pressable style={styles.emergencyButton} onPress={paradaEmergencia}>
        <Text style={styles.emergencyText}>PARADA DE EMERGENCIA</Text>
      </Pressable>

      {emergencia && (
        <Text style={styles.emergencyNote}>
          Para restablecer el robot, ingresa en la pestaña Ajustes.
        </Text>
      )}

      <Text style={styles.footer}>Control físico · ESP32 · Wi-Fi</Text>
    </ScrollView>
  );
}

// ========================================
// ESTILOS
// ========================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F1F5F9",
  },

  content: {
    padding: 16,
    gap: 16,
    paddingBottom: 30,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },

  title: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#0F172A",
  },

  subtitle: {
    fontSize: 13,
    color: "#64748B",
  },

  connectionBadge: {
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },

  connectedBadge: {
    backgroundColor: "#DCFCE7",
  },

  connectionText: {
    color: "#B91C1C",
    fontSize: 11,
    fontWeight: "600",
  },

  connectedText: {
    color: "#15803D",
  },

  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    elevation: 2,
  },

  cardLabel: {
    color: "#64748B",
    fontSize: 13,
  },

  cardTitle: {
    color: "#0F172A",
    fontSize: 16,
    fontWeight: "600",
  },

  status: {
    color: "#64748B",
    fontSize: 22,
    fontWeight: "bold",
    marginTop: 8,
  },

  activeStatus: {
    color: "#0284C7",
  },

  emergencyStatus: {
    color: "#DC2626",
  },

  message: {
    color: "#64748B",
    fontSize: 12,
    marginTop: 8,
  },

  speedHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  speedValue: {
    color: "#0284C7",
    fontSize: 26,
    fontWeight: "bold",
  },

  slider: {
    width: "100%",
    height: 40,
    marginVertical: 8,
  },

  directionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#0F172A",
    textAlign: "center",
    marginBottom: 16,
  },

  controls: {
    alignItems: "center",
    gap: 10,
  },

  controlRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
  },

  directionButton: {
    width: 80,
    height: 80,
    backgroundColor: "#0F172A",
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },

  buttonPressed: {
    backgroundColor: "#0284C7",
  },

  disabledButton: {
    opacity: 0.4,
  },

  stopButton: {
    width: 80,
    height: 80,
    backgroundColor: "#DC2626",
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
  },

  arrow: {
    fontSize: 32,
    color: "#FFFFFF",
    fontWeight: "bold",
  },

  buttonLabel: {
    fontSize: 11,
    color: "#FFFFFF",
    fontWeight: "600",
  },

  emergencyButton: {
    backgroundColor: "#B91C1C",
    padding: 18,
    borderRadius: 12,
    alignItems: "center",
  },

  emergencyText: {
    color: "#FFFFFF",
    fontWeight: "bold",
    fontSize: 14,
  },

  emergencyNote: {
    color: "#B91C1C",
    fontSize: 13,
    textAlign: "center",
  },

  footer: {
    textAlign: "center",
    color: "#94A3B8",
    fontSize: 12,
  },
});
