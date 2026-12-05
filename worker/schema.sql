-- Base de datos D1 de los reportes ciudadanos (Observatorio Río Piura, D50).
-- Se aplica una vez con:  npx wrangler d1 execute observatorio-reportes --remote --file schema.sql
-- Se puede volver a aplicar sin perder nada: solo crea lo que falta.
-- Horas en UTC, formato AAAA-MM-DDTHH:MM:SSZ.

-- Un reporte. Lo que la persona escribió (lugar, detalle) no se publica nunca tal cual:
-- se publica lugar_publico y nota_publica, que Luis revisa y corrige.
CREATE TABLE IF NOT EXISTS reportes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,      -- número público del reporte (va al archivo abierto)
  codigo TEXT NOT NULL UNIQUE,               -- código privado que recibe la persona (R-7K2Q); sirve para pedir el borrado
  estado TEXT NOT NULL DEFAULT 'recibido'
    CHECK (estado IN ('recibido', 'publicado', 'confirmado', 'descartado')),
  tipo TEXT NOT NULL,
  profundidad TEXT,
  tendencia TEXT,
  distrito TEXT NOT NULL,
  lugar TEXT NOT NULL,
  detalle TEXT,
  lat_celda REAL,                            -- ya redondeadas a 0,005° en el teléfono y en el Worker
  lon_celda REAL,
  visto_en TEXT NOT NULL,
  recibido_en TEXT NOT NULL,
  consentimiento TEXT NOT NULL,              -- versión del texto aceptado (v1, v2...)
  foto_estado TEXT NOT NULL DEFAULT 'ninguna'
    CHECK (foto_estado IN ('ninguna', 'pendiente', 'aprobada', 'rechazada')),
  foto_clave TEXT,                           -- nombre del archivo en R2, sin metadatos
  lugar_publico TEXT,
  nota_publica TEXT,
  mostrar_ubicacion INTEGER NOT NULL DEFAULT 1,
  fuente_oficial_url TEXT,                   -- enlace a la fuente oficial si una autoridad lo confirmó
  publicado_en TEXT,
  actualizado_en TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS reportes_estado ON reportes (estado, recibido_en);
CREATE INDEX IF NOT EXISTS reportes_actualizado ON reportes (actualizado_en);

-- Números públicos de reportes que estuvieron publicados y luego se retiraron o se borraron.
-- El pipeline los quita del archivo abierto. No tienen ningún dato de la persona.
CREATE TABLE IF NOT EXISTS retirados (
  id INTEGER PRIMARY KEY,
  retirado_en TEXT NOT NULL
);

-- Límite de envíos por hora. hash = SHA-256(sal del día + IP): la IP nunca se guarda,
-- y los hashes y las sales se borran a las 24 horas (tarea programada del Worker).
CREATE TABLE IF NOT EXISTS envios (
  hash TEXT NOT NULL,
  en INTEGER NOT NULL                        -- segundos desde 1970 (UTC)
);
CREATE INDEX IF NOT EXISTS envios_hash ON envios (hash, en);

CREATE TABLE IF NOT EXISTS sales (
  dia TEXT PRIMARY KEY,                      -- AAAA-MM-DD en UTC
  sal TEXT NOT NULL
);
