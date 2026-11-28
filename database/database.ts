import * as SQLite from "expo-sqlite";

export type Angulos = {
  base: number;
  hombro: number;
  codo: number;
  pinza: number;
};

export type Pulsos = Angulos;

export type FormatoPrograma = "angulos_v1" | "pulsos_v1";

export type Movimiento = {
  tiempo_ms: number;
  angulos: Angulos;
};

export type MovimientoPulso = {
  tiempo_ms: number;
  pulsos: Pulsos;
};

export type Programa = {
  id: number;
  nombre: string;
  fecha_creacion: string;
  duracion_ms: number;
  total_movimientos: number;
  formato: FormatoPrograma;
};

type MovimientoDB = {
  id: number;
  programa_id: number;
  orden: number;
  tiempo_ms: number;
  base: number;
  hombro: number;
  codo: number;
  pinza: number;
};

const LIMITES = {
  base: [500, 2500],
  hombro: [1040, 1960],
  codo: [1040, 1960],
  pinza: [600, 1960],
} as const;

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

// ========================================
// INICIALIZAR BASE DE DATOS
// ========================================

async function inicializarDatabase() {
  const db = await SQLite.openDatabaseAsync("roboarm.db");

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS programas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      fecha_creacion TEXT NOT NULL,
      duracion_ms INTEGER NOT NULL,
      total_movimientos INTEGER NOT NULL,
      formato TEXT NOT NULL DEFAULT 'angulos_v1'
    );

    CREATE TABLE IF NOT EXISTS movimientos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      programa_id INTEGER NOT NULL,
      orden INTEGER NOT NULL,
      tiempo_ms INTEGER NOT NULL,
      base INTEGER NOT NULL,
      hombro INTEGER NOT NULL,
      codo INTEGER NOT NULL,
      pinza INTEGER NOT NULL,

      FOREIGN KEY (programa_id)
        REFERENCES programas(id)
        ON DELETE CASCADE,

      UNIQUE (programa_id, orden)
    );
  `);

  // Migrar bases de datos anteriores.
  const columnas = await db.getAllAsync<{
    name: string;
  }>("PRAGMA table_info(programas)");

  const existeFormato = columnas.some((columna) => columna.name === "formato");

  if (!existeFormato) {
    await db.execAsync(`
      ALTER TABLE programas
      ADD COLUMN formato TEXT NOT NULL
      DEFAULT 'angulos_v1';
    `);

    console.log("Base de datos migrada correctamente");
  }

  console.log("Base de datos RoboArm inicializada");

  return db;
}

// ========================================
// CONEXION UNICA
// ========================================

export function obtenerDatabase() {
  if (!databasePromise) {
    databasePromise = inicializarDatabase().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }

  return databasePromise;
}

// ========================================
// VALIDAR PULSOS
// ========================================

function validarPulsos(pulsos: Pulsos) {
  const servos = Object.keys(LIMITES) as (keyof Pulsos)[];

  for (const servo of servos) {
    const valor = pulsos[servo];
    const [minimo, maximo] = LIMITES[servo];

    if (!Number.isInteger(valor) || valor < minimo || valor > maximo) {
      throw new Error(`Pulso fuera de rango: ${servo} (${valor} µs)`);
    }
  }
}

// ========================================
// VALIDAR TIEMPOS
// ========================================

function validarTiempos(movimientos: { tiempo_ms: number }[]) {
  if (movimientos.length < 2) {
    throw new Error("No existen suficientes movimientos");
  }

  if (movimientos[0].tiempo_ms !== 0) {
    throw new Error("La secuencia debe comenzar en 0 ms");
  }

  let anterior = -1;

  for (const movimiento of movimientos) {
    const tiempo = movimiento.tiempo_ms;

    if (!Number.isSafeInteger(tiempo) || tiempo < 0 || tiempo < anterior) {
      throw new Error("Secuencia de tiempos inválida");
    }

    anterior = tiempo;
  }

  if (anterior <= 0) {
    throw new Error("La duración debe ser mayor a cero");
  }
}

// ========================================
// ALMACENAMIENTO INTERNO
// ========================================

async function guardarSecuencia(
  nombre: string,
  movimientos: {
    tiempo_ms: number;
    valores: Angulos;
  }[],
  formato: FormatoPrograma,
): Promise<number> {
  const nombreLimpio = nombre.trim();

  if (!nombreLimpio) {
    throw new Error("El programa debe tener un nombre");
  }

  validarTiempos(movimientos);

  const db = await obtenerDatabase();

  const duracion = movimientos[movimientos.length - 1].tiempo_ms;

  let programaId = 0;

  await db.withExclusiveTransactionAsync(async (txn) => {
    const resultado = await txn.runAsync(
      `INSERT INTO programas (
        nombre,
        fecha_creacion,
        duracion_ms,
        total_movimientos,
        formato
      ) VALUES (?, ?, ?, ?, ?)`,
      [
        nombreLimpio,
        new Date().toISOString(),
        duracion,
        movimientos.length,
        formato,
      ],
    );

    programaId = resultado.lastInsertRowId;

    for (let i = 0; i < movimientos.length; i++) {
      const movimiento = movimientos[i];

      await txn.runAsync(
        `INSERT INTO movimientos (
          programa_id,
          orden,
          tiempo_ms,
          base,
          hombro,
          codo,
          pinza
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          programaId,
          i,
          movimiento.tiempo_ms,
          movimiento.valores.base,
          movimiento.valores.hombro,
          movimiento.valores.codo,
          movimiento.valores.pinza,
        ],
      );
    }
  });

  return programaId;
}

