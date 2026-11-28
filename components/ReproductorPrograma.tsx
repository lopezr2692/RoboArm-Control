import { useEffect, useRef, useState } from "react";

import {
  View,
  Text,
  Modal,
  Pressable,
  StyleSheet,
  AppState,
  Alert,
} from "react-native";

import {
  type Programa,
  type Movimiento,
  type Angulos,
  type MovimientoPulso,
  obtenerMovimientosPulsos,
} from "@/database/database";

import {
  obtenerEstado,
  cargarPrograma,
  iniciarPrograma,
  pausarPrograma,
  reanudarPrograma,
  detenerPrograma,
  latidoPrograma,
  paradaEmergencia,
  comprobarPosicionInicial,
  INTERVALO_LATIDO_MS,
  type EstadoRobot,
} from "@/services/robot";

type PropsSimulador = {
  visible: boolean;
  programa: Programa;
  movimientos: Movimiento[];
  onClose: () => void;
};

type Estado = "listo" | "reproduciendo" | "pausado" | "finalizado";

const SERVOS: {
  id: keyof Angulos;
  nombre: string;
}[] = [
  { id: "base", nombre: "Base" },
  { id: "hombro", nombre: "Hombro" },
  { id: "codo", nombre: "Codo" },
  { id: "pinza", nombre: "Pinza" },
];

const POSICION_INICIAL: Angulos = {
  base: 90,
  hombro: 90,
  codo: 90,
  pinza: 30,
};

