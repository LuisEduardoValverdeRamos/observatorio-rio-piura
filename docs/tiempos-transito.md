# Tiempos de tránsito: ríos Piura y Chira (capa 3: impacto → tiempo)

> **Revisión del 28-nov-2026, después de las auditorías de rigor y de metodología** (decisiones D32 y D33).
> - La cifra de 3 468 m³/s de 2017 es de la presa Los Ejidos, no de Sánchez Cerro. El pico de Tambogrande de 2017 tiene dos versiones: 3 160 m³/s a las 16:00 (tabla del PECHP en la tesis UNP) y 2 852 m³/s a las 14:00 (América TV).
> - Ñácara → ciudad: la lectura de "30-31 h" de este documento se basa en dos crecidas. Con 11 crecidas, la mediana entre picos es 21 h (extremos 14-37 h). La ciudad empieza a subir desde unas 10 h después de Ñácara. El sitio usa 10-36 h.
> - Ñácara → Tambogrande: el análisis de 27 crecidas da mediana 9 h (extremos 3-26 h), no 12-18 h.
> - Tambogrande → ciudad: lo observado es 7-18 h (5 crecidas, 2 de ellas en 7 h).
> - Los avisos SENAMHI 089-2019 y 092-2019 son pronósticos puntuales, no tiempos de tránsito medidos: el sitio ya no los usa para estimar llegadas.


Investigación documental cerrada el 28-nov-2026. Todas las fuentes se consultaron ese día. Las cifras van marcadas por tipo:

- **[oficial]**: documento de SENAMHI, ANA, PECHP, INDECI, COER u otra entidad pública.
- **[académica]**: tesis o estudio universitario o de consultoría técnica.
- **[prensa]**: nota periodística, aunque cite a un funcionario.
- **[cálculo del observatorio]**: operación propia sobre datos o documentos con fuente (distancias proyectadas, desfases entre picos). Es una estimación. No es un pronóstico oficial.

Formato: espacio como separador de miles y coma decimal. Horas en hora de Lima (UTC−5). En `pipeline/config/transit.yml` los números usan punto decimal porque así lo exige YAML.

---

## 0. Lo esencial

1. **La cifra "8-12 h de Ñácara a la ciudad" no tiene respaldo documental encontrado.** No aparece en ningún aviso, reporte, pronóstico ni nota de SENAMHI revisados. La única fuente hallada es una nota de *El Tiempo* (10-mar-2023) que no la atribuye a nadie. Las fuentes oficiales y los datos apuntan a más horas:
   - el aviso SENAMHI N° 089 (2019) implica **24 h**;
   - el jefe zonal de SENAMHI, citado por Andina (feb-2026), habló de **~36 h** para unos 220 m³/s;
   - los datos horarios de SENAMHI de dos crecidas de 2026 muestran **30-31 h** entre picos.

   Mientras SENAMHI DZ01 no la confirme por escrito, no conviene publicar "8-12 h" en el boletín. Hoy la usan la plantilla de CLAUDE.md §10 y la tabla de `fuentes-datos-rio-piura.md`.
2. **Tambogrande → ciudad.** Hay una tabla atribuida al PECHP, reproducida en una tesis de la UNP (2019). Da el tiempo según el caudal: 21,5 h a 100 m³/s, 9,6 h a 1 000 m³/s y 6,55 h a 3 000 m³/s. Entre 500 y 1 600 m³/s el rango es de 8 a 12 h. Puede que de ahí venga la cifra del punto 1, mal atribuida a Ñácara. Esto no está verificado. Los desfases observados son más largos que los de la tabla: 15,5-20 h en 2017 con datos del PECHP y 14-18 h en 2026 con datos de SENAMHI.
3. **Ciudad → Catacaos y el resto del Bajo Piura: sin dato verificado.** En 2017 el desborde empezó la misma mañana en la ciudad, en Catacaos y en Cucungará (Cura Mori), según INDECI. En una crecida grande, el aviso para el Bajo Piura tiene que salir de las estaciones de aguas arriba, no de la ciudad.
4. **Vacío de medición.** Entre la estación Puente Eguiguren y el mar hay unos **124 km de río sin ninguna estación**, medidos sobre el eje oficial de la ANA. Hasta la laguna La Niña son unos 74 km.
5. **Chira.** No se encontró ningún tiempo de tránsito publicado. Poechos regula el caudal, así que lo que llega al Bajo Chira depende de cómo opera el PECHP. Distancias oficiales: de Poechos a la presa Sullana, 40,91 km; de la presa Sullana al mar, 63 km.
6. **La API de SENAMHI devuelve series horarias de eventos pasados.** Se comprobó para marzo de 2023 (Ñácara y Tambogrande) y para febrero, marzo y noviembre de 2026. Para marzo de 2017 no devolvió datos. Eguiguren no tiene datos en marzo de 2023. Esto permite reconstruir crecidas pasadas sin esperar a que el archivo propio crezca.

---

## 1. Estaciones y puntos de referencia

### 1.1 Estaciones SENAMHI (coordenadas de la API)

Coordenadas de `GET /api/hydrology/stations/{code}` y de la capa WFS `g_dbphisis:estaciones_monitoreo` (consulta del 28-nov-2026). La columna "Progresiva" es un [cálculo del observatorio] que se explica en §1.3.

| Estación | Código | Río | Variable | Lat | Lon | UTM 17S (E, N) | Progresiva eje ANA 2014 (km desde el litoral) |
|---|---|---|---|---|---|---|---|
| Salitral | 47E067B6 | Piura | nivel (m) | −5,346 | −79,8376 | 628 796, 9 408 967 | ≈ 295 |
| Hacienda Barrios | 47E074C0 | Bigote (afluente) | caudal | −5,2899 | −79,6992 | – | afluente, no está sobre el eje |
| San Pedro | 47E08444 | Charanal (afluente) | caudal | −5,07954 | −80,0162 | – | afluente, no está sobre el eje |
| Puente Ñácara (Chulucanas) | 47E0415A | Piura | caudal | −5,112894 | −80,172974 | 591 667, 9 434 798 | ≈ 235 |
| Tambogrande | 47E0522C | Piura | caudal | −4,9369 | −80,3437 | 572 762, 9 454 275 | ≈ 193 |
| Puente Eguiguren (ciudad) | 210503 | Piura | caudal | −5,18792 | −80,625 | 541 559, 9 426 551 | ≈ 124 (123,7) |
| Pte. Int. Macará | 47E0C74E | Macará | caudal | −4,3927 | −79,9644 | – | – |
| El Ciruelo (Suyo) | 47E9177A | Chira | caudal | −4,299054 | −80,166993 | – | – |
| Alamor | 47E0D438 | Alamor | caudal | −4,47749 | −80,39788 | – | – |
| La Ardilla (Lancones) | 47E09732 | Chira | caudal | −4,4899 | −80,3906 | – | – |
| Lagartera | 47E0F2D4 | Chipillico | caudal | −4,7285 | −80,06956 | – | – |
| Pte. Simón Rodríguez (Amotape) | 47E0B1DE | Chira | caudal | −4,8801 | −81,0216 | – | – |