// ========================================
// GUARDAR PROGRAMAS ANTIGUOS EN ANGULOS
// Compatibilidad temporal.
// ========================================

export async function guardarPrograma(
  nombre: string,
  movimientos: Movimiento[],
): Promise<number> {
  return guardarSecuencia(
    nombre,
    movimientos.map((movimiento) => ({
      tiempo_ms: movimiento.tiempo_ms,
      valores: movimiento.angulos,
    })),
    "angulos_v1",
  );
}

// ========================================
// GUARDAR PROGRAMAS FISICOS EN PULSOS
// ========================================

export async function guardarProgramaPulsos(
  nombre: string,
  movimientos: MovimientoPulso[],
): Promise<number> {
  for (const movimiento of movimientos) {
    validarPulsos(movimiento.pulsos);
  }

  return guardarSecuencia(
    nombre,
    movimientos.map((movimiento) => ({
      tiempo_ms: movimiento.tiempo_ms,
      valores: movimiento.pulsos,
    })),
    "pulsos_v1",
  );
}

// ========================================
// CONSULTAR PROGRAMAS
// ========================================

export async function obtenerProgramas(): Promise<Programa[]> {
  const db = await obtenerDatabase();

  return db.getAllAsync<Programa>(
    `SELECT *
     FROM programas
     ORDER BY id DESC`,
  );
}

// ========================================
// RECUPERAR REGISTROS INTERNOS
// ========================================

async function obtenerRegistros(
  programaId: number,
  formato: FormatoPrograma,
): Promise<MovimientoDB[]> {
  const db = await obtenerDatabase();

  const programa = await db.getFirstAsync<Programa>(
    "SELECT * FROM programas WHERE id = ?",
    [programaId],
  );

  if (!programa) {
    throw new Error("El programa no existe");
  }

  if (programa.formato !== formato) {
    throw new Error("Formato de programa incompatible");
  }

  return db.getAllAsync<MovimientoDB>(
    `SELECT *
     FROM movimientos
     WHERE programa_id = ?
     ORDER BY orden ASC`,
    [programaId],
  );
}

// ========================================
// RECUPERAR MOVIMIENTOS EN ANGULOS
// ========================================

export async function obtenerMovimientos(
  programaId: number,
): Promise<Movimiento[]> {
  const registros = await obtenerRegistros(programaId, "angulos_v1");

  return registros.map((registro) => ({
    tiempo_ms: registro.tiempo_ms,
    angulos: {
      base: registro.base,
      hombro: registro.hombro,
      codo: registro.codo,
      pinza: registro.pinza,
    },
  }));
}

// ========================================
// RECUPERAR MOVIMIENTOS EN PULSOS
// ========================================

export async function obtenerMovimientosPulsos(
  programaId: number,
): Promise<MovimientoPulso[]> {
  const registros = await obtenerRegistros(programaId, "pulsos_v1");

  const movimientos = registros.map((registro) => ({
    tiempo_ms: registro.tiempo_ms,
    pulsos: {
      base: registro.base,
      hombro: registro.hombro,
      codo: registro.codo,
      pinza: registro.pinza,
    },
  }));

  validarTiempos(movimientos);

  for (const movimiento of movimientos) {
    validarPulsos(movimiento.pulsos);
  }

  return movimientos;
}

// ========================================
// RENOMBRAR PROGRAMA
// ========================================

export async function renombrarPrograma(
  programaId: number,
  nuevoNombre: string,
): Promise<void> {
  const nombreLimpio = nuevoNombre.trim();

  if (!nombreLimpio) {
    throw new Error("El nombre no puede estar vacío");
  }

  const db = await obtenerDatabase();

  await db.runAsync(
    `UPDATE programas
     SET nombre = ?
     WHERE id = ?`,
    [nombreLimpio, programaId],
  );
}

// ========================================
// ELIMINAR PROGRAMA
// ========================================

export async function eliminarPrograma(programaId: number): Promise<void> {
  const db = await obtenerDatabase();

  await db.runAsync("DELETE FROM programas WHERE id = ?", [programaId]);
}
