-- Base de datos D1 de los reportes ciudadanos (Observatorio Río Piura, D50).
-- Se aplica una vez con:  npx wrangler d1 execute observatorio-reportes --remote --file schema.sql
-- Se puede volver a aplicar sin perder nada: solo crea lo que falta.
-- Horas en UTC, formato AAAA-MM-DDTHH:MM:SSZ.

-- Un reporte. Lo que la persona escribió queda en lugar y detalle, que no se publican. Lo que se
-- publica es lugar_publico y nota_publica. La página de moderación propone el lugar tal como llegó:
-- Luis tiene que leerlo y corregirlo antes de publicar. El Worker rechaza números de 7 cifras o más
-- (teléfonos, documentos) y la página pide confirmación si hay números o una arroba.
CREATE TABLE IF NOT EXISTS reportes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,      -- número público del reporte (va al archivo abierto)
  codigo TEXT NOT NULL UNIQUE,               -- código privado que recibe la persona (R-7K2Q4M); sirve para pedir el borrado
  envio_id TEXT UNIQUE,                      -- identificador al azar que pone el teléfono: un reintento no crea otro reporte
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
-- El pipeline los quita del archivo de su temporada (por eso la hora vista). No tienen ningún dato
-- de la persona.
CREATE TABLE IF NOT EXISTS retirados (
  id INTEGER PRIMARY KEY,
  visto_en TEXT NOT NULL,
  retirado_en TEXT NOT NULL
);

-- Límite de envíos por hora. hash = HMAC-SHA256(IP_KEY, día + «|» + conexión), con IP_KEY guardada
-- como secreto del Worker, fuera de la base: sin ella no se puede averiguar la IP. La conexión es
-- la IPv4 o el prefijo /64 de una IPv6. No se guarda la hora exacta, solo la hora entera y cuántos
-- envíos hubo en ella, así que no se puede cruzar con la hora de recepción de un reporte.
-- La tarea programada borra las filas de más de 24 horas.
CREATE TABLE IF NOT EXISTS envios (
  hash TEXT NOT NULL,
  hora INTEGER NOT NULL,                     -- horas desde 1970 (UTC)
  n INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (hash, hora)
);