Fuentes: <https://servicios.senamhi.gob.pe/api/hydrology/stations?product=MONITORING> y <https://idesep.senamhi.gob.pe/geoserver/g_dbphisis/ows?service=WFS&version=1.0.0&request=GetFeature&outputFormat=application/json&typeName=g_dbphisis:estaciones_monitoreo&cql_filter=cod_zonal='01'>. La capa WFS lista 15 estaciones en la Dirección Zonal 01. Ninguna está sobre el río Piura aguas abajo de Eguiguren.

### 1.2 Puntos que no son estaciones SENAMHI

| Punto | Ubicación | Fuente |
|---|---|---|
| Puente Sánchez Cerro (estación del PECHP, serie desde 1926) | 5°11'55" S, 80°37'20" O; 23,3 msnm; cuenca de 7 790 km². Progresiva ≈ 122,6 km [cálculo del observatorio] | PNUD 98/018 – CTAR Piura, *Estudio para el tratamiento integral del río Piura*, Apéndice D, §3.1 [oficial] <https://siar.regionpiura.gob.pe/documentos/normativa/204.pdf> |
| Presa Los Ejidos | "3 km aguas arriba de la ciudad de Piura". En 1998 el caudal se midió ahí | INDECI/OEA (2009), *Mapa de peligros de la ciudad de Piura*, vol. I, §2.7.2.1 [oficial] <https://sigrid.cenepred.gob.pe/docs/PARA%20PUBLICAR/INDECI/INFORME%20PRINCIPAL%20DEL%20%20ESTUDIO%20MAPA%20DE%20PELIGROS%20DE%20PIURA%20(VOLUMEN%20I).pdf> |
| Puente Bolognesi | progresiva 121+500, UTM 541 147, 9 424 398 ("cerca al puente Bolognesi") | ANA 2014, §6 y Cuadro 2 [oficial] |
| Puente Cáceres | progresiva ≈ 126+000 ("pasando el puente Cáceres"); el punto 126+000 está en UTM 542 215, 9 428 724 | ANA 2014 [oficial] |
| Tramo urbano Piura-Castilla | progresivas 122+000 a 126+000; ancho encauzado de 100 a 135 m | ANA 2014 [oficial] |

ANA 2014 es Autoridad Nacional del Agua – DEPHM, *Tratamiento del cauce del río Piura para el control de inundaciones* (2014; el PDF es de julio de 2015). PDF: <http://sigrid.cenepred.gob.pe/docs/PARA%20PUBLICAR/ANA/Tratamiento%20Rio%20Piura%20por%20Inundaciones.pdf>. Ficha: <https://hdl.handle.net/20.500.12543/2254>.

### 1.3 Cómo se calcularon las distancias a lo largo del río

Ningún documento revisado da directamente la distancia por el río entre Ñácara, Tambogrande y Eguiguren. Por eso se usó el **eje del río de ANA 2014** (Cuadros 1 y 2). Ese eje tiene progresivas cada 10 km, con coordenadas UTM WGS84 17S, desde el litoral (0+000) hasta la naciente (355+700). Además incluye los puntos 121+500 y 126+000.

Las coordenadas de cada estación se convirtieron a UTM y se proyectaron sobre la polilínea del eje. Todas las estaciones quedan a menos de 650 m del eje. [cálculo del observatorio]

