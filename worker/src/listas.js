// Listas cerradas del formulario. Deben coincidir con pipeline/config/reportes.yml (lo comprueba
// tests/test_reportes.py). El Worker rechaza cualquier valor que no esté aquí.

export const TIPOS = {
  calle: "Calle o camino con agua de lluvia",
  rio: "El río o un dren se salió",
  quebrada: "Una quebrada bajó con agua o lodo",
  casas: "Agua dentro de casas",
  corte: "Camino o puente cortado",
  desague: "Desagüe o buzón que rebalsa",
  sin_agua: "En mi zona no hay inundación",
  otro: "Otra cosa",
};

export const PROFUNDIDADES = {
  bajo: "Ya bajó",
  tobillo: "Hasta el tobillo (menos de 20 cm)",
  rodilla: "Hasta la rodilla (unos 50 cm)",
  cintura: "Hasta la cintura (cerca de 1 m)",
  pecho: "Más arriba de la cintura (más de 1 m)",
  no_se: "No sé",
};

export const TENDENCIAS = {
  sube: "Sube",
  igual: "Sigue igual",
  baja: "Baja",
  no_se: "No sé",
};

export const DISTRITOS = {
  piura: "Piura",
  castilla: "Castilla",
  "veintiseis-de-octubre": "Veintiséis de Octubre",
  catacaos: "Catacaos",
  "cura-mori": "Cura Mori",
  "el-tallan": "El Tallán",
  "la-arena": "La Arena",
  "la-union": "La Unión",
  bernal: "Bernal",
  "bellavista-de-la-union": "Bellavista de la Unión",
  "rinconada-llicuar": "Rinconada Llicuar",
  vice: "Vice",
  "cristo-nos-valga": "Cristo Nos Valga",
  sechura: "Sechura",
  sullana: "Sullana",
  "bellavista-sullana": "Bellavista (Sullana)",
  marcavelica: "Marcavelica",
  querecotillo: "Querecotillo",
  "salitral-sullana": "Salitral (Sullana)",
  "ignacio-escudero": "Ignacio Escudero",
  "miguel-checa": "Miguel Checa",
  "la-huaca": "La Huaca",
  amotape: "Amotape",
  arenal: "Arenal",
  tamarindo: "Tamarindo",
  vichayal: "Vichayal",
  colan: "Colán",
  paita: "Paita",
  otro: "Otro distrito",
};

// Estados del reporte: recibido, publicado, confirmado y descartado (worker/schema.sql).
// Solo «publicado» y «confirmado» se ven en el sitio.
export const PUBLICOS = ["publicado", "confirmado"];

// Qué acción lleva de qué estado a cuál. «guardar» cambia los textos públicos sin cambiar el estado.
export const TRANSICIONES = {
  publicar: { desde: ["recibido"], hacia: "publicado" },
  confirmar: { desde: ["publicado"], hacia: "confirmado" },
  quitar_confirmacion: { desde: ["confirmado"], hacia: "publicado" },
  descartar: { desde: ["recibido", "publicado", "confirmado"], hacia: "descartado" },
  volver: { desde: ["descartado"], hacia: "recibido" },
};
