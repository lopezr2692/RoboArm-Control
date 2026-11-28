export type Direccion = "stop" | "forward" | "backward" | "left" | "right";

export type Servo = "base" | "hombro" | "codo" | "pinza";

export interface Pulsos {
  base: number;
  hombro: number;
  codo: number;
  pinza: number;
}

export type EstadoPrograma =
  | "vacio"
  | "cargando"
  | "listo"
  | "reproduciendo"
  | "pausado"
  | "finalizado"
  | "detenido"
  | "error";

export interface EstadoReproduccion {
  estado: EstadoPrograma;
  total: number;
  recibidos: number;
  indice: number;
  tiempo_ms: number;
}

export interface EstadoRobot {
  conectado: boolean;
  emergencia: boolean;
  servosHabilitados: boolean;
  pcaDisponible: boolean;
  direccion: Direccion;
  velocidad: number;
  pulsos: Pulsos;
  programa: EstadoReproduccion;
}

export interface RegistroPrograma {
  tiempo_ms: number;
  pulsos: Pulsos;
}

let ipRobot = "192.168.4.1";

const TIMEOUT = 1500;

export const MAX_REGISTROS = 2000;
export const MAX_DURACION_MS = 600000;
export const INTERVALO_LATIDO_MS = 300;

// ========================================
// CONFIGURACION IP
// ========================================

export function configurarIP(ip: string) {
  const partes = ip.trim().split(".");

  if (
    partes.length !== 4 ||
    partes.some((parte) => !/^\d{1,3}$/.test(parte) || Number(parte) > 255)
  ) {
    throw new Error("Direccion IP invalida");
  }

  ipRobot = ip.trim();
}

export function obtenerIP() {
  return ipRobot;
}

// ========================================
// COMUNICACION HTTP
// ========================================

async function solicitar(
  ruta: string,
  metodo: "GET" | "POST" = "GET",
  datos?: Record<string, string | number>,
): Promise<EstadoRobot> {
  const controller = new AbortController();

  const timeout = setTimeout(() => controller.abort(), TIMEOUT);

  try {
    const opciones: RequestInit = {
      method: metodo,
      signal: controller.signal,
    };

    if (metodo === "POST") {
      opciones.headers = {
        "Content-Type": "application/x-www-form-urlencoded",
      };

      opciones.body = Object.entries(datos ?? {})
        .map(
          ([clave, valor]) =>
            `${encodeURIComponent(clave)}=${encodeURIComponent(String(valor))}`,
        )
        .join("&");
    }

    const respuesta = await fetch(`http://${ipRobot}${ruta}`, opciones);

    const resultado = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(resultado.error || `Error HTTP ${respuesta.status}`);
    }

    return resultado as EstadoRobot;
  } finally {
    clearTimeout(timeout);
  }
}

// ========================================
// ESTADO DEL ROBOT
// ========================================

export function obtenerEstado() {
  return solicitar("/estado");
}

// ========================================
// CONTROL DEL VEHICULO
// ========================================

export function moverVehiculo(direccion: Direccion, velocidad: number) {
  return solicitar("/vehiculo", "POST", {
    direccion,
    velocidad: Math.round(Math.max(0, Math.min(50, velocidad))),
  });
}

export function detenerVehiculo() {
  return moverVehiculo("stop", 0);
}

// ========================================
// HABILITAR BRAZO
// ========================================

export function habilitarBrazo(pulsos: Pulsos) {
  return solicitar("/brazo/habilitar", "POST", {
    base: pulsos.base,
    hombro: pulsos.hombro,
    codo: pulsos.codo,
    pinza: pulsos.pinza,
  });
}

// ========================================
// CONTROL DE SERVOMOTORES
// ========================================

export function moverServo(servo: Servo, incremento: number) {
  return solicitar("/brazo", "POST", {
    servo,
    incremento: Math.round(Math.max(-20, Math.min(20, incremento))),
  });
}

export function moverElevacion(incremento: number) {
  return solicitar("/brazo/elevacion", "POST", {
    incremento: Math.round(Math.max(-20, Math.min(20, incremento))),
  });
}

export function detenerBrazo() {
  return solicitar("/brazo/detener", "POST");
}

export function deshabilitarBrazo() {
  return solicitar("/brazo/deshabilitar", "POST");
}

// ========================================
// PARADA DE EMERGENCIA
// ========================================

export function paradaEmergencia() {
  return solicitar("/emergencia", "POST");
}

export function restablecerRobot() {
  return solicitar("/restablecer", "POST");
}

// ========================================
// VALIDACION PREVIA DEL PROGRAMA
// ========================================

const LIMITES: Record<Servo, [number, number]> = {
  base: [500, 2500],
  hombro: [1040, 1960],
  codo: [1040, 1960],
  pinza: [600, 1960],
};

const SERVOS: Servo[] = ["base", "hombro", "codo", "pinza"];