Comprobación con otra numeración oficial: la RD N° 827-2018-ANA-AAA-JZ-V cuenta desde la laguna La Niña. Ubica el "Sector Ñácara" en los km 177-186, "Tambogrande-Malingas" en los km 138-152 y "Salitral" en los km 247-248,1 (<https://sigrid.cenepred.gob.pe/sigridv3/documento/5506>). Si al eje 2014 se le restan los 50 km que hay entre el litoral y La Niña, Ñácara queda en ≈ 185, Tambogrande en ≈ 143 y Salitral en ≈ 245. Las dos numeraciones coinciden con un margen de 2 a 3 km.

Incertidumbre: el expediente ANA de 2022 mide 166 km (o 159,95 km según sus progresivas) entre La Joya y Balcones. Sobre el eje 2014 ese mismo tramo mide 154 km. Por eso conviene leer las distancias con un margen de ±5 %.

| Tramo (río Piura) | Distancia por el eje ANA 2014 [cálculo] | Línea recta entre estaciones [cálculo] |
|---|---|---|
| Salitral → Ñácara | ≈ 60 km | 45,3 km |
| Ñácara → Tambogrande | ≈ 42 km | 27,2 km |
| Tambogrande → Eguiguren | ≈ 69 km | 41,8 km |
| Ñácara → Eguiguren | ≈ 112 km | 50,8 km |
| Eguiguren → laguna La Niña | ≈ 74 km | – |
| Eguiguren → litoral (estuario de Virrilá) | ≈ 124 km | – |

La tesis de Montero Torres (2019) dice que Tambogrande y Piura están "separadas aproximadamente 40 km". Esa cifra coincide con la línea recta (41,8 km), no con el recorrido del río (≈ 69 km).

### 1.4 Pendientes publicadas

| Tramo | Pendiente | Fuente |
|---|---|---|
| Parte alta hasta Tambogrande | 0,0185 | ANA 2014, §2.4 [oficial] |
| Tambogrande → presa Los Ejidos | 0,00044 | ANA 2014, §2.4 |
| Los Ejidos → laguna La Niña | 0,00036 | ANA 2014, §2.4 |
| Litoral → laguna La Niña (primeros 50 km) | 0,00005 (mínima) | ANA 2014, §6.2 |
| Por tramos de 10 km: progresivas 110-190 | 0,0002-0,0006 | ANA 2014, Cuadro 2 |
| Piura → Tambogrande / Piura → laguna Ramón / Tambogrande → Malacasí | 0,08 % / 0,03 % / 0,13 % | INDECI/OEA 2009, cap. 2 [oficial] |
| Últimos 130 km del río | 0,4 ‰ | PNUD 98/018, Apéndice D [oficial] |

ANA 2014 da en un mismo texto dos promedios para todo el río: 0,0064 (§2.4) y 1,16 % (§6.2). Aquí se citan solo los valores por tramo.

---

## 2. Río Piura, tramo por tramo

### 2.1 Cuenca alta (Salitral, Hacienda Barrios, San Pedro) → Ñácara

- **Tiempo de tránsito publicado: sin dato verificado.**
- Distancias: de Salitral a Ñácara hay ≈ 60 km [cálculo]. Para Hacienda Barrios (río Bigote) y San Pedro (río Charanal) no hay distancia hasta su confluencia con el Piura: sin dato verificado.
- Salitral mide **nivel**, no caudal. Cualquier desfase con esta estación se calcula sobre niveles.
- Observación del 26-27 nov 2026 [cálculo del observatorio, API SENAMHI]: el pico de nivel en Salitral fue de 3,2 m a las 20:00 del 26-nov y el pico de caudal en Ñácara de 425 m³/s a las 05:00 del 27-nov. Son 9 h. Es un solo evento y Ñácara tuvo antes un aumento propio (194 m³/s a las 19:00 del 26-nov), así que no sirve como cifra de tránsito.

### 2.2 Salitral → ciudad (Sánchez Cerro)

SENAMHI usó este tramo de forma explícita en 2017 ("teniendo en cuenta el tránsito de avenidas entre ese punto y la estación Sánchez Cerro"). [oficial]

| Aviso SENAMHI | Lectura en Salitral | Pico previsto en Sánchez Cerro | Tiempo implícito |
|---|---|---|---|
| N° 058, emitido el 30-mar-2017 a la 01:00 | 3,40 m a las 20:20 (29-mar) | 1 400-1 600 m³/s entre 00:00 y 03:00 del 31-mar | ≈ 28-31 h |
| N° 060, emitido el 31-mar-2017 a las 00:00 | 4,20 m a las 00:00 (31-mar) | 2 400-2 600 m³/s entre 05:00 y 07:00 del 01-abr | 29-31 h |
| N° 088, emitido el 25-feb-2019 a la 01:00 | 3,45 m a las 00:00 (25-feb) | ≈ 700 m³/s "al final del día 25 de febrero" | ≈ 24 h (el texto no da hora) |

Enlaces:
- <https://www.senamhi.gob.pe/?p=aviso-hidrologico-detalle&a=2017&b=058&c=026&d=SENA>
- <https://www.senamhi.gob.pe/?p=aviso-hidrologico-detalle&a=2017&b=060&c=026&d=SENA>
- <https://www.senamhi.gob.pe/?p=aviso-hidrologico-detalle&a=2019&b=088&c=026&d=SENA>

Son pronósticos. No se encontró el caudal observado en Sánchez Cerro del 31-mar y el 01-abr-2017 para comprobarlos.

El 31-mar-2017 hubo además un aviso del PECHP, citado por RCR (<https://www.rcrperu.com/piura-ultimo-minuto-alerta-de-evacuacion/>). Con Tambogrande en 2 043 m³/s a las 04:00 y en 2 123 m³/s a las 08:00, preveía el pico en Sánchez Cerro "alrededor de las 5:00 p.m. de hoy", es decir el 31-mar. El aviso N° 060 de SENAMHI lo ponía entre las 05:00 y las 07:00 del 01-abr. **Las dos previsiones oficiales del mismo día difieren en unas 12 h.**

### 2.3 Ñácara → Tambogrande

- **Tiempo de tránsito publicado: sin dato verificado.**
- Mención cualitativa [oficial]: SENAMHI publicó en X el 24-mar-2023 a las 16:28: "Incremento de caudal presentado en la estación Puente Ñacara en Chulucanas, se reflejaría en las siguientes horas en Tambogrande y por la noche en la ciudad de #Piura." <https://x.com/Senamhiperu/status/1639378660745527296>. El texto y la hora se verificaron con el servicio de incrustación de X. Ese mismo día Andina informó que Tambogrande ya había pasado de 369 a 1 091 m³/s hacia las 14:00 (<https://andina.pe/agencia/noticia-alerta-poblacion-tambogrande-riesgo-nueva-crecida-del-rio-piura-934116.aspx>) [prensa].
- Distancia: ≈ 42 km por el río [cálculo].
- Picos emparejados con la API de SENAMHI [cálculo del observatorio]:

| Evento | Pico en Ñácara | Pico en Tambogrande | Desfase |
|---|---|---|---|
| Mar-2023 | 1 082 m³/s, 11-mar 16:00 | 995 m³/s, 12-mar 08:00-10:00 (meseta) | 16-18 h |
| Mar-2026 | 627 m³/s, 13-mar 14:00-15:00 | 1 177 m³/s, 14-mar 07:00 | 16-17 h |
| Nov-2026 | 425 m³/s, 27-nov 05:00 | 626 m³/s, 27-nov 17:00 | 12 h |

En 2026 el pico de Tambogrande fue mayor que el de Ñácara. Entre las dos estaciones entra agua de quebradas y afluentes, y eso mueve la hora del pico. Por eso estos desfases son indicativos.

### 2.4 Tambogrande → ciudad

**a) Tabla del PECHP reproducida en una tesis** [académica, con origen atribuido al PECHP]. Montero Torres, M. A. (2019), *Estudio del tránsito de avenidas del río Piura por el método de Muskingum: tramo Tambogrande – Piura*, tesis, Universidad Nacional de Piura. §3.3.6, Tabla 3.3-9 "Tiempo de concentración", fuente indicada: "Proyecto Especial Chira Piura". <https://repositorio.unp.edu.pe/handle/UNP/1832> · PDF: <https://repositorio.unp.edu.pe/server/api/core/bitstreams/4b950354-3015-4c4e-a599-4185119f8cb2/content>

| Caudal (m³/s) | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 1 000 | 1 200 | 1 400 | 1 600 | 1 800 | 2 000 | 2 200 | 2 400 | 2 600 | 2 800 | 3 000 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Horas | 21,5 | 17 | 14,5 | 13,2 | 12,2 | 11,5 | 11 | 10,5 | 10 | 9,6 | 9,02 | 8,55 | 8,16 | 7,83 | 7,55 | 7,3 | 7,08 | 6,89 | 6,71 | 6,55 |

- Ajuste que publica la tesis: t = 107,5 · Q^−0,349 (R² = 0,9998).
- La tesis dice que la tabla representa "el tiempo que tarda la onda en viajar de Tambogrande a Piura". No informa cómo la obtuvo el PECHP, de qué año es ni si llega a Sánchez Cerro o a Los Ejidos.
- Resultado de Muskingum en la misma tesis: K = 0,8-1,0 h y X = 0,1. Ese K no puede leerse como tiempo de viaje del tramo porque no es coherente con la tabla anterior ni con los datos.

**b) Avenida de 2017 con los datos del PECHP publicados en la misma tesis** (Tablas 3.3-10 y 3.3-11, lecturas cada 2 h) [cálculo del observatorio]:

| | Tambogrande | Sánchez Cerro | Desfase |
|---|---|---|---|
| Pico | 3 160 m³/s, 26-mar 16:00 | 3 468 m³/s, 27-mar 12:00 | 20 h |
| Cruce de 2 000 m³/s al subir | ≈ 26-mar 05:00 | ≈ 26-mar 20:30 | ≈ 15,5 h |
| Cruce de 3 000 m³/s al subir | ≈ 26-mar 11:30 | ≈ 27-mar 07:00 | ≈ 19,5 h |

Advertencias:
- La tesis afirma que el pico "tardó aproximadamente 7 horas en trasladarse desde Tambogrande a Piura". Sus propias tablas no lo respaldan.
- El volumen que pasó por Sánchez Cerro (87,3 hm³) fue el doble del que pasó por Tambogrande (44,2 hm³). La tesis lo atribuye a lluvia y quebradas entre las dos estaciones.
- La curva de descarga de Sánchez Cerro que usa la tesis se calibró con aforos de hasta 1 344 m³/s. El valor de 3 468 m³/s sale de extrapolarla.

