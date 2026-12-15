# Quebradas: aviso de SENAMHI, geometría citable e historial (Piura, ciudad y Bajo Piura)

Investigación documental para la página «Quebradas» del Observatorio Río Piura. 15-dic-2026.

**Marcas.** VERIFICADO: se leyó el texto o el dato original. NO VERIFICADO: solo se vio citado (prensa, buscador o un tercero). «VERIFICADO en impactos-historicos.md»: el dato ya estaba verificado en `docs/impactos-historicos.md` y no se volvió a leer hoy. Las páginas de los PDF son las del archivo PDF; cuando coinciden con la numeración impresa se indica.

**Reglas seguidas.** No se consultó `servicios.senamhi.gob.pe` ni `idesep.senamhi.gob.pe`. Cada página de `www.senamhi.gob.pe` se leyó una vez. Se bajaron tres archivos diarios del aviso desde `www.senamhi.gob.pe/load/aq-aviso-shape/` (0,6 a 2,8 MB cada uno). Se hicieron dos consultas pequeñas a Overpass. No se modificó el repositorio durante la investigación. Las descargas quedaron fuera del repositorio.

---

## Resumen

1. El aviso tiene tres niveles con color: **Nivel 2 = amarillo, Nivel 3 = naranja, Nivel 4 = rojo**. El «Nivel 1» no aparece nunca en la capa. En el mapa oficial de SENAMHI el nivel 1 se llama **«BLANCO»**, no verde.
2. Vale **24 horas, desde las 13:00** del día del aviso hasta las 13:00 del día siguiente. Se emite **todos los días**: el número del aviso coincide con el día del año. La hora exacta de publicación no tiene dato verificado.
3. SENAMHI lo calcula con **SILVIA**. SILVIA cruza la lluvia de los 7 días previos (índice ILA, sobre PISCO operativo, con umbrales en los percentiles 90, 95 y 99 de 1981-2010) con el mapa de susceptibilidad a movimientos en masa de INGEMMET (2010). El resultado pasa por un árbol de decisión. El aviso le suma el pronóstico de lluvia de las 24 horas siguientes. No hay nota técnica pública con la regla exacta del aviso.
4. **Hallazgo clave para la página.** En los tres días revisados no hubo **ni un polígono** del aviso en Piura, Castilla, Veintiséis de Octubre ni en ningún distrito del Bajo Piura: el 26-nov-2026 (noche de la inundación urbana), el 10-dic-2026 (142,8 mm en Miraflores) y el 13-dic-2026. El polígono más cercano a la ciudad estuvo a 55-75 km. El aviso cubre la sierra, Las Lomas, Tambogrande, Sullana, Lancones y Talara. No cubre las cuencas ciegas ni los drenes de la ciudad.
5. **Geometría usable hoy.** (a) Los polígonos del propio aviso. (b) Las líneas de faja marginal de ANA para las quebradas **El Gallo** y **Alto El Gallo** (Castilla) y **Pajaritos** (Veintiséis de Octubre). Son oficiales, tienen resolución y fecha y se pueden consultar sin cuenta, pero no tienen licencia declarada. (c) OpenStreetMap, bajo licencia ODbL, para los drenes urbanos (Petroperú, Sullana, 66, Telefónica y otros), el Dren 1308 y el Dren Sechura, con trazados parciales y sin fuente declarada. No se encontró una capa pública de cuencas ciegas.
6. **Historial.** INGEMMET documenta en 2017 flujos en las quebradas El Gallo (Tacalá), Terela, Chapayra y La Obrilla (Castilla), además de desbordes del Dren 1308 en el A.H. Almirante Grau. Para 2023, INDECI registra unas 106 cuencas ciegas activadas en seis distritos y la quebrada Terela. Para nov-2026 hay datos de afectación (más de 12 000 personas afectadas en Piura, Castilla y Veintiséis de Octubre), pero ninguna quebrada urbana nombrada.

---

## 1. El aviso de activación de quebradas de SENAMHI

### 1.1 Qué es

| Afirmación | Fuente | Marca |
|---|---|---|
| Nombre oficial: «AVISO DE CORTO PLAZO ANTE POSIBLE ACTIVACIÓN DE QUEBRADAS». | Página del aviso, https://www.senamhi.gob.pe/?p=aviso-activacion-quebrada (aviso 349-2026) | VERIFICADO |
| «Estos avisos indican la posibilidad de activación de quebradas asociada a las lluvias pronosticadas para las siguientes 24 horas (aviso de corto plazo), considerando la lluvia de los 7 días antecedentes y la susceptibilidad a movimientos en masa.» | Misma página; mismo texto en el boletín INDECI/COEN N.° 074-2023, p. 1 (ver abajo) | VERIFICADO |
| «la activación de quebradas (o huaycos) se refiere a los flujos de agua y movimientos en masa rápidos en quebradas o cuencas pequeñas resultantes de la acción de las lluvias precedentes y actuales y las condiciones geológicas. Incluye flujos de lodo, crecidas de detritos, y flujo de detritos.» | Misma página | VERIFICADO |
| La página conserva un comunicado viejo: el aviso «queda suspendido desde el 17 de marzo» por el D. S. N.° 044-2020-PCM. Es de 2020 y no está vigente: la misma página lista avisos hasta el 15-dic-2026. | Misma página | VERIFICADO |
| SILVIA «no confirma con exactitud cuándo ocurrirá un huaico». | Caretas, 4-nov-2026, https://caretas.pe/sociedad/senamhi-asi-funciona-silvia-el-sistema-que-permite-anticipar-la-activacion-de-quebradas-en-peru/ | VERIFICADO (prensa) |

Consecuencia: el aviso trata de **huaicos y flujos en quebradas con pendiente**. No trata la inundación por lluvia en terreno plano, ni las cuencas ciegas ni el colapso de drenes.

### 1.2 Niveles y colores

| Campo `nivel` en la capa | Color | Significado (INDECI/COEN, que reproduce a SENAMHI) | Texto de `descripcion` en la capa (26-nov-2026) | Texto de `recomendacion` en la capa (26-nov-2026) |
|---|---|---|---|---|
| (Nivel 1: no aparece en la capa) | «BLANCO» en el mapa de SENAMHI; «No se identifican condiciones», en verde, en el esquema de SILVIA | Sin aviso | — | — |
| Nivel 2 | Amarillo | «Posibilidad de activación de quebradas de severidad moderada debido a condiciones de lluvias intensas.» | «Ante el pronóstico de lluvias es probable la activación de quebradas de magnitud moderada en las zonas identificadas o alrededor de las mismas, con posible afectación de la población bajo la influencia de las quebradas.» | «Estar atentos a la información oficial y seguir las instrucciones de las autoridades competentes.» |
| Nivel 3 | Naranja | «Posibilidad de activación de quebradas de severidad fuerte ocasionado por lluvias intensas en áreas inestables.» | Igual que el Nivel 2, también dice «magnitud **moderada**» (ver 1.6) | «Revisar procedimientos de emergencia. Evitar actividades en áreas expuestas al impacto de activacion de quebradas. Recomendar proteger bienes y viviendas. Estar atentos a la información oficial y seguir instrucciones de las autoridades competentes.» |
| Nivel 4 | Rojo | «Posibilidad de activación de quebradas de severidad extrema ocasionado por lluvias intensas en áreas inestables.» | «… es probable la activación de quebradas de magnitud extrema en las zonas identificadas o alrededor de las mismas, con posible afectación de la población bajo la influencia de las quebradas.» | «Revisar procedimientos de emergencia. Reprogramar actividades en áreas expuestas al impacto de activacion de quebradas. Proteger bienes y viviendas. Estar atentos a la información oficial y seguir instrucciones de las autoridades competentes.» |