function SimuladorPrograma({
  visible,
  programa,
  movimientos,
  onClose,
}: PropsSimulador) {
  const [estado, setEstado] = useState<Estado>("listo");

  const [angulos, setAngulos] = useState<Angulos>(
    movimientos[0]?.angulos ?? POSICION_INICIAL,
  );

  const [tiempo, setTiempo] = useState(0);
  const [registro, setRegistro] = useState(0);

  const inicioRef = useRef(0);
  const acumuladoRef = useRef(0);
  const indiceRef = useRef(0);

  const duracion = movimientos[movimientos.length - 1]?.tiempo_ms ?? 0;

  const progreso =
    duracion > 0
      ? Math.min(100, (tiempo / duracion) * 100)
      : estado === "finalizado"
        ? 100
        : 0;

  // Reiniciar al seleccionar otro programa.
  useEffect(() => {
    setEstado("listo");
    setTiempo(0);
    setRegistro(0);

    acumuladoRef.current = 0;
    indiceRef.current = 0;

    setAngulos(movimientos[0]?.angulos ?? POSICION_INICIAL);
  }, [programa.id, movimientos, visible]);

  // Ejecutar la secuencia según sus tiempos originales.
  useEffect(() => {
    if (!visible || estado !== "reproduciendo" || movimientos.length === 0) {
      return;
    }

    inicioRef.current = performance.now();

    const intervalo = setInterval(() => {
      const transcurrido = Math.min(
        duracion,
        acumuladoRef.current + performance.now() - inicioRef.current,
      );

      let indice = indiceRef.current;

      while (
        indice + 1 < movimientos.length &&
        movimientos[indice + 1].tiempo_ms <= transcurrido
      ) {
        indice++;
      }

      if (indice !== indiceRef.current) {
        indiceRef.current = indice;

        setAngulos(movimientos[indice].angulos);
        setRegistro(indice);

        console.log("Reproducción:", movimientos[indice]);
      }

      setTiempo(transcurrido);

      if (transcurrido >= duracion) {
        clearInterval(intervalo);

        acumuladoRef.current = duracion;

        setAngulos(movimientos[movimientos.length - 1].angulos);

        setRegistro(movimientos.length - 1);
        setEstado("finalizado");
      }
    }, 20);

    return () => clearInterval(intervalo);
  }, [estado, visible, movimientos, duracion]);

  const reproducir = () => {
    if (movimientos.length === 0) return;

    if (estado === "finalizado") {
      acumuladoRef.current = 0;
      indiceRef.current = 0;

      setTiempo(0);
      setRegistro(0);
      setAngulos(movimientos[0].angulos);
    }

    setEstado("reproduciendo");
  };

  const pausar = () => {
    if (estado !== "reproduciendo") return;

    acumuladoRef.current = Math.min(
      duracion,
      acumuladoRef.current + performance.now() - inicioRef.current,
    );

    setTiempo(acumuladoRef.current);
    setEstado("pausado");
  };

  const detener = () => {
    acumuladoRef.current = 0;
    indiceRef.current = 0;

    setTiempo(0);
    setRegistro(0);
    setEstado("listo");

    setAngulos(movimientos[0]?.angulos ?? POSICION_INICIAL);
  };

  // Pausar cuando la aplicación pasa a segundo plano.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nuevoEstado) => {
      if (nuevoEstado !== "active" && estado === "reproduciendo") {
        acumuladoRef.current = Math.min(
          duracion,
          acumuladoRef.current + performance.now() - inicioRef.current,
        );

        setTiempo(acumuladoRef.current);
        setEstado("pausado");
      }
    });

    return () => subscription.remove();
  }, [estado, duracion]);

  const cerrar = () => {
    detener();
    onClose();
  };

  const textoEstado = {
    listo: "Listo para reproducir",
    reproduciendo: "Reproduciendo",
    pausado: "En pausa",
    finalizado: "Programa finalizado",
  }[estado];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={cerrar}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Reproducción de programa</Text>

          <Text style={styles.programName}>{programa.nombre}</Text>

          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>{textoEstado}</Text>
          </View>

          {/* Indicadores angulares */}
          <View style={styles.angleGrid}>
            {SERVOS.map((servo) => (
              <View key={servo.id} style={styles.angleCard}>
                <Text style={styles.label}>{servo.nombre}</Text>

                <Text style={styles.angleValue}>{angulos[servo.id]}°</Text>
              </View>
            ))}
          </View>

          {/* Tiempo */}
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Tiempo transcurrido</Text>

            <Text style={styles.timeValue}>
              {(tiempo / 1000).toFixed(2)} / {(duracion / 1000).toFixed(2)} s
            </Text>
          </View>

          {/* Barra de progreso */}
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progreso}%` }]} />
          </View>

          <View style={styles.rowBetween}>
            <Text style={styles.label}>
              Registro {movimientos.length > 0 ? registro + 1 : 0} de{" "}
              {movimientos.length}
            </Text>

            <Text style={styles.timeValue}>{progreso.toFixed(1)}%</Text>
          </View>

          {/* Controles */}
          <View style={styles.buttonRow}>
            <Pressable
              style={styles.playButton}
              onPress={estado === "reproduciendo" ? pausar : reproducir}
              disabled={movimientos.length === 0}
            >
              <Text style={styles.buttonText}>
                {estado === "reproduciendo"
                  ? "Ⅱ Pausar"
                  : estado === "pausado"
                    ? "▶ Reanudar"
                    : estado === "finalizado"
                      ? "▶ Repetir"
                      : "▶ Reproducir"}
              </Text>
            </Pressable>

            <Pressable style={styles.stopButton} onPress={detener}>
              <Text style={styles.buttonText}>■ Detener</Text>
            </Pressable>
          </View>

          <Pressable style={styles.closeButton} onPress={cerrar}>
            <Text style={styles.closeText}>Cerrar</Text>
          </Pressable>

          <Text style={styles.footer}>
            Modo de simulación · ESP32 no conectado
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 18,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    gap: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#0F172A",
  },
  programName: {
    fontSize: 16,
    color: "#64748B",
  },
  statusBadge: {
    backgroundColor: "#E0F2FE",
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
  },
  statusText: {
    color: "#0369A1",
    fontWeight: "600",
  },
  angleGrid: {
    flexDirection: "row",
    gap: 6,
  },
  angleCard: {
    flex: 1,
    backgroundColor: "#F1F5F9",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  label: {
    fontSize: 11,
    color: "#64748B",
  },
  angleValue: {
    fontSize: 23,
    fontWeight: "bold",
    color: "#0284C7",
    marginTop: 5,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  timeValue: {
    color: "#0284C7",
    fontSize: 13,
    fontWeight: "600",
  },
  progressTrack: {
    height: 10,
    backgroundColor: "#E2E8F0",
    borderRadius: 10,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#0284C7",
    borderRadius: 10,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 10,
  },
  playButton: {
    flex: 1,
    backgroundColor: "#0284C7",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
  },
  stopButton: {
    flex: 1,
    backgroundColor: "#DC2626",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "bold",
  },
  closeButton: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    padding: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  closeText: {
    color: "#475569",
    fontWeight: "600",
  },
  footer: {
    fontSize: 10,
    color: "#94A3B8",
    textAlign: "center",
  },
});

type Props = PropsSimulador & { movimientosPulsos?: MovimientoPulso[] };

export default function ReproductorPrograma(props: Props) {
  return props.programa.formato === "pulsos_v1" ? (
    <ReproductorFisico key={props.programa.id} {...props} />
  ) : (
    <SimuladorPrograma {...props} />
  );
}

function ReproductorFisico({ visible, programa, onClose }: Props) {
  const [robot, setRobot] = useState<EstadoRobot | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("Listo para transferir");
  const [transferidos, setTransferidos] = useState(0);
  const [total, setTotal] = useState(programa.total_movimientos);
  const [propio, setPropio] = useState(false);
  const activo = useRef(false);
  const ocupadoRef = useRef(false);
  const sondeo = useRef(false);
  const cancelacion = useRef<AbortController | null>(null);
  const generacion = useRef(0);
  const estado = robot?.programa.estado;
  const duracion = programa.duracion_ms;
  const tiempo = propio ? (robot?.programa.tiempo_ms ?? 0) : 0;
  const progreso = duracion > 0 ? Math.min(100, (tiempo / duracion) * 100) : 0;

  useEffect(() => {
    if (!visible) return;
    const intervalo = setInterval(async () => {
      if (!activo.current || ocupadoRef.current || sondeo.current) return;
      sondeo.current = true;
      const g = generacion.current;
      try {
        const r = await latidoPrograma();
        if (g !== generacion.current) return;
        setRobot(r);
        if (!["reproduciendo", "pausado"].includes(r.programa.estado)) {
          activo.current = false;
          setMensaje(
            r.programa.estado === "finalizado"
              ? "Programa finalizado"
              : "Ejecución detenida",
          );
        }
      } catch {
        if (g !== generacion.current) return;
        activo.current = false;
        setMensaje(
          "Comunicación perdida. Detención por watchdog pendiente de confirmar.",
        );
        try {
          await detenerPrograma();
        } catch {}
      } finally {
        sondeo.current = false;
      }
    }, INTERVALO_LATIDO_MS);
    const sub = AppState.addEventListener("change", (e) => {
      if (e !== "active") void detener();
    });
    return () => {
      clearInterval(intervalo);
      sub.remove();
      generacion.current++;
      cancelacion.current?.abort();
      if (activo.current || ocupadoRef.current)
        void detenerPrograma().catch(() => {});
      activo.current = false;
    };
  }, [visible]);

  async function ejecutar(accion: () => Promise<EstadoRobot>) {
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setOcupado(true);
    const g = ++generacion.current;
    try {
      const r = await accion();
      if (g !== generacion.current) return;
      setRobot(r);
      activo.current = ["reproduciendo", "pausado"].includes(r.programa.estado);
      setMensaje(r.programa.estado);
    } catch (e) {
      if (g !== generacion.current) return;
      activo.current = false;
      setMensaje(e instanceof Error ? e.message : "Error de comunicación");
      try {
        await detenerPrograma();
      } catch {}
    } finally {
      ocupadoRef.current = false;
      setOcupado(false);
    }
  }

  async function iniciar() {
    await ejecutar(async () => {
      setPropio(false);
      setTransferidos(0);
      const controller = new AbortController();
      cancelacion.current = controller;
      const verificar = () => {
        if (controller.signal.aborted) throw new Error("Cancelado");
      };
      try {
        const movimientos = await obtenerMovimientosPulsos(programa.id);
        verificar();
        const r = await obtenerEstado();
        verificar();
        if (!r.servosHabilitados || r.emergencia || r.direccion !== "stop")
          throw new Error("Habilita el brazo y detén el vehículo");
        if (["reproduciendo", "pausado"].includes(r.programa.estado))
          throw new Error("Ya existe un programa activo");
        if (!comprobarPosicionInicial(r.pulsos, movimientos[0].pulsos)) {
          const p = movimientos[0].pulsos;
          throw new Error(
            `Ajusta manualmente la posición inicial: B ${p.base}, H ${p.hombro}, C ${p.codo}, P ${p.pinza} µs`,
          );
        }
        setMensaje("Transfiriendo programa...");
        await cargarPrograma(
          movimientos,
          (n, t) => {
            setTransferidos(n);
            setTotal(t);
          },
          controller.signal,
        );
        verificar();
        setPropio(true);
        const resultado = await iniciarPrograma();
        if (controller.signal.aborted) {
          await detenerPrograma();
          throw new Error("Cancelado");
        }
        return resultado;
      } finally {
        cancelacion.current = null;
      }
    });
  }

  async function detener(emergencia = false) {
    generacion.current++;
    activo.current = false;
    cancelacion.current?.abort();
    try {
      const r = await (emergencia ? paradaEmergencia() : detenerPrograma());
      setRobot(r);
      setMensaje(
        emergencia ? "Emergencia activa" : "Detención solicitada y confirmada",
      );
    } catch {
      setMensaje("Sin confirmación de detención. Verifica el robot.");
    }
  }

  function cerrar() {
    if (ocupadoRef.current || activo.current) {
      Alert.alert(
        "Detener programa",
        "Detén la ejecución o cancela la transferencia antes de cerrar.",
      );
      return;
    }
    onClose();
  }

  function reproducir() {
    if (propio && estado === "reproduciendo") void ejecutar(pausarPrograma);
    else if (propio && estado === "pausado") void ejecutar(reanudarPrograma);
    else
      Alert.alert(
        "Confirmar ejecución física",
        "Comprueba que el brazo está en su posición inicial y que el área está libre.",
        [
          { text: "Cancelar", style: "cancel" },
          { text: "Ejecutar", onPress: () => void iniciar() },
        ],
      );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={cerrar}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Reproducción física</Text>
          <Text style={styles.programName}>{programa.nombre}</Text>
          <View style={styles.statusBadge}>
            <Text style={styles.statusText}>{mensaje}</Text>
          </View>
          <View style={styles.angleGrid}>
            {SERVOS.map((s) => (
              <View key={s.id} style={styles.angleCard}>
                <Text style={styles.label}>{s.nombre}</Text>
                <Text style={[styles.angleValue, { fontSize: 15 }]}>
                  {robot?.pulsos[s.id] ?? "—"} µs
                </Text>
              </View>
            ))}
          </View>
          <Text style={styles.label}>
            Transferencia: {transferidos} / {total}
          </Text>
          <Text style={styles.timeValue}>
            {(tiempo / 1000).toFixed(2)} / {(duracion / 1000).toFixed(2)} s
          </Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progreso}%` }]} />
          </View>
          <Text style={styles.label}>
            Registro {propio ? (robot?.programa.indice ?? 0) + 1 : 0} de {total}{" "}
            · {progreso.toFixed(1)}%
          </Text>
          <View style={styles.buttonRow}>
            <Pressable
              disabled={ocupado}
              style={[styles.playButton, { opacity: ocupado ? 0.5 : 1 }]}
              onPress={reproducir}
            >
              <Text style={styles.buttonText}>
                {ocupado
                  ? "Procesando..."
                  : propio && estado === "reproduciendo"
                    ? "Pausar"
                    : propio && estado === "pausado"
                      ? "Reanudar"
                      : "Reproducir"}
              </Text>
            </Pressable>
            <Pressable style={styles.stopButton} onPress={() => void detener()}>
              <Text style={styles.buttonText}>Detener</Text>
            </Pressable>
          </View>
          <Pressable
            style={styles.stopButton}
            onPress={() => void detener(true)}
          >
            <Text style={styles.buttonText}>PARADA DE EMERGENCIA</Text>
          </Pressable>
          <Pressable style={styles.closeButton} onPress={cerrar}>
            <Text style={styles.closeText}>Cerrar</Text>
          </Pressable>
          <Text style={styles.footer}>
            ESP32 · Pulsos ordenados, no posición medida
          </Text>
        </View>
      </View>
    </Modal>
  );
}