**c) Previsiones oficiales de 2017 y lo que pasó después.**
- El COER Piura emitió una alerta a las 10:00 del 26-mar. Decía que pasarían 2 700 m³/s "entre las 4 y 5 de la tarde" (el titular de la nota dice "entre 5 y 6"). A las 06:00 del 27-mar el PECHP reportó 2 895 m³/s en Los Ejidos. *El Regional de Piura*, 29-mar-2017 [prensa que cita al COER]: <https://elregionalpiura.com.pe/elregional-blog/19908-region-piura-el-desastre-economico-causado-por-el-desborde-del-rio-3>
- El aviso SENAMHI N° 054 (26-mar-2017, datos hasta las 12:00) esperaba entre 2 800 y 3 100 m³/s en Sánchez Cerro "después de los 18:00 horas de hoy" [oficial]: <https://www.senamhi.gob.pe/?p=aviso-hidrologico-detalle&a=2017&b=054&c=026&d=SENA>.
- Según la tabla del PECHP, Sánchez Cerro estaba en 1 868 m³/s a las 18:00 del 26-mar y llegó a 2 894 m³/s a las 06:00 del 27-mar.
- **Las dos previsiones se adelantaron unas 12 h a lo que ocurrió.**

**d) Aviso SENAMHI N° 092** (25-feb-2019, 23:00) [oficial]. Con lo que pasaba por Tambogrande y los aportes de aguas abajo, preveía caudales "cercanos al umbral rojo" en Sánchez Cerro entre las 09:00 y las 10:00 del 26-feb. Son 10-11 h desde que se emitió el aviso. La hora de la lectura en Tambogrande estaba en un cuadro (imagen) que ya no está en línea. <https://www.senamhi.gob.pe/?p=aviso-hidrologico-detalle&a=2019&b=092&c=026&d=SENA>

**e) Crecidas de 2026 con la API de SENAMHI** [cálculo del observatorio]:

| Evento | Pico en Tambogrande | Pico en Eguiguren | Desfase |
|---|---|---|---|
| Mar-2026 | 1 177 m³/s, 14-mar 07:00 | 997 m³/s, 14-mar 21:00 (meseta 18:00-23:00) | 14 h |
| Nov-2026 | 626 m³/s, 27-nov 17:00 | 539 m³/s, 28-nov 11:00 (meseta 05:00-14:00) | 18 h (12-21 h) |

La tabla del PECHP da 9 h para 1 177 m³/s y 11,5 h para 626 m³/s. Los desfases observados son 5-6 h más largos.

### 2.5 Ñácara → ciudad: de dónde sale "8-12 h"

| Fuente | Tipo | Cifra | Comentario |
|---|---|---|---|
| *El Tiempo*, 10-mar-2023, "Río Piura amenaza otra vez…" <https://eltiempo.pe/local/rio-piura-amenaza-otra-vez-pero-con-menos-caudal-que-la-inundacion-del-marzo-del-2017-dp/> | [prensa] | "luego de 8 a 12 horas de recorrido hacia Piura" | Viene después de citar Ñácara (478,62 m³/s) y Tambogrande (688 m³/s). No atribuye la cifra a ninguna institución. |
| SENAMHI, Aviso N° 089, 25-feb-2019 12:00 <https://www.senamhi.gob.pe/?p=aviso-hidrologico-detalle&a=2019&b=089&c=026&d=SENA> | [oficial] | 24 h | Lectura en Ñácara a las 10:00 del 25-feb; ≈ 1 100 m³/s previstos en Sánchez Cerro a las 10:00 del 26-feb. |
| Andina, 16-feb-2026 (Jorge Carranza, jefe zonal de SENAMHI) <https://andina.pe/agencia/noticia-piuranos-alerta-rapida-crecida-del-caudal-del-rio-piura-y-advierten-mas-lluvias-1063286.aspx> | [prensa que cita a SENAMHI] | ≈ 36 h | "descargas cercanas a 220 m³/s" en el "puente de Chulucanas"; "tardaría aproximadamente 36 horas en llegar a la ciudad de Piura". |
| SENAMHI en X, 24-mar-2023 16:28 (ver §2.3) | [oficial] | "por la noche" | Cualitativo. |
| API SENAMHI, crecidas de 2026 | [cálculo del observatorio] | 30-31 h | Mar-2026: 627 m³/s el 13-mar a las 14:00-15:00 → 997 m³/s el 14-mar a las 21:00. Nov-2026: 425 m³/s el 27-nov a las 05:00 → 539 m³/s el 28-nov a las 11:00 (24-33 h si se toma toda la meseta). |