Fuentes de la tabla:
- Pestañas del mapa oficial «BLANCO (#pills-nivel1), AMARILLO (#pills-nivel2), NARANJA (#pills-nivel3), ROJO (#pills-nivel4)». También tres textos de peligro: «severidad moderada», «severidad fuerte» y «severidad extrema». https://www.senamhi.gob.pe/mapas/mapa-quebradas/index.php. **VERIFICADO** con una lectura automática de la página. La relación entre nivel y color sale de los identificadores de las pestañas. Conviene confirmarla a ojo en el navegador.
- Colores y significados: INDECI/COEN, *Boletín informativo de aviso de corto plazo ante posible activación de quebradas* N.° 074-2023-INDECI/COEN, 16-mar-2023, p. 1, bloque «NIVELES DE PELIGRO»: https://sinia.minam.gob.pe/sites/default/files/siar-puno/archivos/public/docs/boletin_informativo_de_aviso_de_corto_plazo_ante_posible_activacion_de_quebradas_ndeg074_16-03-2023.pdf. **VERIFICADO**. El mismo boletín dice: «Las provincias con letras de color negro indican que presentan nivel de peligro AMARILLO; mientras que las naranjas y rojas son de nivel NARANJA y ROJO».
- Textos de `descripcion` y `recomendacion`: archivo diario de SENAMHI https://www.senamhi.gob.pe/load/aq-aviso-shape/aq_2026-11-26.zip (shapefile; los campos salen truncados a `descripcio` y `recomendac`). **VERIFICADO**. En los tres archivos revisados, `nivel` solo toma los valores «Nivel 2», «Nivel 3» y «Nivel 4».
- Esquema oficial de SILVIA, con cuadros ROJO, NARANJA, AMARILLO y la salida «No se identifican condiciones» en verde: https://www.senamhi.gob.pe/public/images/esquema_SILVIA_2.jpg. **VERIFICADO**.

**Códigos de color.** SENAMHI no publica códigos hexadecimales del aviso. Muestreados de la imagen del esquema de SILVIA (aproximados, por compresión JPEG): rojo ≈ #FF4F4F, naranja ≈ #F79647, amarillo ≈ #FFFF00, verde ≈ #00AF50. Es un muestreo propio, no una especificación oficial.

**Recomendación de diseño (no es dato de SENAMHI).** Mostrar la ausencia de aviso como estado neutro («sin aviso de quebradas»), no en verde. El mapa oficial usa «blanco», y el verde sugeriría que no hay peligro.

### 1.3 Vigencia y hora

| Afirmación | Fuente | Marca |
|---|---|---|
| Aviso 349-2026: «Fecha de inicio: Martes 15 diciembre 2026 - 13:00 horas»; «Duración: 24 hrs»; «Plazo: Corto Plazo»; nivel del día: «NIVEL NARANJA». | https://www.senamhi.gob.pe/?p=aviso-activacion-quebrada | VERIFICADO |
| Aviso N.° 075 (2023): «VIGENCIA: 16-03-2023 (13:00 h) al 17-03-2023 (13:00 h)». | Boletín INDECI/COEN 074-2023, p. 1 (URL arriba) | VERIFICADO |
| El aviso es diario. Los números coinciden con el día del año: 349 el 15-dic-2026, 348 el 14-dic, 285 el 12-oct-2026 y 075 el 16-mar-2023. | Cálculo propio sobre la lista de la página del aviso y el boletín 074 | Observación del investigador |
| Cada fecha de la lista tiene un shapefile en `load/aq-aviso-shape/aq_AAAA-MM-DD.zip`. Algunas fechas enlazan a «#», sin archivo: 23-sep, 29-sep, 5-oct y 12-oct-2026. | Página del aviso | VERIFICADO |
| Hora a la que SENAMHI publica el aviso. | — | Sin dato verificado. Los ZIP revisados tienen fecha interna de 21:34 (26-nov), 23:19 (10-dic) y 23:06 (13-dic). Esa es la hora en que se generó el archivo, no la de emisión. |

### 1.4 Cómo se calcula (SILVIA)

| Paso | Detalle | Fuente | Marca |
|---|---|---|---|
| Sistema | SILVIA: «Sistema de Monitoreo de Movimientos en Masa Potenciales generados por Lluvias Intensas». La página dice que es «una versión operativa que tiene como finalidad la detección de zonas propensas». | https://www.senamhi.gob.pe/?p=monitoreo-silvia | VERIFICADO |
| Lluvia | PISCO operativo de precipitación (PISCOop_Pp), diario, rejilla de 10 km × 10 km. | Millán, Lavado, Vega, Felipe, Acuña y Takahashi (SENAMHI), EGU2020-10970, presentación, p. 3: https://presentations.copernicus.org/EGU2020/EGU2020-10970_presentation.pdf | VERIFICADO |
| Índice | Índice de Lluvia Antecedente (ILA, «ARI» en inglés). Es un promedio ponderado de los últimos 7 días, adaptado de Kirschbaum y Stanley (2018), con pesos w_t = (t+1)^-2. Se calcula como ventana móvil. | EGU2020, presentación, p. 5 | VERIFICADO |
| Umbrales | Se calculan sobre la época de lluvias, de noviembre a abril (en el esquema, «NDEFMA»), con el periodo de referencia 1981-2010. Son tres: P90, P95 y P99. Incidencia baja: ILA entre P90 y P95. Media: entre P95 y P99. Alta: mayor que P99. | EGU2020, p. 5; esquema oficial (nota al pie) | VERIFICADO |
| Susceptibilidad | Mapa de susceptibilidad a movimientos en masa de INGEMMET (2010). Pesos: litología 0,4; geomorfología 0,25; pendiente 0,2; hidrogeología 0,1; cobertura vegetal 0,05. | EGU2020, p. 4; esquema oficial | VERIFICADO |
| Árbol de decisión | **ILA > P99**: susceptibilidad alta o muy alta → rojo; media → rojo; baja → naranja. **P95 < ILA < P99**: alta o muy alta → rojo; media → naranja; baja → amarillo. **P90 < ILA < P95**: alta o muy alta → naranja; media → amarillo; baja → amarillo. **ILA ≤ P90**: «No se identifican condiciones». | Esquema oficial https://www.senamhi.gob.pe/public/images/esquema_SILVIA_2.jpg; mismo árbol en EGU2020, p. 9 | VERIFICADO |
| Unidad espacial (2020) | Cuencas de nivel 12 de Pfafstetter (HydroBASINS v1.0): 10 849 en el Perú, área media 118,57 km². Se excluyen las cuencas de susceptibilidad «muy baja» y las de pendiente menor a 4,1°. | EGU2020, p. 7 | VERIFICADO |
| Paso de monitoreo a aviso | «SILVIA was improved using precipitation daily forecasting and was implemented as a warning system generating a daily-time system to cope with streams activation in subbasins ("Activación de quebradas")». | EGU2020, p. 11 | VERIFICADO |
| Regla exacta del aviso con el pronóstico de 24 horas | Cómo entra la lluvia pronosticada en el ILA o en el árbol. | — | Sin dato verificado. No se encontró nota técnica pública. |
| Unidad espacial actual | Los polígonos del aviso de 2026 son mucho más chicos que las cuencas de 118 km². En el archivo del 26-nov, la mitad de los rectángulos envolventes mide 0,8 km × 1,0 km o menos; el 10 % mayor pasa de 14 km. El texto de la capa habla de «zonas identificadas». Las mismas geometrías se repiten el 10-dic y el 13-dic con niveles distintos. | Cálculo propio sobre los ZIP de 26-nov, 10-dic y 13-dic | VERIFICADO (cálculo propio) |
| Limitaciones dichas por los autores | SILVIA «only considers antecedent rain as a triggering factor». Sus umbrales son globales y «must be updated and adjusted to regional thresholds estimated from monitored events». Registro de eventos para calibrar: 229 (63 en 2017, 42 en 2018, 124 en 2019). | EGU2020, p. 12-13 | VERIFICADO |

Documentos que no se pudieron leer:
- Presentación de SENAMHI alojada en el MEF (2020), https://www.mef.gob.pe/reactivacioneconomica/views/documentos/14112020_Senamhi_05112020_UFC.pdf. El sitio bloqueó la descarga automática. Según el buscador, describe el mismo esquema (ILA de 7 días, P90/P95/P99, árbol de decisión). NO VERIFICADO.
- Curso «Protocolo SAT y herramienta Aviso activación de quebradas» del campus virtual de SENAMHI: un PDF de 2,3 MB y un video. https://campusvirtual.senamhi.gob.pe/mod/resource/view.php?id=207. Pide iniciar sesión y no se creó cuenta. Sin leer.
- Resumen de EGU2020-10970, DOI https://doi.org/10.5194/egusphere-egu2020-10970. Leído en https://meetingorganizer.copernicus.org/EGU2020/EGU2020-10970.html: matriz de 3 clases de susceptibilidad (S1-S3) por 3 de lluvia (L1-L3), con tres clases de peligro, «from P1 (low hazard) to P3 (high hazard)». VERIFICADO.

### 1.5 Qué cubre el aviso en Piura: tres días revisados

Se bajaron los archivos diarios oficiales y se leyeron con un lector propio de DBF y SHP. El total de polígonos de Piura del 13-dic (249) coincide con el conteo de la bitácora del observatorio para ese día. Eso indica que el ZIP y la capa del GeoServer traen lo mismo.

| Fecha del aviso | Polígonos (Perú) | Polígonos (dpto. Piura) y niveles | Distritos de Piura con aviso | En Piura, Castilla, Veintiséis de Octubre o el Bajo Piura | Polígono más cercano al centro de Piura |
|---|---|---|---|---|---|
| 26-nov-2026 | 3 948 | 284 (N2 14, N3 125, N4 145) | Provincias de Ayabaca, Huancabamba, Morropón; Las Lomas (14 N3, 5 N4); Lancones (1) | **Ninguno** | 75 km (Frías, Ayabaca) |
| 10-dic-2026 | 4 990 | 587 | Además de los anteriores: Tambogrande (16), Chulucanas (6), Sullana (3), Marcavelica (25), Talara (54) | **Ninguno** | 55 km (Las Lomas) |
| 13-dic-2026 | 1 190 | 249 (N2 190, N3 49, N4 10) | Ayabaca 102, Piura (Las Lomas 31, Tambogrande 13), Huancabamba 43, Sullana 26, Talara 17, Morropón 17 | **Ninguno** | 55 km (Las Lomas) |

URL: https://www.senamhi.gob.pe/load/aq-aviso-shape/aq_2026-11-26.zip, `.../aq_2026-12-10.zip`, `.../aq_2026-12-13.zip`. VERIFICADO (cálculo propio; centro de referencia: −5,19, −80,63).

Lectura (del investigador):
- Las noches del 26-nov y del 10-dic hubo inundación urbana fuerte en Piura (ver §3). El aviso de quebradas no tenía polígonos en la ciudad ni en el Bajo Piura.
- Lo más probable es que sea estructural. La versión de 2020 excluía las zonas de pendiente menor a 4,1° y las de susceptibilidad muy baja, y la ciudad y el Bajo Piura son planos. Con solo tres días revisados no se puede afirmar que nunca haya polígonos ahí.
- El 10-dic, el COEN reportó crecida de las quebradas Cieneguilla y Cola del Alacrán, en la ciudad de Sullana (§3). Los tres polígonos del distrito de Sullana estaban a unos 30-35 km al noreste de la ciudad de Sullana (−4,70 a −4,74; −80,41 a −80,45), no sobre esas quebradas.
- La capa trae el campo `respons`, con el usuario del analista que emitió el aviso. No conviene publicarlo: el pipeline no lo guarda.

### 1.6 Discrepancias y cuidados

- **Nivel 3 («naranja»).** INDECI y el mapa oficial dicen «severidad fuerte». La capa dice «magnitud moderada», igual que el Nivel 2 (archivo del 26-nov). Para el significado, conviene usar el texto de INDECI y del mapa, y mostrar el texto de la capa tal cual, sin reinterpretarlo.
- **«Nivel 1».** En el mapa es «BLANCO». En el esquema de SILVIA, la salida sin condiciones es verde. La capa nunca trae Nivel 1.
- **Escala de peligro.** El resumen de EGU2020 habla de P1 a P3 como peligro bajo a alto. La presentación los llama «moderate», «strong» y «extreme». El aviso usa amarillo, naranja y rojo. Son la misma escala de tres pasos con nombres distintos.
- **El aviso no nombra la quebrada.** Para poner nombres habría que cruzar los polígonos con otra fuente (§2). En la ciudad no hace falta, porque no hay polígonos.

---

## 2. Geometría citable de quebradas y drenes (ciudad y Bajo Piura)

Recuadro de trabajo: latitud −5,75 a −5,05; longitud −80,95 a −80,45 (de Piura y Castilla a Sechura).

### 2.1 Cuadro de fuentes

| Fuente | Qué cubre en la zona | Geometría y formato | Acceso sin cuenta | Licencia | Fecha | ¿Sirve para dibujar trazados? | Marca |
|---|---|---|---|---|---|---|---|
| SENAMHI, capa del aviso (`g_acti_quebrada:view_av_activ_qdra`; ZIP diarios en `www.senamhi.gob.pe/load/aq-aviso-shape/`) | Nada en la ciudad ni en el Bajo Piura en los 3 días revisados | Polígonos, WGS84 (EPSG:4326), shapefile en ISO-8859-1 | Sí | No declarada | Diario | Sí, para la sierra y el resto de Piura; en la ciudad no hay nada que dibujar | VERIFICADO |
| ANA, **Límites de fajas marginales** (`ONRH/Limites_Fajas_Marginales_Consolidado`, capa 117) | Quebrada El Gallo (R.D. 2620-2015, ambas márgenes, 0,76 y 0,79 km); Alto El Gallo (R.D. 1080-2022, ambas márgenes, 1,49 y 1,52 km); Pajaritos (R.D. 2369-2018, 1432-2021 y 0667-2022, margen izquierda, 0,35 a 0,83 km); río Piura (R.D. 827-2018 y 1264-2021) | Polilíneas del límite de la faja marginal; consulta ArcGIS REST con salida JSON | Sí | Ninguna declarada (campo de copyright vacío) | Según la resolución, 2015-2022 | **Sí, como corredor oficial de la quebrada** (los límites, no el eje). Tramos cortos | VERIFICADO |
| ANA, **Faja Marginal** (puntos; `Público/FajaMarginal`, capa 127) | 1 370 hitos en el recuadro; suma resoluciones más nuevas que la capa de líneas: Pajaritos R.D. 1119-2025, 2437-2025 y 1500-2026; laguna Coscomba R.D. 0046-2026 y 0438-2026 | Puntos con progresiva, margen y ancho | Sí | Copyright «ANA - DSNIRH»; sin licencia | 2015-2026 | Como apoyo: los hitos de una margen se pueden unir | VERIFICADO |
| ANA, **Drenes** (`Público/Drenes`, capa 0) | 66 registros: Dren Sechura (principal, 67 414 m), D.S.13.08 (principal, 57 000 m, nace en la progresiva 13+080 del Dren Sechura) y drenes secundarios por distrito, desde Piura hasta Sechura. Casi todos en estado «Malo» (inventario 2021) | **Solo puntos**, con las coordenadas UTM de inicio y fin en atributos | Sí | No declarada | Inventario 2021, cargado en 2023 | **No.** Sirve para nombrar y ubicar, no para dibujar | VERIFICADO |
| ANA, **Ríos y quebradas** (`Público/Rios`, capa 37; red Pfafstetter de 2018) | Solo 2 elementos en el recuadro: río Piura y quebrada La Soledad | Polilíneas | Sí | Créditos a «DCERH-ANA», «30 enero 2018» | 2018 | No, para la ciudad | VERIFICADO |
| ANA, **Puntos críticos** (`Público/PuntosCriticos`, capa 125) | Quebrada «De Pajarito», Veintiséis de Octubre (2025, peligro alto); quebradas El Parque, Elías Fernández, Yapato 1 y Yapato 2 (Yapato, La Unión, 2018); quebradas Cautivo, San José y Chalaco (Vice, 2018-2020); muchos puntos del río Piura (2019-2026) | Puntos | Sí | No declarada | 2018-2026 | No; sirve para marcar | VERIFICADO |
| ANA, **Eventos y emergencias hídricas** (capa 107) | 4 eventos en el recuadro, entre ellos el del 27-nov-2026 (§3) | Puntos | Sí | No declarada | 2023-2026 | No | VERIFICADO |
| INGEMMET, GEOCATMIN `SERV_PELIGROS_GEOLOGICOS` (capa 0: inventario; capa 2: zonas críticas) | 11 puntos de inventario (2009). En Castilla: «Quebrada de Pampa Papayo» y «Alto Mirador» (fuente GA32, *Riesgos geológicos en las regiones Piura y Tumbes*). 4 zonas críticas (Boletín C 52), todas sobre el río Piura | Puntos | Sí (consulta pública de las capas, sin token) | No declarada | 2009-2013 | No | VERIFICADO |
| INGEMMET, Informe A6787 (Niño Costero 2017, ciudad de Piura, tramo Los Ejidos-La Unión) | Fichas de flujos en quebradas de Castilla, Catacaos, La Arena y La Unión (§3). Cartografía a escala 1:5 000 | **Mapas en PDF** (imagen); sin capa descargable encontrada | Sí, por SIGRID: https://sigrid.cenepred.gob.pe/sigridv3/documento/3969/descargar | No declarada | 2017 (PDF creado en feb-2018) | Solo para digitalizar a mano, citando | VERIFICADO |
| INGEMMET, Informe A7462 (zonas críticas, FEN 2023-2024, Piura; 265 p.) | Zonas críticas por tipo de peligro y provincia | PDF | Sí, pero pesa 42,5 MB: https://sigrid.cenepred.gob.pe/sigridv3/documento/17020/descargar | — | 2023-2024 | No se bajó (pasa el límite de 20 MB) | NO VERIFICADO |
| INGEMMET, Informe A7763 (inundación en la quebrada El Gallo, Castilla, may-2026) | Unas 10 ha de peligro alto; tirante de hasta 1,30 m modelado (según prensa) | PDF | El repositorio (https://hdl.handle.net/20.500.12544/5424) bloquea la lectura automática (Anubis) | — | may-2026 | — | NO VERIFICADO (solo por El Tiempo, 2-jul-2026 y 5-jul-2026) |
| IGP, Informe Técnico N.° 031-2025/IGP, *Evaluación hidrodinámica de la quebrada El Gallo* | Cauce de unos 2,5 km, entre UTM N 9 424 500-9 428 000 y E 543 000-545 500; mapa de inundación para periodo de retorno de 100 años | PDF con mapas | Sí: https://sigrid.cenepred.gob.pe/sigridv3/documento/21179/descargar | No declarada en el PDF; el IGP invita a «descargar y compartir» desde REGEN | oct-2025 | Para ubicar y contrastar | VERIFICADO |
| CENEPRED, SIGRID (visor) | Capas de peligro y riesgo | Visor; «Extracción de datos» en .gdb o .shp | **No para el público.** El usuario público va «sin permiso para la descarga de capas» (Manual de usuario, p. 6: https://sigrid.cenepred.gob.pe/sigridv3/docs/MANUAL-DE-USUARIO-DEL-SIGRID.pdf). Hace falta cuenta | — | — | No sin cuenta | VERIFICADO |
| INDECI-OEA, *Estudio Mapa de Peligros de la Ciudad de Piura*, vol. II, Anexos (jun-2009) | Nivelación de la quebrada El Gallo, con un BM llevado por la Av. Guardia Civil hasta el «inicio» de la quebrada y otro en su «entrega», cerca del aeropuerto; cotas de las lagunas Coscomba y Santa Julia; fotos de drenes urbanos: César Vallejo, Turquía, Gullman, Sechura, Los Cocos, 06 de Setiembre | PDF (anexos) | Sí: https://sigrid.cenepred.gob.pe/sigridv3/documento/3795/descargar (18,7 MB) | No declarada | 2009 | Para nombres e historia, no para trazados | VERIFICADO (p. 16-17, 31-33 y 394-399 del PDF) |
| ANIN, perfil de drenaje pluvial de Piura, Castilla, Veintiséis de Octubre y Catacaos | Conteo de 730 cuencas ciegas | No se encontró capa ni mapa público | — | — | 2026 | No | Conteo: VERIFICADO en prensa (El Tiempo, 4-jul-2026); capa: sin dato verificado |
| MVCS y municipalidades (Piura, Castilla, Veintiséis de Octubre, Bajo Piura) | Planes de drenaje, cuencas ciegas | No se encontró capa pública | — | — | — | No | Sin dato verificado |
| IGN, Carta Nacional 1:100 000 | Hidrografía general | El catálogo IGN 2025 la lista en DGN, DXF y DWG, según el buscador; no se confirmó descarga gratuita en SHP | — | — | — | Poco útil en terreno plano urbano | NO VERIFICADO |
| GEO GPS Perú | Redistribuye shapefiles (ríos, cuencas de ANA) | SHP | Sí | No declarada | Sin fecha | No: es un tercero, no la fuente | VERIFICADO (https://www.geogpsperu.com/2014/03/base-de-datos-peru-shapefile-shp-minam.html) |
| OpenStreetMap | Drenes urbanos, Dren 1308, Dren Sechura, «Dren Qda. El Gallo», «Quebrada Las Monjas» (ver 2.2) | Líneas | Sí | **ODbL** (https://www.openstreetmap.org/copyright); exige atribución | Ediciones de 2025-2026 | Sí, como base de dibujo, con atribución y con la advertencia de que es un mapeo comunitario incompleto | VERIFICADO |

URL base de ANA (ArcGIS REST, versión 11.3): https://geosnirh.ana.gob.pe/server/rest/services. Servicios citados: `ONRH/Limites_Fajas_Marginales_Consolidado/MapServer/117`, `P%C3%BAblico/FajaMarginal/MapServer/127`, `P%C3%BAblico/Drenes/MapServer/0`, `P%C3%BAblico/Rios/MapServer/37`, `P%C3%BAblico/PuntosCriticos/MapServer/125`, `P%C3%BAblico/EventosEmergenciasHidricas/MapServer/107`. Consultados el 15-dic-2026 con `query` y el recuadro de trabajo. Un intento de búsqueda de licencia en datosabiertos.gob.pe no encontró el conjunto de datos.

Problemas de calidad vistos en ANA:
- En la capa de líneas, varias quebradas tienen `NOMBRECUERPOAGUA` = «PIURA» (R.D. 0667-2022, 1080-2022, 1432-2021, 2620-2015). En la capa de puntos, esas mismas resoluciones dicen EL GALLO, ALTO EL GALLO o PAJARITOS. Hay que tomar el nombre de la capa de puntos o de la resolución.
- En el inventario de drenes, el Dren Sechura y el D.S.13.08 terminan en la misma coordenada este (539 639).
- La capa de líneas aún no tiene las resoluciones de Pajaritos de 2025 y 2026.

### 2.2 OpenStreetMap en la zona

Dos consultas a https://overpass-api.de/api/interpreter con `[timeout:60]` y el recuadro (−5,75, −80,95, −5,05, −80,45). Datos de OSM al 2026-12-15T19:37Z.
1. `way["waterway"~"^(stream|drain|ditch|canal|river)$"]["name"](bbox); out tags;`
2. Conteos por tipo y `out meta center` de los nombrados.

Conteo de vías por tipo, con o sin nombre: `stream` 39, `drain` 40, `ditch` 158, `canal` 206. Con nombre: 50 vías, contando los ríos.

| Nombre en OSM | Etiqueta | Vías (id) | Centro aproximado (lat, lon) | Última edición | Nota |
|---|---|---|---|---|---|
| Dren 1308 | canal (algunas `tunnel=culvert`) | 539621231, 736786834, 541493787, 736787091, 539997414, 539997415, 539997416, 542273616, 486245397 | −5,267 a −5,457; −80,639 a −80,708 | feb-abr 2026 | Trazado parcial; no llega a la ciudad |
| Dren Sechura | canal (una con `usage=irrigation`) | 1503406055, 1103040363, 1503406054, 535817817 | −5,337 a −5,421; −80,72 a −80,76 | 2025-2026 | Parcial. La etiqueta de riego parece un error |
| Canal Biaggio Arbulú | canal | 255359743, 1503406052, 1503406053, 242528225, 88816898 | −5,20 a −5,53 | 2026 | Canal de riego, no dren |
| Dren Qda. El Gallo | stream, `intermittent=yes` | 1474771117, 1474771118, 1474771119 | −5,187 a −5,195; −80,597 a −80,602 | feb-jul 2026 | Coincide con la ubicación del IGP y con la faja de ANA (R.D. 2620-2015: −5,189 a −5,194; −80,598 a −80,601) |
| Quebrada Las Monjas | canal | 121100641 | −5,1388; −80,6967 | jul-2026 | Cerca de los tramos de faja de Pajaritos de ANA (−5,132 a −5,157; −80,685 a −80,694). **Puede ser el mismo cauce con otro nombre; hay que verificarlo** |
| Dren Petroperú | stream, intermitente | 1474771101 a 1474771105 | −5,178 a −5,189; −80,665 a −80,667 | 2026 | — |
| Dren Petroperú (Colector Este) | canal | 1193429851 | −5,1985; −80,6658 | feb-2026 | — |
| Dren Maldonado (alt_name «Dren Petroperú (Colector Oeste)») | canal | 1420818511 a 1420818513 | −5,18 a −5,19; −80,68 a −80,70 | 2026 | — |
| Dren Peredes Maceda (alt_name «Dren Petroperú (Colector Oeste)») | stream | 1190424450 | −5,1803; −80,6868 | ago-2026 | ¿«Paredes Maceda»? |
| Dren Sullana | canal | 201136407 | −5,2156; −80,6483 | feb-2026 | Una sola vía |
| Dren 66 | canal | 736781226, 736781227, 542274958 | −5,214 a −5,224; −80,662 | 2025 | — |
| Dren Telefonica | stream | 1474771110 a 1474771112 | −5,182 a −5,188; −80,678 a −80,681 | feb-2026 | — |
| Dren ENACE / Dren 06 de setiembre | stream | 1474771107 / 1474771113 | −5,1798; −80,6888 / −5,2062; −80,6331 | 2026 | — |
| Dren Japón / Dren Pluvial Vallejo Japon / Dren Marcavelica | drain | 400867416 / 397162898 / 1566951591 | −5,195 a −5,203; −80,649 a −80,660 | 2025-2026 | — |
| Sifón Piura | canal, culvert | 397310321 | −5,2298; −80,6502 | 2025 | — |

No aparecen en OSM con nombre: quebrada Pajaritos, quebrada Terela, quebradas de Yapato (La Unión), Cumbibirá/Buenos Aires (Catacaos), drenes Gullman, Turquía, César Vallejo y Los Cocos. Tampoco hay ninguna vía etiquetada como cuenca ciega. Casi todas las ediciones son de tres usuarios (ecortezm, El Surquillano, BigKev97) en 2025-2026, y solo 2 de las 50 vías tienen `source`.

Enlaces de ejemplo: https://www.openstreetmap.org/way/539621231 (Dren 1308), https://www.openstreetmap.org/way/1474771117 (Dren Qda. El Gallo), https://www.openstreetmap.org/way/121100641 (Quebrada Las Monjas).

### 2.3 Qué tan confiable es cada geometría para dibujar

- **Polígonos del aviso de SENAMHI**: oficiales y diarios. Son la única geometría que corresponde al estado de la página. En la ciudad no hay polígonos.
- **Faja marginal de ANA (líneas)**: oficial, con resolución y fecha. Cubre tramos de 0,35 a 1,5 km de El Gallo, Alto El Gallo y Pajaritos. Marca el límite legal de la faja, no el eje del cauce. Sirve para dibujar «zona de la quebrada» con su resolución como cita. La licencia no está declarada; conviene citar «Fuente: ANA, R.D. N.° …».
- **OSM**: útil para drenes urbanos y para el Dren 1308 y el Dren Sechura en el Bajo Piura. Está incompleto (el Dren 1308 no llega a la ciudad; el Dren Sullana es una sola vía), tiene nombres dudosos y no declara fuente. Se puede usar con atribución ODbL y con una nota de que es mapeo comunitario.
- **ANA, drenes (puntos)**: oficial, pero solo da puntos de inicio. Sirve para nombrar drenes secundarios y su estado («Malo»), no para trazarlos.
- **INGEMMET, IGP e INDECI-OEA (PDF)**: autoridad técnica alta, pero sin capas descargables encontradas. Habría que digitalizar a mano, con cita.

---

## 3. Historial: quebradas, cuencas ciegas y drenes

Se revisó primero `docs/impactos-historicos.md`. Lo que ya estaba ahí se marca «VERIFICADO en impactos-historicos.md» y no se repite en detalle.

### 3.1 1983

| Fecha | Lugar | Qué pasó | Fuente | Marca |
|---|---|---|---|---|
| 28-30 ene-1983 | Piura y Castilla | Lluvias que «ya habían causado inundaciones en buena parte de Piura y Castilla» (crónica) | El Peruano, 9-abr-2023, https://www.elperuano.pe/noticia/209618-el-nino-mas-majadero-fue-el-de-1983-cronica | VERIFICADO (prensa); ya en impactos-historicos.md |
| 1983 (sin fecha) | Castilla, quebrada El Gallo | «Según residentes de la zona, durante los años 1983, 1998 y 2017, las lluvias provocaron importantes crecidas en el cauce de la quebrada El Gallo» | IGP, Informe Técnico N.° 031-2025, p. 8 | VERIFICADO (testimonio recogido por el IGP) |
| 1983 | Bajo Piura | Lluvias en el valle, «donde la pendiente muy reducida del río no permitieron el escurrimiento natural» | ANA-DEPHM, p. 73 | VERIFICADO en impactos-historicos.md |
| 1983 | Drenes y cuencas ciegas con nombre | — | — | Sin dato verificado |

### 3.2 1998

| Fecha | Lugar | Qué pasó | Fuente | Marca |
|---|---|---|---|---|
| 1998 | Ciudad de Piura | Inundación sobre todo pluvial, por falta de capacidad de los drenes, «que además estuvieron cerrados durante las crecidas» | ANA-DEPHM, p. 73 | VERIFICADO en impactos-historicos.md |
| 1998 | Sechura | «desborde del dren Sechura con daños menores» | CAF (2000), p. 62 y 164 | VERIFICADO en impactos-historicos.md |
| 1998 | Sullana | Desborde del canal Vía por las quebradas; 900 familias damnificadas | CAF (2000), p. 62 | VERIFICADO en impactos-historicos.md |
| 1998 | Castilla, quebrada El Gallo | Crecida, según residentes | IGP 031-2025, p. 8 | VERIFICADO (testimonio) |
| 1998 | Cuencas ciegas con nombre | — | — | Sin dato verificado |

### 3.3 2017 (Niño Costero)

INGEMMET no da fechas exactas por ficha; son eventos de la temporada de lluvias (feb-abr 2017). Fuente: INGEMMET, Informe A6787, cuadro de peligros (FLUJOS / INUNDACIÓN), p. 114-117 (coinciden con la numeración impresa): https://sigrid.cenepred.gob.pe/sigridv3/documento/3969/descargar. El cuadro está a dos columnas. La asignación de cada descripción a cada código sigue el orden del texto del PDF.

| Lugar (distrito) | Código | Qué pasó (texto de INGEMMET) | Página | Marca |
|---|---|---|---|---|
| Tacalá (Castilla), quebrada El Gallo | 2B-30 | «Inundación de viviendas en la zona de Tacalá». Flujos «que discurrieron por la quebrada El Gallo que inunda viviendas en el sector de Tacalá». Recomienda «Encauzamiento de la quebrada El Gallo con enrocados o gaviones» y reubicar viviendas construidas dentro de la quebrada | 116-117 | VERIFICADO |
| A.H. Almirante Grau (Castilla), Dren 1308 | 2B-29 | «Socavamiento y profundización del dren 1308». Caudales con material fino «discurrieron por el dren 1308, que socavaron bordes de canal, se produjeron desbordes». Flujo hacia las viviendas de la Mz. A | 116 | VERIFICADO |
| Chapayra (Castilla) | 2B-28 | «Formación de flujo de lodo y agua excepcional … cruzó la carretera interrumpiendo el tránsito de personas y vehículos»; cárcavas que ponen en peligro cimientos | 116 | VERIFICADO |
| Terela (Castilla) | 2B-27 | «Flujo de lodo y agua excepcional formado por las fuertes lluvias, intercepta carretera»; «Destrucción de puente peatonal de madera» | 115 | VERIFICADO (por el orden de columnas) |
| San Rafael y La Obrilla (Castilla) | 2B-26 | Escorrentía que produjo «socavación de calles por la formación de surcos y Cárcavas»; flujos de lodo y arena por una torrentera seca que cruza la carretera | 115 | VERIFICADO |
| Yapato-Tablazo (La Unión) | 2B-25 | «dos torrenteras de corto recorrido … que atraviesan el poblado»; erosión de veredas y socavamiento de cimientos | 115 | VERIFICADO (por el orden de columnas) |
| Cumbibirá y Buenos Aires (Catacaos) | 2B-23 | Lluvias que «reactivaron quebradas secas que se activan solo con eventos de El Niño»; los flujos «inundaron y cortaron el tránsito entre poblados» | 114 | VERIFICADO |
| Santa Rosa de Chochoya (La Arena) | 2B-24 | «Quebrada seca de corto recorrido reactivada con flujos de lodo y agua»; cortó el tránsito y colmató un canal de riego | 114 | VERIFICADO |
| Castilla, quebrada El Gallo | — | Crecida según residentes | IGP 031-2025, p. 8 | VERIFICADO (testimonio) |
| Cura Mori | — | El plan distrital atribuye daños al «desborde del Dren 1308» (p. 14). El SINPAD (emergencia 00086087) indexó: «…SE EMPEZO A DESBORDAR EL RIO PIURA PRODUCTO DE LA ROTURA DEL DIQUE DE LA MARGEN IZQUIERDA Y DREN 1308» | PPRRD Cura Mori; SINPAD | Plan: VERIFICADO en impactos-historicos.md. SINPAD: NO VERIFICADO (la página daba 404 el 28-nov-2026, según `docs/tiempos-transito.md`) |
| Sechura | — | Carretera Sechura-Bayóvar cortada por una quebrada | INDECI, *Compendio 2017*, p. 28 | VERIFICADO en impactos-historicos.md |

### 3.4 2023 (ciclón Yaku y Niño Costero)

| Fecha | Lugar | Qué pasó | Fuente | Marca |
|---|---|---|---|---|
| al 23-mar-2023 (reporte del COER) | Cura Mori | «se han activado aproximadamente 50 cuencas ciegas, algunas de ellas se encuentran en los sectores de Cucungará, A.H. y pueblos aledaños a la panamericana»; 6 motobombas | INDECI, Informe de Emergencia N.° 763, p. 29: https://portal.indeci.gob.pe/wp-content/uploads/2023/03/INFORME-DE-EMERGENCIA-N%C2%BA-763-27MAR2023-LLUVIAS-INTENSAS-EN-EL-DEPARTAMENTO-DE-PIURA-55.pdf | VERIFICADO (cifra ya en impactos-historicos.md; el detalle de Cucungará es nuevo) |
| ídem | Castilla | «Se activaron aproximadamente 4 cuencas ciegas. Se activó la quebrada natural de Terela»; la municipalidad envió maquinaria pesada y una motobomba | IE 763, p. 29 | VERIFICADO |
| ídem | Catacaos, El Tallán, Veintiséis de Octubre, Piura | Unas 35, 12, 3 y 2 cuencas ciegas activadas | IE 763, p. 29 | VERIFICADO |
| 24-mar-2023 | Veintiséis de Octubre | Aniego de unos 1,50 m en la av. Los Algarrobos | IE 763, p. 26 | VERIFICADO en impactos-historicos.md |
| mar-2023 | Castilla, quebrada El Gallo | Lluvia de referencia «hasta 94,5 milímetros por día»; INGEMMET modela hasta 1,30 m de tirante para un evento similar | El Tiempo, 2-jul-2026 y 5-jul-2026, sobre el Informe A7763 | NO VERIFICADO (no se leyó el informe) |
| 2-abr-2023, 11:00 | Piura, Castilla, Veintiséis de Octubre, Catacaos | Tormenta eléctrica, calles y viviendas inundadas; «se acumula 85mm, estación Corpac» | ANA, capa de eventos (107) | VERIFICADO (dato del servicio de ANA) |
| noche del 2-abr-2023 | Piura | 93,3 mm en Miraflores; calles inundadas «hasta un metro de altura» | Correo, 4-abr-2023, https://diariocorreo.pe/peru/fenomeno-el-nino-piura-soporto-la-peor-lluvia-desde-1998-noticia/ | VERIFICADO (prensa) |
| 2 y 4-abr-2023 | Cuencas ciegas de Piura, Castilla, Veintiséis de Octubre y Catacaos | Agua de «0.6 a 1 m de altura» | Defensoría, NP 224 | VERIFICADO en impactos-historicos.md |
| 20-mar-2023 | Sechura | Desborde de la laguna La Niña; carretera Bayóvar-Chiclayo destruida | IE 2186 | VERIFICADO en impactos-historicos.md |
| Resto de Piura, mar-2023 | Canchaque (Huancabamba) | Quebrada Limón activada el 15-mar a las 23:15, con daños a personas, viviendas y un puente; quebrada Chirigua el 12-mar, con erosión de la vía Canchaque-Piura | IE 763, p. 1 | VERIFICADO |
| Resto de Piura, feb-mar 2023 | Sondorillo, Lancones, San Miguel de El Faique, Chulucanas | Muertes por «Ahogamiento en quebrada» (25-feb, 8-mar, 11-mar y 24-mar) | IE 763, p. 7 | VERIFICADO |
| Resto de Piura, 2023 | Malingas (Tambogrande) | «la activación de la quebrada Carneros obligó a la población local a utilizar botes» | Mongabay, 23-mar-2023, https://es.mongabay.com/2023/03/desbordes-inundaciones-por-lluvias-en-piura-peru/ | VERIFICADO (prensa) |

### 3.5 2026 (temporada en curso)

| Fecha | Lugar | Qué pasó | Fuente | Marca |
|---|---|---|---|---|
| 20-oct-2026, 06:00 | Veintiséis de Octubre (sector «Los Dos Grifos»), Castilla, Piura | «aniegos y calles inundadas en puntos críticos» | ANA, capa de eventos (107) | VERIFICADO (dato del servicio de ANA) |
| 26-nov-2026 | Castilla → Veintiséis de Octubre → Piura | La lluvia empezó en Castilla y siguió a Veintiséis de Octubre y Piura. Agua de «unos 20 centímetros» en calles del centro, el mercado de Castilla y la plaza Tres Culturas. En la urb. El Bosque (Castilla), vecinos dicen que el agua estancada hizo colapsar un desagüe (no se nombra el dren) | Caretas, 26-nov-2026, https://caretas.pe/?p=847279 | VERIFICADO (prensa) |
| 26-nov-2026 | Sierra de Piura (Morropón, Ayabaca, Huancabamba) | «al menos diez quebradas se activan en la región» (sin nombres); accesos a Huancabamba, Canchaque y Huarmaca afectados | Caretas, 26-nov-2026 | VERIFICADO (prensa) |
| Aviso del 26-nov-2026 | Ciudad y Bajo Piura | **Sin polígonos de aviso de quebradas**; el más cercano, a 75 km | SENAMHI, aq_2026-11-26.zip (§1.5) | VERIFICADO |
| 26-28 nov-2026 | Ciudad de Piura | Inundación urbana por lluvia de 117-163 mm, sin drenaje pluvial, no por el río | `docs/fuentes-datos-rio-piura.md`, l. 40 (fuentes allí) | Del observatorio; no releído |
| 27-nov-2026, 06:00 | Distrito de Piura | «Inundación por saturación de suelo para drenaje en el distrito de Piura»; daños en viviendas, infraestructura educativa, local público e infraestructura de transporte | ANA, capa de eventos (107) | VERIFICADO (dato del servicio de ANA) |
| corte del 27-nov-2026, 17:00 | Piura, Castilla, Veintiséis de Octubre | «registran más de 12 000 personas afectadas por las lluvias intensas e inundaciones» | Defensoría, *Reporte Defensorial de Riesgos y Desastres* N.° 001-2026, https://www.defensoria.gob.pe/wp-content/uploads/2026/11/Reporte-Defensorial-de-Riesgos-y-Desastres-N.%C2%B0-001-2026.pdf | VERIFICADO |
| 30-nov-2026 | Piura (El Chilcal, La Molina II, Ignacio Merino) | El MVCS terminó de evacuar el agua de estos puntos críticos tras dos días, con motobombas y SARE | El Peruano, 30-nov-2026, https://elperuano.pe/noticia/309994-piura-logran-retirar-aguas-acumuladas-en-los-puntos-mas-criticos | VERIFICADO (prensa oficial) |
| 30-nov-2026 | Región Piura | «Around 2,000 homes were affected» (evaluación preliminar de INDECI, sin desglose); puesto de comando en la av. Andrés A. Cáceres con av. Vice | Andina, 30-nov-2026, https://andina.pe/agencia/noticia-peru-emergency-in-piura-as-heavy-rains-leave-around-2000-homes-affected-1102037.aspx | VERIFICADO (prensa oficial) |
| 26-28 nov-2026 | Cuencas ciegas o drenes con nombre en la ciudad o el Bajo Piura | — | — | Sin dato verificado |
| 10-dic, 07:00 a 11-dic, 06:00 | Piura (estación Miraflores) | 142,8 mm; 48,1 mm a las 15:00, 23,1 mm a las 20:00 y 48,5 mm a las 21:00 | El Peruano, 11-dic-2026, https://elperuano.pe/noticia/310806-piura-soporto-lluvias-extremas-con-1428-litros-de-agua-por-metro-cuadrado-en-menos-de-24-horas | VERIFICADO (prensa oficial, citando a SENAMHI) |
| 10-11 dic-2026 | Sullana | Crecida de las quebradas Cieneguilla y Cola del Alacrán; desborde del canal Vía; agua en el mercado de Bellavista (según el COEN) | El Peruano, 11-dic-2026 | VERIFICADO (prensa oficial) |
| 10-11 dic-2026 | Lancones | «la creciente de una quebrada destruyó el puente Cabrería» | El Peruano, 11-dic-2026 | VERIFICADO (prensa oficial) |
| 10-11 dic-2026 | Sechura (A.H. Nueva Esperanza) | El Ejército drena «las cuencas ciegas» con motobomba | El Peruano, 11-dic-2026 | VERIFICADO (prensa oficial) |
| Aviso del 10-dic-2026 | Ciudad y Bajo Piura | Sin polígonos; 3 en el distrito de Sullana, a unos 30-35 km al noreste de la ciudad de Sullana | SENAMHI, aq_2026-12-10.zip | VERIFICADO |

### 3.6 Contexto: cuencas ciegas y drenes de la ciudad

- ANIN, estudios del perfil de drenaje pluvial: «se detectaron 730 cuencas ciegas en Piura, Castilla, Veintiséis de Octubre y Catacaos». Piura y Veintiséis de Octubre: 342, de ellas «18 tienen un sistema de drenaje». Castilla: «245 puntos vulnerables de inundación», 12 con drenaje. Catacaos: «unas 104», 7 con evacuación. Las cifras por distrito suman 691, no 730. Fuente: El Tiempo, 4-jul-2026, https://eltiempo.pe/local/mas-de-700-cuencas-ciegas-amenazan-a-piuranos/. VERIFICADO (prensa). No se encontró mapa ni lista pública.
- La quebrada El Gallo «no cuenta con un canal de salida permanente, forma una cuenca ciega donde se acumulan las aguas de escorrentía». Se estima que «cerca de 800 familias resultan afectadas» en lluvias intensas. Atraviesa los AA. HH. Tacalá, Cossío del Pomar, Almirante Miguel Grau y Villa Integración, entre otros, y «desemboca en el canal DREN 1308». IGP 031-2025, p. 8 (https://sigrid.cenepred.gob.pe/sigridv3/documento/21179/descargar). VERIFICADO.
- Drenes urbanos fotografiados en 2009 como colmatados u obstruidos: César Vallejo y Turquía (Los Polvorines), Gullman (Santa Ana y el coliseo), Sechura («totalmente colmatado por vegetación»), Los Cocos (av. Sullana) y 06 de Setiembre. INDECI-OEA, *Mapa de Peligros de la Ciudad de Piura*, vol. II, p. 394-399 del PDF. VERIFICADO.
- Historia de activación de quebradas en Sullana: «Sullana: Bella Vista, Cieneguillo, Cola de Alacrán … Inundación por activación de quebradas». La fuente no da año. SENAMHI, *Inventario de datos de eventos de inundaciones del Perú*, p. 32 del PDF, https://www.senamhi.gob.pe/load/file/01401SENA-99.pdf. VERIFICADO.

---

## Qué se puede usar ya en el sitio

1. **Escala del aviso.** Nivel 2 = amarillo (moderada), Nivel 3 = naranja (fuerte), Nivel 4 = rojo (extrema), con los textos de INDECI y del mapa oficial (§1.2). Ausencia = «sin aviso», en neutro y no en verde.
2. **Vigencia.** «Aviso de corto plazo, válido 24 horas desde las 13:00 del día de emisión» (§1.3). Conviene mostrar el número del aviso y la fecha de la capa.
3. **Explicación del método en una frase.** «SENAMHI cruza la lluvia de los últimos 7 días y la pronosticada para las próximas 24 horas con la susceptibilidad del terreno a huaicos (mapa de INGEMMET). No mide caudal en las quebradas ni dice cuándo bajará un huaico.» Fuentes: §1.1 y §1.4.
4. **Advertencia obligatoria para la ciudad y el Bajo Piura.** «El aviso de quebradas de SENAMHI no cubre las cuencas ciegas ni los drenes de Piura, Castilla, Veintiséis de Octubre ni el Bajo Piura. Allí el peligro es la lluvia sobre terreno plano: mire el aviso de lluvias.» La base son las tres fechas revisadas (§1.5).
5. **Geometría oficial para dibujar quebradas urbanas.** Líneas de faja marginal de ANA para El Gallo (R.D. 2620-2015), Alto El Gallo (R.D. 1080-2022) y Pajaritos (R.D. 2369-2018, 1432-2021 y 0667-2022), citando cada resolución. Sin licencia declarada: citar a ANA y no presentarlo como dato propio.
6. **Drenes.** Trazados de OSM (ODbL, con atribución «© colaboradores de OpenStreetMap») para el Dren 1308, el Dren Sechura y los drenes urbanos. Nombres y estado de los drenes secundarios del Bajo Piura desde el inventario de ANA (2021).
7. **Historial citable** para fichas por lugar: Castilla (El Gallo-Tacalá, Terela, Chapayra, La Obrilla y Almirante Grau-Dren 1308, en 2017; Terela en 2023), Catacaos (Cumbibirá-Buenos Aires, 2017), La Arena (Santa Rosa de Chochoya, 2017), La Unión (Yapato, 2017), conteos de cuencas ciegas de 2023, y nov y dic de 2026 (§3).

## Qué falta

1. **Regla exacta del aviso** (cómo entra el pronóstico de 24 horas) y unidad espacial actual. No hay nota técnica pública. Opciones: el curso del campus virtual de SENAMHI (requiere cuenta) o pedirlo a la Dirección de Hidrología (el contacto del autor está en la presentación de EGU2020).
2. **Hora de publicación** del aviso: sin dato. Se puede medir sondeando la capa unas horas después de las 13:00, con la cadencia que ya usa el pipeline.
3. **Confirmar que la ciudad no tiene polígonos nunca**, y no solo en 3 días. Se puede hacer con los ZIP diarios de la temporada (unos 2 MB cada uno), y sirve para fijar el texto de la advertencia.
4. **Confirmar a ojo** la pestaña «BLANCO» del mapa oficial y la relación nivel-color.
5. **Capa de cuencas ciegas**: la ANIN contó 730, pero no hay mapa público. Pedirla a la ANIN, al MVCS (Programa Nacional de Saneamiento Urbano / SARE) o a las municipalidades.
6. **Informes INGEMMET A7763 (El Gallo, 2026) y A7462 (zonas críticas, 2023-2024)**: el primero está bloqueado por el repositorio y el segundo pesa 42,5 MB. Hay que leerlos a mano.
7. **Licencia de las capas de ANA y de INGEMMET**: no está declarada. Conviene preguntar o citar siempre la fuente.
8. **Quebrada Pajaritos frente a «Quebrada Las Monjas» de OSM**: verificar si son el mismo cauce antes de poner nombres.
9. **Dren 1308 y Dren Sechura completos**: ni ANA (solo puntos) ni OSM (tramos) dan el trazado entero desde la ciudad hasta Sechura. Fuente posible: Proyecto Especial Chira-Piura o la Junta de Usuarios del Medio y Bajo Piura.
10. **Nov-2026**: falta el Informe de Emergencia de INDECI con cifras por distrito y nombres de cuencas ciegas y drenes. El buscador no indexó `portal.indeci.gob.pe` para esas fechas. Tampoco hay dato verificado de drenes con nombre en 1983, ni de cuencas ciegas con nombre en 1983 y 1998.