export function validarPrograma(movimientos: RegistroPrograma[]) {
  if (movimientos.length < 2 || movimientos.length > MAX_REGISTROS) {
    throw new Error(
      `El programa debe contener entre 2 y ${MAX_REGISTROS} registros`,
    );
  }

  if (movimientos[0].tiempo_ms !== 0) {
    throw new Error("El programa debe comenzar en 0 ms");
  }

  for (let i = 0; i < movimientos.length; i++) {
    const movimiento = movimientos[i];
    const tiempo = movimiento.tiempo_ms;

    if (
      !Number.isSafeInteger(tiempo) ||
      tiempo < 0 ||
      tiempo > MAX_DURACION_MS
    ) {
      throw new Error(`Tiempo invalido en registro ${i + 1}`);
    }

    if (i > 0 && tiempo <= movimientos[i - 1].tiempo_ms) {
      throw new Error(`Tiempo no creciente en registro ${i + 1}`);
    }

    for (const servo of SERVOS) {
      const pulso = movimiento.pulsos[servo];
      const [minimo, maximo] = LIMITES[servo];

      if (!Number.isInteger(pulso) || pulso < minimo || pulso > maximo) {
        throw new Error(`Pulso invalido: ${servo}, registro ${i + 1}`);
      }

      if (i > 0) {
        const anterior = movimientos[i - 1];

        const diferencia = Math.abs(pulso - anterior.pulsos[servo]);

        const intervalo = tiempo - anterior.tiempo_ms;

        // Coincide con los limites del firmware.
        // PASO_SERVO = 40
        // INTERVALO_SERVO = 20

        if (diferencia > 40 || diferencia * 20 > intervalo * 40) {
          throw new Error(`Salto excesivo en ${servo}, registro ${i + 1}`);
        }
      }
    }
  }
}

// ========================================
// PREPARAR MEMORIA DEL ESP32
// ========================================

export function prepararPrograma(total: number) {
  return solicitar("/programa/cargar", "POST", {
    total,
  });
}

// ========================================
// ENVIAR UN REGISTRO
// ========================================

export function enviarRegistroPrograma(
  orden: number,
  movimiento: RegistroPrograma,
) {
  return solicitar("/programa/registro", "POST", {
    orden,
    tiempo_ms: movimiento.tiempo_ms,
    base: movimiento.pulsos.base,
    hombro: movimiento.pulsos.hombro,
    codo: movimiento.pulsos.codo,
    pinza: movimiento.pulsos.pinza,
  });
}

// ========================================
// TRANSFERIR PROGRAMA COMPLETO
// ========================================

export async function cargarPrograma(
  movimientos: RegistroPrograma[],
  onProgreso?: (recibidos: number, total: number) => void,
  signal?: AbortSignal,
): Promise<EstadoRobot> {
  validarPrograma(movimientos);

  const total = movimientos.length;

  const comprobarCancelacion = () => {
    if (signal?.aborted) {
      throw new Error("Transferencia cancelada");
    }
  };

  comprobarCancelacion();

  let estado = await prepararPrograma(total);

  if (
    estado.programa.estado !== "cargando" ||
    estado.programa.total !== total ||
    estado.programa.recibidos !== 0
  ) {
    throw new Error("El ESP32 no preparo correctamente el programa");
  }

  onProgreso?.(0, total);

  for (let i = 0; i < total; i++) {
    comprobarCancelacion();

    estado = await enviarRegistroPrograma(i, movimientos[i]);

    comprobarCancelacion();

    if (estado.emergencia) {
      throw new Error("Emergencia activa");
    }

    if (
      estado.programa.total !== total ||
      estado.programa.recibidos !== i + 1
    ) {
      throw new Error(`Error de confirmacion en registro ${i + 1}`);
    }

    onProgreso?.(estado.programa.recibidos, total);
  }

  if (
    estado.programa.estado !== "listo" ||
    estado.programa.recibidos !== total
  ) {
    throw new Error("El ESP32 no confirmo el programa completo");
  }

  return estado;
}

// ========================================
// CONTROL DE REPRODUCCION
// ========================================

export function iniciarPrograma() {
  return solicitar("/programa/iniciar", "POST");
}

export function pausarPrograma() {
  return solicitar("/programa/pausar", "POST");
}

export function reanudarPrograma() {
  return solicitar("/programa/reanudar", "POST");
}

export function detenerPrograma() {
  return solicitar("/programa/detener", "POST");
}

// ========================================
// SUPERVISION DE COMUNICACION
// ========================================

export function latidoPrograma() {
  return solicitar("/programa/latido", "POST");
}

// ========================================
// CONSULTAR ESTADO DE REPRODUCCION
// ========================================

export async function obtenerEstadoPrograma() {
  const estado = await obtenerEstado();

  return estado.programa;
}

// ========================================
// COMPROBAR POSICION INICIAL
// ========================================

export function comprobarPosicionInicial(
  actual: Pulsos,
  inicial: Pulsos,
): boolean {
  return SERVOS.every((servo) => actual[servo] === inicial[servo]);
}

export function posicionarServo(
  servo: Servo,
  pulso: number,
  velocidad: number,
): Promise<EstadoRobot> {
  return solicitar("/brazo/posicion", "POST", {
    servo,
    pulso,
    velocidad: Math.max(10, Math.min(100, velocidad)),
  });
}

export function latidoBrazo(): Promise<EstadoRobot> {
  return solicitar("/brazo/latido", "POST");
}