Revisado sin encontrar la cifra:
- el pronóstico horario de Ñácara (PDF N° 022-25 del 21-mar-2025, <https://www.senamhi.gob.pe/load/file/03525SENA-170.pdf>);
- el Reporte Hidrológico N° 029-DZ01 (18-feb-2026, <https://www.senamhi.gob.pe/load/file/03522SENA-608.pdf>);
- la página de monitoreo de Piura (<https://www.senamhi.gob.pe/?dp=piura&p=monitoreo-piura>);
- los avisos vigentes de la capa WFS `aviso_hidro_pub`;
- todos los avisos de 2017, 2019, 2021 y 2026 sobre Ñácara, Tambogrande y Eguiguren que están en línea.

Los avisos de 2023 en adelante siguen una plantilla que no incluye tiempos de llegada.

Comprobación física [cálculo del observatorio]: para recorrer ≈ 112 km en 8-12 h, la onda tendría que avanzar a 2,6-3,9 m/s todo el trayecto. Los desfases observados equivalen a 0,9-1,4 m/s. Las velocidades medias aforadas por el PECHP en Tambogrande fueron 0,935 m/s con 721 m³/s (23-mar-2017) y 1,389 m/s con 1 152 m³/s (03-mar-2017), según la Tabla 3.3-7 de Montero Torres (2019).

**Implicancia.** La cifra "8-12 h de Ñácara a la ciudad" no debería ir en el boletín mientras SENAMHI DZ01 no la confirme por escrito. Con las fuentes actuales, lo defendible es esto: SENAMHI ha dado 24 h (2019) y unas 36 h (2026, caudal bajo); en las crecidas de 2026 el pico llegó a la ciudad unas 30 h después.

### 2.6 Ciudad → Catacaos → Cura Mori/El Tallán → La Arena/La Unión → Sechura, lagunas y Virrilá

**Tiempo de tránsito publicado: sin dato verificado.** No se encontró ninguna cifra oficial, académica ni de prensa sobre cuánto tarda el agua de la ciudad en llegar a cada localidad del Bajo Piura. Tampoco hay datos para calcularla, porque no hay estaciones (§4). Aplicar al Bajo Piura las velocidades del Medio Piura no es válido sin validación: la pendiente es menor, hay diques y la llanura y las lagunas almacenan agua. Por eso aquí no se da ninguna cifra.

Ubicación aproximada sobre el eje ANA 2014 [cálculo del observatorio]. Los puntos son los "puntos críticos" con coordenadas UTM del capítulo III de ANA 2014. Son sitios de erosión o inundación, no centros urbanos.

| Distrito o lugar | Punto (ANA 2014) | Progresiva | Km aguas abajo de Eguiguren | Distancia al eje |
|---|---|---|---|---|
| Catacaos | Toma Cumbibira | 111,3 | ≈ 12 | 583 m |
| Catacaos | Monte Suyón, La Rinconada | 110,3 | ≈ 13 | 115 m |
| Catacaos | "Río Piura" (erosión) | 106,8 | ≈ 17 | 1 208 m |
| Cura Mori | Sector Cura Mori, margen izquierda | 103,5 | ≈ 20 | 203 m |
| La Arena | Sector Chatito | 100,5 | ≈ 23 | 383 m |
| Cura Mori | Chato Chico | 99,3 | ≈ 24 | 38 m |
| La Arena | Fundo La Joya | 97,2 | ≈ 27 | 1 007 m |
| Guadalupe y Cordillera (corrección de cauce prevista) | progresivas 80+000 a 86+000 (texto ANA) | 80-86 | ≈ 38-44 | – |
| Bernal | Pozo Oscuro antiguo | 83,2 | ≈ 41 | 167 m |
| Laguna La Niña | "los 50 primeros kilómetros… desde el litoral hasta la Laguna La Niña" (texto ANA) | ≈ 50 | ≈ 74 | – |
| Estuario de Virrilá | "desde el litoral hasta la progresiva 26+700" (§7); en §6 dice "hasta la progresiva 40+0" | 0-27 (o 0-40) | ≈ 97-124 | – |
| Litoral | 0+000 | 0 | ≈ 124 | – |

No se pudieron ubicar sobre el eje:
- **El Tallán** (punto "Sector Tabanco", a 3,7 km del eje);
- **La Unión** ("Sector Dos Altos", a 6,7 km);
- **Sechura** ("Río Piura – Pte. Sechura", a 18,8 km; es otro brazo o dren, no el eje propuesto);
- **laguna Ñapique** (a 6,5 km);
- **laguna Ramón**: sin coordenadas en el documento.

Para esos lugares la distancia queda como sin dato verificado.

**Lo que sí está documentado del Bajo Piura en 2017** (útil para capa 2 y capa 3):
- **INDECI**, Boletín Estadístico Virtual de la Gestión Reactiva N° 07 (jul-2017) [oficial]: "Producto del desborde del rio Piura el 27 de marzo aproximadamente a las 6:00 hrs. en lugares críticos de la Ciudad de Piura, Catacaos y Cucungará (Cura Mori), Pedregral Chico y Grande y al promediar las 10:00 hrs., el agua alcanzó su punto crítico". <https://portal.indeci.gob.pe/wp-content/uploads/2019/01/201708091706381.pdf>. El mismo boletín da 3 800 m³/s como máxima avenida; el PECHP registró 3 468 m³/s.
- **INDECI, SINPAD, emergencia 00086087 (Cura Mori)** [oficial, sin verificar en la fuente]: el buscador indexó este texto: "EL DIA 27-03-2017 EN HORAS DE LA MAÑANA 10.00 AM SE EMPEZO A DESBORDAR EL RIO PIURA PRODUCTO DE LA ROTURA DEL DIQUE DE LA MARGEN IZQUIERDA Y DREN 1308". El 28-nov-2026 la página respondió con error 404. <http://sinpad.indeci.gob.pe/sinpad/emergencias/Evaluacion/Reporte/rpt_eme_situacion_emergencia.asp?EmergCode=00086087&expande=1>
- **COER**, citado por *El Regional* (29-mar-2017) [prensa]: a la 01:00 del 27-mar Catacaos "no estaba en peligro".
- **Mongabay** (28-mar-2017) [prensa]: "la noche del 26 de marzo, los principales puentes de la ciudad, Cáceres y Sánchez Cerro, […] todavía controlaban el incremento del caudal". <https://es.mongabay.com/2017/03/dia-despues-las-consecuencias-los-desbordes-e-inundaciones-del-rio-piura/>
- **Radio Cutivalú** (28-mar-2020) [prensa]: el 26-mar se avisó que "se tenía menos de 24 horas para evacuar". Por la tarde el Ejército evacuó Cucungará, Cura Mori, Buenos Aires y Pozo de los Ramos hacia el km 980 de la Panamericana. El desborde ocurrió la mañana del 27. <https://www.cutivalu.pe/una-historia-para-recordar-el-rio-piura-se-va-a-salir/>
- **JICA** (2017), Cap. 13 [académica/cooperación]: en Catacaos, Cura Mori, Villa Chatito y El Tallán el agua pasó sobre los diques y los rompió. Citando al Consejo de Recursos Hídricos de Cuenca Chira-Piura, el dique del Bajo Piura estaba diseñado para 1 700 m³/s y la capacidad del cauce en la ciudad es de 1 700 a 2 000 m³/s. <https://openjicareport.jica.go.jp/pdf/1000034201_03.pdf>
- **ANA 2014** [oficial]: entre las progresivas 80+0 y 121+500 el cauce se dimensionó para un periodo de retorno de 10 años (1 332 m³/s). Si pasa más agua, la deben absorber el área entre diques y las lagunas.

**Lectura.** En 2017 el desborde en el Bajo Piura no llegó varias horas después que en la ciudad. Empezó la misma mañana, cuando el cauce ya iba por encima de la capacidad de los diques en todo el tramo bajo. Con caudales por encima de ≈ 1 700 m³/s, lo que importa para Catacaos y Cura Mori es cuánto se adelanta el aviso desde Tambogrande y Ñácara, no el tiempo de la ciudad a Catacaos. Con caudales que no salen del cauce, el tránsito de la ciudad a Catacaos sí cuenta, pero no se conoce.

### 2.7 Crecidas grandes y pequeñas

- **La tabla del PECHP** dice que, cuanto mayor el caudal, menos tarda la onda: de 21,5 h a 100 m³/s se pasa a 6,55 h a 3 000 m³/s.
- **Los datos no lo confirman.** En 2017 (3 000-3 500 m³/s) el desfase entre Tambogrande y Sánchez Cerro fue de 15,5-20 h. En 2026 (600-1 200 m³/s) fue de 14-18 h. Una explicación habitual en hidráulica es que, cuando el río sale del cauce, la llanura almacena agua y la onda se frena. En este documento es una hipótesis: ningún estudio revisado lo demuestra para el río Piura.
- **Ñácara → ciudad.** Con caudal bajo (~220 m³/s), SENAMHI habló de ~36 h (2026). Con ~1 000 m³/s en la ciudad previó 24 h (2019). En 2026 se observaron 30-31 h con 425-627 m³/s en Ñácara.
- **Aportes laterales.** En varias crecidas el pico aguas abajo fue mayor que el de aguas arriba: Tambogrande > Ñácara en 2026 y Sánchez Cerro > Tambogrande en 2017. Cuando pasa eso, la hora del pico en la ciudad depende de la lluvia entre las estaciones y no solo del tránsito.
- **Rapidez de subida en la ciudad.** En 1998 el caudal en Los Ejidos llegó a subir 712 m³/s en una hora y a bajar 789 m³/s en una hora. El documento advierte que esas variaciones "podrán estar incrementadas por desembalses de la presa Los Ejidos". Equivalen a cambios de nivel de ≈ 1 m por hora en el tramo urbano. Pico de 1998: 4 424 m³/s el 12-mar. Fuente: SIAR Gobierno Regional Piura, *Evaluación hidrológica y erosión-sedimentación del río Piura* (documento 200, sin fecha), §5.1 [oficial]: <https://siar.regionpiura.gob.pe/documentos/normativa/200.pdf>. No se encontró ningún desfase entre estaciones de 1998. El hidrograma horario de Los Ejidos del 10 al 14-mar-1998 existe (INDECI/OEA 2009, Figura N° 33), pero solo como gráfico.

### 2.8 Velocidades publicadas (del agua, no de la onda)

| Lugar | Valor | Condición | Fuente |
|---|---|---|---|
| Tambogrande | 0,935 m/s | 720,9 m³/s, 23-mar-2017 (aforo) | PECHP, en Montero Torres (2019), Tabla 3.3-7 |
| Tambogrande | 1,389 m/s | 1 152,5 m³/s, 03-mar-2017 (aforo) | ídem |
| Puente Sánchez Cerro | hasta 4 m/s | gráfico de velocidad y caudal de los puentes urbanos | SIAR doc. 200, §5.3 |
| Tramo La Joya – Balcones | máx. 7,37 m/s | modelo, periodo de retorno de 50 años | ANA (2022), expediente de hitos de faja marginal (RD 1264-2021) <https://www.ana.gob.pe/sites/default/files/normatividad/files/EXPEDIETE%20TECNICO%20RIO%20PIURA%20(1).pdf> |

---

## 3. Río Chira

| Tramo | Tiempo de tránsito | Distancia | Comentario |
|---|---|---|---|
| Pte. Int. Macará / El Ciruelo → La Ardilla | sin dato verificado | sin dato por el río; línea recta Macará–El Ciruelo 24,8 km y El Ciruelo–La Ardilla 32,6 km [cálculo] | JICA, Apéndice 5, dice que el Chira hace de límite con Ecuador por unos 50 km entre la confluencia con el Macará y la del Alamor |
| La Ardilla → reservorio Poechos | sin dato verificado | sin dato verificado | El PECHP usa La Ardilla para medir el caudal que entra a Poechos (*Correo*, 24-feb-2026, citado abajo) |
| Poechos → presa derivadora Sullana | sin dato verificado | **40,91 km** [oficial] | ANA, resumen ejecutivo de la delimitación de la faja marginal del río Chira: "40.91 Km, comprendidos entre Poechos y La Presa Derivadora Sullana" <https://sigrid.cenepred.gob.pe/sigridv3/documento/4257> |
| Presa Sullana → Pte. Simón Rodríguez | sin dato verificado | sin dato verificado | La ubicación de la estación sobre la progresiva no se pudo establecer |
| Presa Sullana → desembocadura | sin dato verificado | **63 km** [oficial] | RD N° 435-2018-ANA-AAA-JZ-V: "tramo desembocadura al mar – presa derivadora Sullana: Km 0+000 – Km 63+000" <https://sigrid.cenepred.gob.pe/sigridv3/documento/5505> |
| Chira en territorio peruano | – | ≈ 170 km | JICA, *Hidrología de máximas avenidas del río Chira*, Apéndice 5 <https://openjicareport.jica.go.jp/pdf/12124475_04.pdf> |

Lo documentado sobre el Chira:
- **Poechos regula el caudal.** Lo que llega a Simón Rodríguez depende de las descargas que decide el PECHP y no solo del tránsito natural. En la crecida de nov-2026 [cálculo del observatorio, API SENAMHI], La Ardilla llegó a 2 465 m³/s a las 06:00 del 27-nov. Simón Rodríguez subió de 553 m³/s (06:00) a 1 756 m³/s (20:00 del 27-nov) y tuvo un segundo máximo de 1 932 m³/s a las 13:00 del 28-nov. Esos datos no se pueden leer como tiempo de tránsito.
- **2017** [oficial]: el aviso SENAMHI N° 052 (22-mar-2017, 19:00) dice: "sobre las 16:00 horas, la presa Sullana viene descargando un caudal de 2,768 m3/s, este incremento de aguas sobre el río Chira viene generando inundaciones en las localidades de Amotape, La Huaca, Vichayal y Miramar y daños al puente Simón Rodríguez principalmente". <https://www.senamhi.gob.pe/?p=aviso-hidrologico-detalle&a=2017&b=052&c=026&d=SENA>
- **2023** [prensa que cita a SENAMHI y al PECHP]: Poechos llegó a descargar 3 200 m³/s a las 08:00 de un día de abril de 2023 (*El Regional*, 27-abr-2023). <https://elregionalpiura.com.pe/locales/146-sullana/61876-sullana-caudal-del-rio-chira-llegaria-a-umbral-rojo>
- **2026** [prensa que cita al PECHP]: en febrero el PECHP preveía en La Ardilla un pico "superior a los 3,000 m³/s, con una duración probable entre 6 y 8 horas" y descargas controladas de hasta 1 500 m³/s (*Correo*, 24-feb-2026). Es la duración del pico, no un tiempo de tránsito. <https://diariocorreo.pe/edicion/piura/piura-pechp-garantiza-manejo-seguro-del-reservorio-poechos-ante-incremento-del-caudal-del-rio-chira-noticia/>

Lo que no se pudo revisar:
- el estudio ANA *Tratamiento de cauce… río Chira* (SIGRID 2319, repositorio ANA 20.500.12543/24): la descarga pide sesión y el repositorio bloquea los accesos automáticos;
- la tesis UDEP de More Vegas (2019), *Análisis de consistencia de caudales del río Chira entre las presas de Poechos y Sullana* (<https://hdl.handle.net/11042/3939>): bloqueada por un filtro antibots. Puede incluir el desfase entre Poechos y Sullana.

---

## 4. Vacío de medición en el Bajo Piura

- **Última estación:** Puente Eguiguren (210503), en la progresiva ≈ 123,7 km del eje ANA 2014. La estación Sánchez Cerro del PECHP está en ≈ 122,6 km, dentro del mismo tramo urbano.
- **Estaciones aguas abajo:** ninguna. Se revisaron la lista de la API (`product=MONITORING`) y la capa WFS de estaciones de la Dirección Zonal 01 el 28-nov-2026. La única otra medición histórica encontrada es la de 1983, con correntómetro en el Puente Bolognesi (INDECI/OEA 2009). Ese puente también está en la ciudad, en la progresiva 121+500.
- **Río sin medición:**
  - ≈ **124 km** desde Eguiguren hasta el litoral, siguiendo el eje propuesto por ANA 2014 (lagunas y estuario de Virrilá);
  - ≈ **74 km** hasta la laguna La Niña. Para hacer esa resta se usó que ANA 2014 sitúa La Niña a unos 50 km del litoral;
  - todos son [cálculo del observatorio] sobre progresivas oficiales, con un margen de ±5 %.
- **Tramo con delimitación oficial:** la RD 827-2018 sigue vigente para el "Sector laguna La Niña – sector Chatito (34 km)". El expediente ANA de 2022 cubre 166 km entre La Joya (km 70) y Balcones (km 229,95). Ninguno de los dos documentos menciona estaciones en el Bajo Piura.
- **Distritos afectados:** ANA 2014 incluye en su ámbito del Bajo Piura los distritos de Catacaos, Cura Mori, La Arena, La Unión, Bellavista de la Unión, Bernal, Rinconada Llicuar, Cristo Nos Valga y Sechura. Todos dependen hoy de una lectura tomada en la ciudad.
- **Recomendación académica publicada:** Montero Torres (2019) recomienda instalar limnímetros o hidrómetros "por lo menos cada 15 Km" entre Tambogrande y Sánchez Cerro. Para el Bajo Piura no se encontró ninguna recomendación publicada sobre dónde instalar estaciones.

---

## 5. Pendientes y vacíos

**Fuentes que hay que pedir o confirmar**
1. **SENAMHI DZ01.** Pedir por escrito el tiempo de tránsito operativo de Ñácara y de Tambogrande a Eguiguren, y de dónde sale "8-12 h". Preguntar si su modelo (RS MINERVE, según la página de pronóstico de Piura) tiene parámetros de tránsito por tramo.
2. **PECHP.**
   - Pedir la tabla original "Tiempo de concentración Tambogrande–Piura": método, año y punto de llegada.
   - Pedir las series horarias de Tambogrande, Ñácara y Sánchez Cerro/Los Ejidos de 1998 y 2017. Las de 2023 sirven para la ciudad, porque Eguiguren no tiene datos en la API para esa fecha.
   - Pedir los registros horarios de operación de Poechos y de la presa Sullana.
3. **ARCC/ANIN – UKDT.** El *Plan Integral para el Control de Inundaciones… del río Piura* (avance presentado al Congreso el 8-jul-2022) calibró un modelo HEC-HMS horario del 24 al 31-mar-2017 con Ñácara, Tambogrande y Los Ejidos. Pedir los tiempos de retardo o los parámetros de tránsito por tramo y el modelo hidráulico del Bajo Piura. <https://www3.congreso.gob.pe/Docs/comisiones2021/pro-inversion/files/presentaciones/3_presentaci%C3%B3n_avances_plan_rio_piura-8.07.2022.pdf>
4. **UDEP.** Tesis bloqueadas para descarga automática que hay que revisar a mano:
   - "Análisis del comportamiento hidráulico del río Piura, tramo Los Ejidos – Puente Independencia";
   - "Zonificación del riesgo por inundación en el tramo urbano del río Piura en situaciones de FEN" (incluye Catacaos, Cura Mori y El Tallán);
   - la tesis sobre Poechos–Sullana;
   - el modelo de pronóstico de caudales del Chira y el Piura anunciado en 2019 con financiamiento de Concytec (<https://www.udep.edu.pe/hoy/2019/02/udep-desarrollara-modelo-para-predecir-los-caudales-de-avenida-de-los-rios-chira-y-piura/>).
5. **INDECI.** Verificar el registro SINPAD 00086087 (Cura Mori, 2017) y buscar registros de Catacaos, La Arena, La Unión y Sechura con la hora de inicio de la afectación en 2017 y 2023.
6. **ANA.**
   - Estudio de tratamiento del cauce del Chira y anexos de coordenadas de la RD 435-2018, para ubicar Simón Rodríguez en su progresiva.
   - Distancia de Hacienda Barrios y San Pedro a la confluencia con el Piura.
   - Ubicación de la laguna Ramón sobre el eje.

**Vacíos que hoy no se pueden cubrir**
7. Tiempo de la ciudad a Catacaos, Cura Mori, El Tallán, La Arena, La Unión y Sechura: **sin dato verificado**.
8. Todos los tramos del Chira: **sin dato verificado**.
9. Ñácara → Tambogrande y Tambogrande → Eguiguren: solo hay desfases de 2 o 3 crecidas, todas menores de 1 200 m³/s en Tambogrande y con aportes laterales.
10. 1998: sin desfases entre estaciones.
11. Lo observado contradice la tabla del PECHP (2017 y 2026) y las previsiones oficiales de 2017. Falta saber por qué.

**Hallazgos sobre los datos**
12. La API de SENAMHI devuelve datos horarios pasados si se pasa una fecha antigua en `date=`. Se comprobó para mar-2023 y para feb, mar y nov-2026. Para mar-2017 no devolvió nada.
13. SENAMHI corrige datos después de publicarlos. El aviso N° 1193 informó 943,09 m³/s en Eguiguren a las 22:00 del 13-mar-2026; la API devuelve hoy 812,2 m³/s para esa hora. Tambogrande coincide con sus avisos. La nota de prensa de SENAMHI del 16-mar-2026 da un máximo de 854,66 m³/s a las 7:40 p. m., que no coincide con ninguna de las dos series.
14. Tambogrande no tuvo datos desde el 16-feb-2026, lo que coincide con el "S/D feb-abr 2026" de `fuentes-datos-rio-piura.md`. En febrero de 2026 los picos de Ñácara y Eguiguren no se pueden emparejar sin ambigüedad, así que la cifra de ~36 h no se pudo comprobar.

---

## 6. Método propuesto para estimar los tiempos de tránsito con los datos del observatorio

Objetivo: reemplazar o validar las cifras anteriores con desfases medidos y reproducibles, siempre con su incertidumbre. Este método no produce cifras hasta que haya datos suficientes. Los umbrales de cada paso son parámetros y hay que documentarlos en `docs/decisiones.md`.

**6.1 Datos**
- Series horarias de caudal por estación (`data/history/YYYY-MM/{code}.csv`). En Salitral se usa nivel.
- Hora local en la API, sin zona horaria. Comprobado: el WFS da `21:00Z` cuando la API da `16:00`. Hay que normalizar a UTC antes de calcular.
- Guardar cada consulta con `fetched_at_utc`. Si SENAMHI corrige un valor, se conserva la versión anterior en lugar de sobrescribirla (ver §5.13).
- Llenado retroactivo: recuperar con la API las crecidas de 2023 a 2026 (§5.12). Hacerlo con calma: una consulta por estación y hora como máximo (CLAUDE.md §2.8). Cada consulta trae unas 80 h.

**6.2 Identificar crecidas**
- En la estación de aguas arriba, buscar máximos locales con una prominencia mínima (parámetro) y separados por un mínimo de horas (parámetro).
- Para cada máximo, abrir una ventana de búsqueda en la estación de aguas abajo, por ejemplo de 0 a 48 h.
- Descartar o marcar las crecidas con huecos de datos dentro de la ventana.

**6.3 Cuatro medidas del desfase por crecida**
1. **Picos emparejados:** hora del pico aguas abajo menos hora del pico aguas arriba. Para afinar por debajo de la hora, ajustar una parábola a los tres valores alrededor del máximo.
2. **Centroide de la meseta:** promedio, ponderado por caudal, de las horas en que el caudal supera el 90 % del pico. Sirve cuando el pico es plano, como Eguiguren el 28-nov-2026.
3. **Cruce en la subida:** hora en que cada estación llega al 50 % de su propio pico. Se usa el porcentaje y no un caudal fijo porque los picos son distintos por los aportes laterales.
4. **Correlación cruzada:** sobre las diferencias horarias (ΔQ) dentro de la ventana de la crecida, el desfase k que maximiza r(k) entre 0 y 48 h. Se informa k y r. Si r es menor que un mínimo (parámetro), el resultado no se usa.

Si las cuatro medidas no concuerdan dentro de una tolerancia (parámetro), la crecida queda como "ambigua" y se publica aparte.

**6.4 Control de aportes laterales**
- Para cada crecida, calcular el cociente de volúmenes aguas abajo/aguas arriba (como hizo Montero Torres con 87/44 hm³) y el cociente de picos.
- Acompañarlos de la lluvia de las estaciones meteorológicas intermedias o de la lluvia satelital por subcuenca (Fase 3).
- Las crecidas en que el pico aguas abajo supera claramente al de aguas arriba se marcan como "dominadas por aportes laterales". Para esas, el desfase entre picos no mide el tránsito.

**6.5 Relación con el caudal**
- Cuando haya suficientes crecidas por tramo (mínimo a definir), ajustar desfase = a · Q^b, con la misma forma que la tabla del PECHP, y compararlo con esa tabla.
- Publicar rangos (mínimo y máximo, o intervalo por bootstrap sobre crecidas), nunca un solo número.
- Separar las crecidas por debajo y por encima de la capacidad del cauce (≈ 1 700 m³/s en la ciudad según JICA/CRHC), porque el comportamiento puede cambiar (§2.7).

**6.6 Validación**
- Comparar cada estimación con lo que publiquen SENAMHI DZ01, el PECHP y la ARCC.
- Hacer una validación cruzada dejando fuera una crecida: estimar con todas menos una y comprobar si el rango acierta en la que quedó fuera.

**6.7 Reglas para publicar la ETA en el sitio**
- Mientras haya pocas crecidas, mostrar las cifras oficiales o académicas con su fuente y, al lado, el rango observado, rotulado "estimación del observatorio (n crecidas)".
- Mostrar siempre ventanas ("entre X y Y h"), con la hora del dato y la advertencia de que no es un pronóstico oficial.

**6.8 Bajo Piura**
- Sin estación aguas abajo, este método no puede estimar el tiempo de la ciudad a Catacaos. Opciones, de más directa a menos:
  1. pedir una estación (SENAMHI, PECHP o ANA);
  2. registrar con hora reportes ciudadanos de nivel en puntos fijos, como reglas pintadas en pilares o diques (estilo CrowdWater), en Catacaos, Cura Mori y La Arena;
  3. usar la hora de los reportes del COER, INDECI y las municipalidades;
  4. usar imágenes de radar (Sentinel-1) para fechar la extensión inundada, con baja resolución temporal;
  5. usar un modelo hidráulico no permanente (HEC-RAS 1D/2D) con el LiDAR 2019 del Plan Integral, si ARCC o ANIN lo comparten.
- Ninguna cifra sale de aquí hasta que haya datos.

---

## 7. Fuentes consultadas (28-nov-2026)

**Oficiales**
- SENAMHI, API de hidrología: <https://servicios.senamhi.gob.pe/api/hydrology>, y GeoServer PHISIS: <https://idesep.senamhi.gob.pe/geoserver/g_dbphisis/ows>
- SENAMHI, avisos hidrológicos N° 052, 054, 058 y 060 (2017), N° 088, 089 y 092 (2019), N° 500 y 620 (2021), y avisos 1163, 1193 y 1202 (2026): <https://www.senamhi.gob.pe/?p=aviso-hidrologico-detalle&a=AAAA&b=NNN&c=026&d=SENA> y <https://www.senamhi.gob.pe/?p=avisos-detalle-hidrologicos&ca=67593&ce=210503> (y equivalentes)
- SENAMHI, nota de prensa del 16-mar-2026: <https://www.gob.pe/institucion/senamhi/noticias/1366567-senamhi-mide-crecida-del-rio-piura-y-fortalece-monitoreo-hidrologico-en-tiempo-real>
- SENAMHI en X, 24-mar-2023: <https://x.com/Senamhiperu/status/1639378660745527296>
- SENAMHI, pronóstico horario de Ñácara N° 022-25: <https://www.senamhi.gob.pe/load/file/03525SENA-170.pdf>; Reporte Hidrológico N° 029-DZ01: <https://www.senamhi.gob.pe/load/file/03522SENA-608.pdf>
- ANA-DEPHM (2014), *Tratamiento del cauce del río Piura para el control de inundaciones*: <http://sigrid.cenepred.gob.pe/docs/PARA%20PUBLICAR/ANA/Tratamiento%20Rio%20Piura%20por%20Inundaciones.pdf>
- ANA (2022), expediente de hitos de faja marginal, tramo La Joya – Balcones: <https://www.ana.gob.pe/sites/default/files/normatividad/files/EXPEDIETE%20TECNICO%20RIO%20PIURA%20(1).pdf>
- ANA, RD 827-2018 (río Piura): <https://sigrid.cenepred.gob.pe/sigridv3/documento/5506>; RD 435-2018 (río Chira): <https://sigrid.cenepred.gob.pe/sigridv3/documento/5505>; resumen ejecutivo de la faja marginal del Chira: <https://sigrid.cenepred.gob.pe/sigridv3/documento/4257>; resumen ejecutivo del Piura parte baja (36,802 km entre La Obrilla y Los Ejidos): <https://sigrid.cenepred.gob.pe/sigridv3/documento/4345>
- PNUD 98/018 – CTAR Piura, Apéndice D: <https://siar.regionpiura.gob.pe/documentos/normativa/204.pdf>; SIAR doc. 200: <https://siar.regionpiura.gob.pe/documentos/normativa/200.pdf>
- INDECI/OEA (2009), *Mapa de peligros de la ciudad de Piura*, vol. I: <https://sigrid.cenepred.gob.pe/docs/PARA%20PUBLICAR/INDECI/INFORME%20PRINCIPAL%20DEL%20%20ESTUDIO%20MAPA%20DE%20PELIGROS%20DE%20PIURA%20(VOLUMEN%20I).pdf>
- INDECI, Boletín N° 07 (jul-2017): <https://portal.indeci.gob.pe/wp-content/uploads/2019/01/201708091706381.pdf>; SINPAD 00086087 (sin verificar)
- ARCC/UKDT (2022), avance del Plan Integral: enlace en §5.3

**Académicas y de cooperación**
- Montero Torres (2019), UNP: <https://repositorio.unp.edu.pe/handle/UNP/1832>
- JICA (2017), Cap. 13: <https://openjicareport.jica.go.jp/pdf/1000034201_03.pdf>; JICA, Apéndice 5, Chira: <https://openjicareport.jica.go.jp/pdf/12124475_04.pdf>
- More Vegas (2019), UDEP: <https://hdl.handle.net/11042/3939> (no revisada)

**Prensa**
- *El Tiempo*, 10-mar-2023: <https://eltiempo.pe/local/rio-piura-amenaza-otra-vez-pero-con-menos-caudal-que-la-inundacion-del-marzo-del-2017-dp/>
- Andina, 16-feb-2026: <https://andina.pe/agencia/noticia-piuranos-alerta-rapida-crecida-del-caudal-del-rio-piura-y-advierten-mas-lluvias-1063286.aspx>; Andina, 24-mar-2023: <https://andina.pe/agencia/noticia-alerta-poblacion-tambogrande-riesgo-nueva-crecida-del-rio-piura-934116.aspx>
- RCR, 31-mar-2017 (aviso del PECHP): <https://www.rcrperu.com/piura-ultimo-minuto-alerta-de-evacuacion/>
- *El Regional de Piura*, 29-mar-2017 y 27-abr-2023: enlaces en §2.4 y §3
- Mongabay, 28-mar-2017; Radio Cutivalú, 28-mar-2020; *Correo*, 24-feb-2026: enlaces en §2.6 y §3
