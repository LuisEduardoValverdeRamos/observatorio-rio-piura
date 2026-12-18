# Impactos históricos de las crecidas del río Piura y del río Chira (capa 2)

Borrador, 28-nov-2026. Investigación documental para la capa 2 del observatorio (estado → impacto local). Cada afirmación lleva fuente con URL. Donde no se pudo verificar, dice "sin dato verificado". Los valores de caudal con fuente están también en `pipeline/config/historical_peaks.yml`.

## Resumen

Máximos de caudal del río Piura en la ciudad o justo aguas arriba, por evento. Cada cifra con su fuente en la sección del evento.

| Evento | Valor (m³/s) | Estación que cita la fuente | Tipo | ¿Desborde del río en la ciudad o el Bajo Piura? |
|---|---|---|---|---|
| 1925 | sin dato verificado | — | — | Sí: puente destruido e inundación en Piura, Castilla y Catacaos (prensa de la época) |
| 1983 | 2 478 (CAF) / 3 200 (ANA) / 2 300 (OPS) | Sánchez Cerro (CAF, ANA); sin estación (OPS) | instantáneo (CAF); sin especificar | Inundaciones en Piura y Castilla; sin detalle verificado del Bajo Piura |
| 1998 | 4 424 (CAF, ANA) / 3 367 (CENEPRED) | Sánchez Cerro | instantáneo estimado (CAF) | No en la ciudad (el encauzamiento contuvo el río); sí, "numerosos desbordes" aguas abajo de la ciudad (CAF) |
| 2002 | 3 642 (ANA, fuente única) | "Sánchez Cerro/Los Ejidos" | sin especificar | Sí: desborde del 6 y 7 de abril en Catacaos, Cura Mori, El Tallán, Bernal, Cristo Nos Valga |
| 2017 | 3 468 (PECHP, 12:00 del 27-mar) / 4 023 (recálculo UDEP) / 2 754,5 (media diaria) | Los Ejidos / Los Ejidos / Sánchez Cerro | registrado / estimado / media diaria | Sí: centro de Piura, Castilla, Catacaos, Cura Mori, El Tallán |
| 2023 | 1 664 (PECHP, 06:00 del 16-mar) | Sánchez Cerro | lectura puntual | No (desbordes solo aguas arriba: Tambogrande, Curumuy) |

Hallazgos que condicionan el uso de estas cifras:

1. Ninguna fuente histórica reporta caudales en Puente Eguiguren (210503), la estación que lee el observatorio. Todas usan Sánchez Cerro o Los Ejidos (PECHP).
2. La cifra más citada de 2017, 3 468 m³/s, es de la presa Los Ejidos, no de Sánchez Cerro, según los dos artículos técnicos de la UDEP, INGEMMET y el PECHP (media diaria de Sánchez Cerro: 2 754,5).
3. El mismo caudal no produce el mismo impacto en años distintos: en 1998, con unos 4 424 m³/s estimados, el río no se desbordó en la ciudad; en 2017, con menos, sí. El cauce urbano perdió capacidad entre ambos eventos (§1.7).
4. El Bajo Piura no tiene estación. Las horas de llegada del agua a Catacaos en 2017 salen de INDECI (aproximadas) y de crónicas, no de mediciones.

## Convenciones

- **Medido**: valor registrado por una estación (PECHP, SENAMHI, ANA). **Estimado**: valor calculado o reconstruido (modelo, curva de descarga extrapolada, estudio posterior). **Prensa**: cifra publicada por un medio sin documento técnico detrás que la respalde.
- Estación de referencia: se indica siempre la que cita la fuente. Puente Sánchez Cerro (estación del PECHP en la ciudad) y Puente Eguiguren (estación SENAMHI 210503) son secciones distintas del mismo tramo urbano; SENAMHI les aplica los mismos umbrales (900 / 1 290 / 1 900 m³/s). La presa Los Ejidos (PECHP) está inmediatamente aguas arriba de la ciudad. El puente Andrés Avelino Cáceres ("Cuarto Puente") es otro puente del tramo urbano; en las fuentes aparece como punto de desborde, no como estación. No se mezclan sin decirlo.
- Horas en hora de Perú (UTC−5). Separador de miles: espacio. Coma decimal.

## 1. Eventos

### 1.1 El Niño 1925

- Caudal: sin dato verificado. La serie instrumental de máximos instantáneos de Sánchez Cerro empieza en 1926 (ANA-DEPHM, p. 79-80, [PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/972/descargar)).
- Impactos, según prensa de la época recopilada por el IGP: "el puente de la ciudad fue destruido y varios barrios inundados entre el 23 y 24 de febrero"; en marzo, Castilla y parte del Bajo Piura quedaron como "enormes lagos"; en Catacaos hubo personas aisladas en los techos; muertes por tifus (A. Martínez y K. Morón, "Comparación entre los impactos de los eventos El Niño costero 1925 y 2017", boletín IGP, 2017, [PDF](https://repositorio.igp.gob.pe/bitstreams/4b825f86-2ab5-440c-9800-428fd56ef422/download)). UDEP Hoy también sitúa el desborde el 23 de febrero de 1925 ([nota](https://www.udep.edu.pe/hoy/?p=134329)).
- Hubo además un desborde en 1972 en Catacaos, mencionado de paso en un testimonio ("En el desborde del río en 1972"; El Tiempo, 27-mar-2025). Sin otro dato verificado.

### 1.2 El Niño 1982-83

#### Caudales (río Piura)

| Estación | Valor (m³/s) | Fecha | Tipo | Fuente |
|---|---|---|---|---|
| Puente Sánchez Cerro | 2 478 | 30-mar-1983 | Máximo instantáneo | CAF, *Las lecciones de El Niño. Perú*, vol. V (2000), p. 37 ([PDF](https://dipecholac.net/docs/files/996-publicacion-caf-peru-nino-97-98.pdf)) |
| "Puente Sánchez Cerro/los Ejidos" | 3 200 | 1983 | Sin especificar | ANA-DEPHM, estudio de puntos críticos del río Piura, p. 74, que cita el Plan de defensas ribereñas 2007 ([PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/972/descargar)) |
| Sin estación | 2 300 | 1983 | Sin especificar | OPS/OMS, *Crónicas de desastres: Fenómeno El Niño 1997-1998* (2000), cap. 4, p. 35 ([PDF](https://eird.org/esp/cdcapra/pdf/spa/doc12863/doc12863-4.pdf)) |
| Sin estación | 1 500 | 30-ene-1983 | Prensa ("un millón 500,000 litros por segundo") | Crónica de J. A. Vadillo, El Peruano, 9-abr-2023 ([nota](https://www.elperuano.pe/noticia/209618-el-nino-mas-majadero-fue-el-de-1983-cronica)) |

Las fuentes discrepan en más de 700 m³/s y ninguna explica de dónde sale su cifra. La más cercana al evento con estación identificada es CAF (2 478).

#### Lluvia

"De Diciembre 1982 y Junio 1983, llovió en Piura unos 3400 mm" (ANA-DEPHM, p. 73, sin estación precisa). Isoyetas de SENAMHI para setiembre de 1982 a abril de 1983: entre 400 y 4 100 mm en la cuenca, con el máximo en los alrededores de Chulucanas y Yapatera (SENAMHI, *Caracterización climática cuenca del río Piura*, 2004, p. 57-58, [PDF](https://www.senamhi.gob.pe/usr/cmn/pdf/PROCLIM_proclim_piura.pdf)). CAF describe que en 1982-83 el caudal del Piura "se incrementó notablemente a partir de enero del 83 prolongándose hasta mayo e inclusive junio" (p. 37).

#### Impactos

- Las primeras lluvias fuertes cayeron el 28 y 29 de enero de 1983; hubo inundaciones en Piura y Castilla y se levantó de urgencia una defensa ribereña en la calle Lima (crónica de El Peruano, 9-abr-2023). Es una crónica periodística.
- En el Bajo Piura, las lluvias alcanzaron el valle, "donde la pendiente muy reducida del río no permitieron el escurrimiento natural" (ANA-DEPHM, p. 73).
- El encauzamiento urbano del río Piura, diseñado para 4 000 m³/s, se construyó después de El Niño de 1983 (ANA-DEPHM, p. 73).
- Cifras: El Peruano (6-mar-2016) da 74 220 habitantes afectados en Piura ([nota](https://www.elperuano.pe/noticia/38870-historia-deel-nino)); es prensa. Las tablas DesInventar del inventario de SENAMHI no se usan porque la extracción del PDF no permite asignar con seguridad cada fila a su año (ver §4). Damnificados y fallecidos por distrito: sin dato verificado.

### 1.3 El Niño 1997-98

#### Caudales (río Piura)

| Estación | Valor (m³/s) | Fecha | Tipo | Fuente |
|---|---|---|---|---|
| Puente Sánchez Cerro | 4 424 | 12-mar-1998 | Máximo instantáneo, obtenido con "métodos estimativos" | CAF (2000), p. 36-37 ([PDF](https://dipecholac.net/docs/files/996-publicacion-caf-peru-nino-97-98.pdf)) |
| Río Piura (sin estación) | 4 424 | 1998 | "caudal pico estimado" | ANA-DEPHM, p. 73 ([PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/972/descargar)) |
| Puente Sánchez Cerro | 3 367 | 1998 | Sin especificar | CENEPRED, *Potenciales impactos de inundaciones río Piura*, ago-2015, lámina 2 ([PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/2654/descargar)) |
| Puente Sánchez Cerro | 601,1 | dic-1997 a may-1998 | Caudal medio del periodo ("superior en 721 % respecto de su normal") | CAF (2000), p. 37 |

OPS repite la cifra: "el caudal máximo observado fue de 4.424 m3/s el 12 de marzo" (OPS/OMS, *Crónicas de desastres: Fenómeno El Niño 1997-1998*, cap. 4, p. 35, [PDF](https://eird.org/esp/cdcapra/pdf/spa/doc12863/doc12863-4.pdf)). Hora del pico: sin dato verificado.

Sobre la medición, CAF advierte: "Es importante destacar la dificultad que se presentó para la medición de caudales y volúmenes extraordinarios, lo que obligó al uso de métodos estimativos en base a lecturas de milímetros sobre la altura alcanzada por el agua, en secciones conocidas del río" (p. 36). El 4 424 es, por tanto, una estimación. La cifra de 3 367 de CENEPRED no trae fecha ni explicación.

#### Impactos

- **Ciudad de Piura**: según ANA-DEPHM, "El encauzamiento del río diseñado para 4000 m3/s (construido después del fenómeno El Niño del año 1983) protegió de los desbordes en la ciudad. Los puentes Piura y Bolognesi colapsaron por problemas de socavación" (p. 73). CAF registra el colapso de los puentes Bolognesi, San Miguel de Piura e Independencia, entre otros de la región, "por crecida del caudal del río y erosión en las bases" (p. 61). La inundación de la ciudad en 1998 fue sobre todo pluvial, por falta de capacidad de los drenes, que además estuvieron cerrados durante las crecidas (ANA-DEPHM, p. 73).
- **Puentes de la ciudad**: el puente Bolognesi cayó el 16 de marzo de 1998 a las 10:20 y "20 personas murieron"; el San Miguel había caído cuatro días antes (Infomercado, 14-dic-2018, [nota](https://infomercado.pe/motos-lineales-en-piura-20-anos-de-un-servicio-que-no-se-ha-podido-erradicar/)). Es versión de prensa; no se encontró cifra oficial de víctimas. En el puente Cáceres, "En 1998 este puente quedó fuera del reglamento porque el agua llegó a tocar el tablero" (M. Farías, UDEP Hoy, 21-sep-2017, [nota](https://www.udep.edu.pe/hoy/?p=72902)).
- **Ciudad frente a Bajo Piura**: CAF afirma que en Piura y Castilla "la causa de la destrucción fue solamente la lluvia, porque el río no se desbordó en ese sector. En cambio, en los demás distritos y otros pueblos menores, localizados aguas abajo de la ciudad de Piura, la afectación se magnificó debido a numerosos desbordes del río del mismo nombre". Distritos de la provincia de Piura "en orden de mayor afectación": La Arena, Tambogrande, Piura, Castilla, Catacaos, Curamori (p. 163-164).
- **Bajo Piura**: CAF menciona viviendas afectadas "por inundaciones prolongadas" en El Arenal, Curamori, Chato Chico y El Tallán, entre otras localidades; evacuados: 2 300 personas en Curamori, 700 en La Arena y 330 en Tambogrande, "la zona se mantuvo largo tiempo inundada"; daños a colectores en Catacaos; en Sechura, desborde del dren Sechura con daños menores (p. 62 y 164). Horas de llegada y roturas de diques: sin dato verificado.
- **Cifras**: El Peruano (6-mar-2016) da 120 000 damnificados en Piura, "el departamento con más damnificados" (prensa). Fallecidos por inundación en Piura: sin dato oficial verificado. Superficie agrícola: 15 257 ha, de ellas 6 328 perdidas (CAF, p. 118). Viviendas por distrito: sin dato verificado.
- **Lluvia**: Piura 412,2 mm en febrero de 1998; Miraflores 777,3 mm frente a 324,5 mm en las mismas fechas de 1982-83, según la UDEP citada por OPS (cap. 4, p. 34-35); Chulucanas hasta 408 mm en diciembre de 1997 (OPS, cap. 11, p. 254, [PDF](https://eird.org/esp/cdcapra/pdf/spa/doc12863/doc12863-11.pdf)).
- **Sechura (laguna La Niña)**: la laguna Ramón, que recibe las aguas del río Piura, "llegó a unirse con las aguas del Río Motupe-La Leche formando una sola laguna grande, la cual fue bautizada por la comunidad con el nombre de Laguna La Niña"; se secó meses después (CAF, p. 37).
- **Erosión del cauce**: en 1998 "la erosión llegó a la cota 16,8 msnm" en el tramo urbano (Jorge Reyes, UDEP Hoy, 16-mar-2023, [nota](https://www.udep.edu.pe/hoy/2023/03/jorge-reyes-la-capacidad-aproximada-actual-del-rio-piura-es-de-2000-m3-s/)). Esa erosión aumentó la capacidad del cauce durante la crecida.

Lectura: con un caudal estimado mayor que el de 2017, el río no se desbordó en la ciudad en 1998. Entre 1998 y 2017 el cauce urbano perdió capacidad por sedimentación (ver §1.7). Por eso un mismo caudal no produce el mismo impacto en años distintos, y las declaraciones de impacto deben fecharse.

### 1.4 Crecidas de 1999 y 2002

- 1999: "en verano del año 1999 se produjo una crecida con 3,100 m3/s" (ANA-DEPHM, p. 73), sin estación ni fecha.
- 2002, caudal: 3 642 m³/s en "Puente Sánchez Cerro/los Ejidos" (ANA-DEPHM, p. 74, cita del Plan de defensas ribereñas 2007). Fuente única, sin fecha; no se encontró otra que lo confirme.
- 2002, impactos: SENAMHI registra "Desborde del río Piura" el 6 de abril de 2002 en Catacaos ("11700 damnificados por inundación por cuenca ciega"), Cura Mori (8 390 damnificados) y El Tallán (1 655), y el 7 de abril en Bernal (5 895), Cristo Nos Valga (3 852) y Sechura (86) (SENAMHI, *Inventario de datos de eventos de inundaciones del Perú*, anexo C, p. 35, [PDF](https://www.senamhi.gob.pe/load/file/01401SENA-99.pdf)). En Catacaos la fuente mezcla desborde y cuenca ciega (lluvia). El mismo informe resume, citando a INDECI (2010), que en el periodo pluvial 2001-2002 "los daños más resaltantes se han manifestado en la zona conocida como 'Bajo Piura', perteneciente a las Provincias de Piura y Sechura" (p. 20). Hora y lugar de las roturas: sin dato verificado.

### 1.5 Niño costero 2017 (desborde del 27 de marzo)

#### Caudales

| Estación | Valor (m³/s) | Fecha y hora | Tipo | Fuente |
|---|---|---|---|---|
| Presa Los Ejidos (aguas arriba de la ciudad) | 3 468 | 27-mar-2017, 12:00 | Registrado por el operador (PECHP); pico | Reyes y Terrones, LACCEI 2020, p. 1 ([PDF](https://laccei.org/LACCEI2020-VirtualEdition/full_papers/FP275.pdf)); hora en LACCEI 2020 paper 276, p. 1 ([PDF](https://proyectofortalecimientodelsinacti.prociencia.gob.pe/wp-content/uploads/2020/10/LACCEI_2020_paper_276-Marina-Farias.pdf)) |
| Presa Los Ejidos | 4 023 | 27-mar-2017 | Estimado (recálculo con niveles registrados) | Reyes y Terrones, LACCEI 2020: "asciende a 4023 m3/s y difiere en un 16% del valor registrado" |
| Presa Los Ejidos | 2 900 | pronóstico para las 22:00 del 26-mar | Pronóstico del SAT (modelo NAXOS), no medición | LACCEI 2020 paper 276, p. 1 |
| Puente Sánchez Cerro | 2 754,5 | 27-mar-2017 | Media diaria (máxima del mes), PECHP | PECHP, Informe Hidrometeorológico marzo 2017, tabla de descargas medias diarias ([PDF](https://cdn.www.gob.pe/uploads/document/file/3274125/Informes%20T%C3%A9cnicos%20hidro%20N%C2%B0%2000003-2017.pdf)) |
| Presa Los Ejidos (estación El Papayo) | 2 735,0 | 27-mar-2017 | Media diaria, PECHP | ídem |
| Río Piura, sin estación | 3 016 | 27-mar-2017 | "causante de los desbordes"; sin método | INGEMMET, Informe técnico A6787, p. 7 ([PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/3969/descargar)) |
| Río Piura, sin estación | 3 800 | 27-mar-2017 | "máxima avenida"; sin método | INDECI, *Compendio Estadístico 2017*, p. 28 ([PDF](https://cdn.www.gob.pe/uploads/document/file/1048401/20180227171454120200726-15599-1ptpifw.pdf)) |
| "A la ciudad de Piura" | 3 465 | 27-mar-2017 | Estimado "según los datos de monitoreo del nivel de agua" | JICA / CTI Engineering, *Estudio básico de la demanda de control de inundaciones* (2017), parte 03, p. 48 ([PDF](https://openjicareport.jica.go.jp/pdf/1000034201_03.pdf)) |
| Tambogrande | 2 852 | 26-mar-2017, 14:00 | PECHP vía tuit del COEN, recogido por prensa | América TV ([nota](https://www.americatv.com.pe/noticias/actualidad/piura-ejecutivo-toma-medidas-evitar-mas-danos-crecida-rio-n270503)) |
| Tambogrande | 2 676,0 | 26-mar-2017 | Caudal diario, PECHP (27-mar: 1 363,4) | PECHP, informe marzo 2017, tabla Río Piura |
| Puente Ñácara | 929,1 | 26-mar-2017 | Caudal diario, PECHP (27-mar: 418,4; máximo del mes 940,3 el 4-mar) | ídem |

Lo que hay que saber de la cifra de 3 468 m³/s: los dos artículos técnicos de la UDEP y el informe de INGEMMET (p. 7: "3 468 m3/seg (presa Los Ejidos)") la ubican en la presa Los Ejidos, no en el puente Sánchez Cerro. JICA la recoge como versión oída para Sánchez Cerro ("Se dice que el caudal que pasó por el puerto Sánchez, cerro ... fue de 3,468 m3/s", p. 12). Reyes y Terrones advierten que "se tienen dudas razonables de la confiabilidad de los aforos en la presa Los Ejidos" y que su recálculo da 4 023 m³/s. La prensa de esos días publicó otras cifras sin estación: "más de 2,900 metros por segundo" (Andina, 27-mar, 08:16, [nota](https://andina.pe/agencia/noticia-se-desborda-rio-piura-y-aguas-inundan-hasta-plaza-armas-660105.aspx)), "hasta 2, 700 metros cúbicos por segundo" (El Peruano, 27-mar, 23:16, [nota](https://www.elperuano.pe/noticia/53352-rio-piura-se-desborda-e-inunda-las-calles)), "llegó a superar los 3400" (Mongabay, 28-mar, [nota](https://es.mongabay.com/2017/03/dia-despues-las-consecuencias-los-desbordes-e-inundaciones-del-rio-piura/)). Son versiones de prensa.

Medias diarias en Sánchez Cerro alrededor del pico (PECHP, mismo informe): 26-mar 1 988,9; 27-mar 2 754,5; 28-mar 1 557,5; 31-mar 1 909,3.

#### Lluvia

PECHP, marzo de 2017 (total mensual / normal / máxima diaria, en mm): Chulucanas 1 154,6 / 100,1 / 178,0; Tambogrande 1 149,8 / 50,1 / 180,0; Piura 456,0 / 31,8 / 84,6 ([informe](https://cdn.www.gob.pe/uploads/document/file/3274125/Informes%20T%C3%A9cnicos%20hidro%20N%C2%B0%2000003-2017.pdf)). El aliviadero Maray, que pasa excedentes del reservorio San Lorenzo a la cuenca del Piura, llegó a "valores extremos de 670 m3/s" en marzo de 2017 (LACCEI 2020 paper 276, p. 2). El episodio que causó el desborde fue la lluvia que "inició el día sábado 26 de marzo a las 5:30 pm y finalizó el domingo 27 de marzo a las 8:30 am. Tras 15 horas de lluvia, el río Piura se desbordó" (INGEMMET A6787, p. 7; los días de la semana están errados en la fuente: el 26-mar-2017 fue domingo). SENAMHI registró en Partidor (Tambogrande) 258,5 mm en 24 horas en marzo de 2017, récord de la estación (SENAMHI, *Monitoreo de lluvias en el norte, enero-marzo 2017*, [PDF](https://www.senamhi.gob.pe/load/file/02231SENA-10.pdf)). Para el 27-mar en Cura Mori, el plan distrital cita a SENAMHI e INDECI: "solo en una hora cayó 40, 1 milímetros de precipitaciones, dando un acumulado en las últimas 24 horas de 57,6 milímetros" (Municipalidad de Cura Mori, PPRRD 2019-2021, p. 14-15, [PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/6211/descargar)).

#### Cronología del 26 y 27 de marzo (hora de Perú)

La única versión oficial con horas es la de INDECI: "Producto del desborde del rio Piura el 27 de marzo aproximadamente a las 6:00 hrs. en lugares críticos de la Ciudad de Piura, Catacaos y Cucungará (Cura Mori), Pedregral Chico y Grande y al promediar las 10:00 hrs., el agua alcanzó su punto crítico, ingresando a las calles de Piura, Castilla, Cucungará, Catacaos y poblados Aledaños" (INDECI, *Boletín Estadístico Virtual de la Gestión Reactiva* N.° 07, jul-2017, p. 29 del PDF, [PDF](https://portal.indeci.gob.pe/wp-content/uploads/2019/01/201708091706381.pdf)). El resto de las horas viene de crónicas y testimonios. No se encontró registro oficial de la hora de cada rotura de defensa.

| Hora | Lugar | Qué pasó | Fuente |
|---|---|---|---|
| 26-mar, mediodía | Bajo Piura | Audio del Gobierno Regional pide a la población del Bajo Piura buscar refugio | Ralph Zapata, crónica en UDEP Hoy, 27-abr-2017 ([nota](https://www.udep.edu.pe/hoy/2017/04/a-un-mes-de-la-inundacion-en-piura/)) |
| 26-mar, tarde y noche | Simbilá (Catacaos), Cura Mori | En Simbilá, "más de cien familias habían dejado su hogar"; en Cura Mori, vecinos se niegan a evacuar; soldados colocan sacos en el dique de Simbilá | ídem |
| 26-mar, 18:00 | Piura | Hora anunciada para el paso de la creciente; "no ocurrió" | El Regional de Piura, 27-mar-2022 ([nota](https://elregionalpiura.com.pe/index.php/elregional-blog/55912-reflexiones-del-peor-desastre-de-la-historia-de-piura-ocurrido-en-el-2017)) |
| 26-mar, 22:00 | Los Ejidos | Hora del pico pronosticado por el SAT (2 900 m³/s) | LACCEI 2020 paper 276, p. 1 |
| 27-mar, 04:00 | Simbilá (Catacaos) | "fotos del río Piura rebosando los sacos de ese dique de Simbilá" | Zapata, UDEP Hoy |
| 27-mar, ~06:00 | Piura y Castilla | El agua entra por las zonas bajas de Piura y Castilla | El Regional de Piura, 27-mar-2022 |
| 27-mar, ~07:00 | Piura (Quinta Julia, puente San Miguel) | El río sale por encima de los sacos y de los muros de la defensa | Zapata, UDEP Hoy |
| 27-mar, mañana (nota de 08:16) | Piura centro, Castilla | Desborde "por las compuertas de las calles Lima con Cajamarca", a la altura del puente Sánchez Cerro, del puente Cáceres y de la calle Tacna de Castilla; el agua llega a la plaza de Armas | Andina, 27-mar-2017 |
| 27-mar, después de las 09:00 | Puente Cáceres ("Cuarto Puente") | "el agua pasaba por encima del viaducto"; puentes cerrados, sin paso entre Piura y Castilla; dos horas después el agua alcanza 1,50 m en el centro de Piura | Zapata, UDEP Hoy |
| 27-mar, ~10:00 | Bajo Piura | "comenzó a inundarse desde las 10 am, luego de que se rompieran los diques de Narihualá, Pedregal y Chato Chico" (prensa); en Catacaos, "A las 10:00 de la mañana, el agua rompe el dique de sacos" (crónica) | El Comercio, 28-abr-2017 ([nota](https://elcomercio.pe/peru/mes-desborde-rio-piura-inundo-ciudad-417267-noticia/)); Correo, 25-mar-2022 ([nota](https://diariocorreo.pe/edicion/piura/cronica-27-marzo-piura-noticia/)) |
| 27-mar, después de las 10:00 | Catacaos (av. José Cayetano Heredia, mercado) | "El río ya se salió"; después de las 11:00 las viviendas de Catacaos y Nuevo Catacaos ya estaban inundadas | Testimonio en El Tiempo, 27-mar-2025 ([nota](https://eltiempo.pe/local/catacaos-desborde-del-rio-piura-2017-una-casona-y-el-techo-de-una-casa-deshabitada-salvo-vidas-lr/)) |
| 27-mar, 12:00 | Los Ejidos | Pico registrado: 3 468 m³/s | LACCEI 2020 paper 276, p. 1 |
| 27-mar, 14:00-14:30 | Catacaos (plaza) | "el agua subía rápidamente"; media hora después hay personas atrapadas en la plaza de Catacaos; rescate con botes del Ejército | Zapata, UDEP Hoy |
| 27-mar, después de las 23:00 | Catacaos | "el caudal del río comenzó a disminuir" | Testimonio en El Tiempo, 27-mar-2025 |
| 28-mar, 08:00 | Pedregal Grande (Catacaos) | "un éxodo humano salía desde el fondo de sus casas" a través del agua | Zapata, UDEP Hoy |
| 31-mar | Catacaos | "un nuevo desborde regresó las aguas a varios centros poblados de Catacaos"; brechas en las defensas en Viduque, Narihualá y Tres Marías | Mongabay, 1-abr-2017 ([nota](https://es.mongabay.com/2017/04/emergencia-piura-balance-mes-funesto-norte-del-peru/)) |

Lectura (estimación del observatorio, no dato oficial): en 2017 el agua salió del cauce en la ciudad y en el Bajo Piura casi al mismo tiempo, hacia las 06:00 (INDECI), unas seis horas antes del pico registrado en Los Ejidos (12:00). En Simbilá el dique ya se rebalsaba a las 04:00. Los diques de Narihualá, Pedregal y Chato Chico cedieron hacia las 10:00 y el agua subió en el centro de Catacaos entre las 10:00 y las 14:00. El agua no "viajó" de la ciudad a Catacaos: el río desbordó por varios puntos del tramo a la vez, con el cauce lleno. Por eso este evento no sirve para medir un tiempo de tránsito ciudad-Catacaos; sirve para saber que, con el cauce lleno, el Bajo Piura se inunda a la misma hora que la ciudad o antes. Aguas arriba, el máximo en Tambogrande (2 852 m³/s a las 14:00 del 26-mar) precedió en unas 22 horas al pico de Los Ejidos (12:00 del 27-mar), en línea con el desfase de "18 horas aproximadamente" entre ambas estaciones que da LACCEI 2020 paper 276 (p. 6). Insumo para `docs/tiempos-transito.md`.

#### Cómo y dónde se rompieron las defensas

**En la ciudad** (INGEMMET A6787, p. 38-40, [PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/3969/descargar)): el primer obstáculo fue el puente Andrés Avelino Cáceres, cuya sección "resultó insuficiente". El remanso aguas arriba inundó la urbanización Los Cocos del Chipe (margen derecha; marca de 0,45 m) y, en la margen izquierda, la Universidad Nacional de Piura (1,2 m según la foto 10 del informe), el centro comercial Open Plaza y el terminal terrestre de Castilla. El agua rebosó sobre la losa del puente Cáceres y desbordó aguas abajo por ambas márgenes: por la derecha, por las calles Chirichigno, Arequipa y La Libertad hasta la plaza de Armas; por la izquierda, por la av. Guillermo Irazola hasta el hospital Cayetano Heredia y el mercado central de Castilla. JICA da otra explicación para parte del área urbana: el agua entró "no por el desbordamiento del agua del río sino por la entrada del agua desde los espacios abiertos de las juntas de parapetos construidos sobre el dique" (JICA 2017, parte 03, p. 47).

**En el Bajo Piura**: las inundaciones entre Simbilá y Chato Chico "tienen como causa principal la erosión fluvial sufrida en cinco puntos del muro de encauzamiento de tierra (dique) de la margen izquierda del río Piura" (INGEMMET A6787, p. 43-50). El muro era de arena y limos compactados, sin enrocado en su cara interna; el río subió hasta el tope, erosionó la cara interna y rebosó por encima:

| Sector (distrito de Catacaos) | Longitud rota (m) | Zonas inundadas |
|---|---|---|
| El Rancho | 61 | Catacaos y Simbilá |
| Pedregal | 90 | Pedregal, Pedregal Chico, Pedregal Grande y Cucungará |
| Puente Independencia (unos 500 m aguas abajo) | 65 | Cucungará, Pozo de los Ramos, Chato Chico y Chato Grande |
| Los Mores | 140 | (mismo proceso que El Rancho y Pedregal) |
| Pan de Azúcar | 108 | Cucungará, Pozo de los Ramos, Chato Chico y Chato Grande |

INGEMMET no da horas para estas roturas. Otras versiones: JICA registra unos 100 m destruidos en el dique de Viduque (p. 12) y, en la margen derecha, la inundación de Villa Chatito y El Tallán por destrucción del dique en varios tramos (p. 47-48); RPP describe el ingreso "por el dique debilitado de Viduque, en Simbila" hacia Pedregal, La Campiña y Cura Mori (3-abr-2017, [nota](https://rpp.pe/peru/piura/cronica-el-rio-piura-se-llevo-los-bienes-pero-no-las-esperanzas-noticia-1041296)); Mongabay, brechas en Viduque, Narihualá y Tres Marías (1-abr-2017).

#### Impactos por localidad

- **Piura (centro)**: calles inundadas hasta la plaza de Armas; plaza Tres Culturas, calle Lima, Corte Superior de Justicia (Andina; El Peruano; Zapata). Agua a 1,50 m en el centro (Zapata). Área inundada en el distrito: 19,86 km² (INDECI, análisis geoespacial 2017, citado en el PPRRD de Cura Mori, p. 37).
- **Castilla**: en el mercado, a tres cuadras del río, "el agua alcanzó el metro y veinte centímetros"; el hospital José Cayetano Heredia se inundó (Mongabay, 1-abr-2017). Área inundada: 17,76 km² (INDECI 2017, en PPRRD Cura Mori, p. 37).
- **Catacaos**: según el COER, "10 de los 14 centros poblados que tiene Catacaos están bajo el agua" (Mongabay, 1-abr-2017). Caseríos citados como los más afectados: Pedregal Grande, Pedregal Chico, Chato Chico, Molino, Santa Rosa, Nuevo Catacaos, Viduque (Mongabay, 28-mar-2017); agua estancada en Pedregal Grande, Pedregal Chico, Narihualá, Monte Sullón y Viduque (Mongabay, 1-abr-2017). Área inundada: 27,39 km² (INDECI 2017, en PPRRD Cura Mori, p. 37).
- **Cura Mori**: "totalmente inundados" (Mongabay, 1-abr-2017). Es el distrito con mayor población en centros poblados inundados (4 230 habitantes) y 32,51 km² inundados (INDECI 2017, en PPRRD Cura Mori, p. 37). El plan distrital atribuye además daños al "desborde del Dren 1308" (p. 14). Cifras de INDECI para el distrito: Informe de Emergencia N.° 467 del COEN (14-abr-2017): 961 afectados, 154 damnificados, 244 viviendas afectadas, 36 colapsadas (PPRRD Cura Mori, p. 15). La base de datos de INDECI citada en el mismo plan registra 236 damnificados, 1 153 afectados, 58 viviendas destruidas y 298 afectadas, todo bajo "lluvia intensa" y cero bajo "inundación" (p. 15). Estas cifras parecen bajas frente a las crónicas; la diferencia no está explicada.
- **El Tallán**: 33,83 km² inundados, la mayor área del cuadro (INDECI 2017, en PPRRD Cura Mori, p. 37). Sin dato verificado de hora de llegada ni de viviendas.
- **La Arena**: 1,73 km² inundados; **La Unión**: 14,53 km² (INDECI 2017, en PPRRD Cura Mori, p. 37). INDECI cita a Veintiséis de Octubre, Castilla, La Arena, La Unión, Las Lomas y Catacaos entre los "distritos que resultaron inundados" (*Compendio 2017*, p. 28). Sin dato verificado de viviendas ni de hora.
- **Sechura**: INDECI describe daños por lluvia (asentamientos humanos inundados, carretera Sechura-Bayóvar cortada por una quebrada), no por el río (*Compendio 2017*, p. 28).
- **Fallecidos en el área inundada**: en Catacaos y Cura Mori, "the deep, fast-moving water killed four people" (ISET-International, *Learning from El Niño Costero 2017*, oct-2017, p. 25, [PDF](https://i-s-e-t.org/wp-content/uploads/Learning-from-El-Nino-Costero-2017-Opportunities-for-building-resilience-in-Peru.pdf)). Sin cifra oficial por distrito.
- **Albergues**: "Se instalaron 34 albergues con un total de 1985 carpas albergando una población de 11 mil 964 personas", en Catacaos y Cura Mori (INDECI, *Compendio 2017*, p. 28). El mismo compendio menciona los albergues de damnificados de los km 975 y 980 de la Panamericana Norte.
- **Bernal, Vice, Bellavista de la Unión, Rinconada Llicuar**: sin dato verificado.

#### Cifras regionales

- Las cifras regionales cambian según la fecha de corte. Ejemplos: COEN vía El Comercio, 28-abr-2017: 42 983 damnificados, 356 120 afectados, 16 fallecidos, 4 485 viviendas colapsadas, 4 066 inhabitables ([nota](https://elcomercio.pe/peru/mes-desborde-rio-piura-inundo-ciudad-417267-noticia/)); INDECI, *Compendio 2017*: 89 709 damnificados, 375 265 afectados, 18 fallecidos (p. 13-14). Todas cubren la temporada entera y todo el departamento.
- Región Piura, según el COEN citado por El Comercio (28-mar-2018, 08:30, [nota](https://elcomercio.pe/peru/piura-ano-tragedia-situacion-actual-nino-costero-noticia-507536-noticia)) y por El Tiempo (27-mar-2025): 91 835 damnificados, 310 570 afectados, 17 fallecidos, 39 heridos, 4 desaparecidos, 5 724 viviendas colapsadas, 8 469 inhabitables, 71 008 afectadas (esta última solo en El Comercio), 711 colegios y 195 establecimientos de salud dañados. Son cifras de toda la temporada de lluvias de 2017 en la región, no solo del desborde del 27-mar. Es cita de prensa de un dato oficial; falta ubicar el informe del COEN original (ninguna de las dos notas da número ni fecha).
- Área inundada en la provincia de Piura: 163,94 km² (INDECI y CONIDA, imágenes satelitales, citado en el PPRRD de Cura Mori, p. 37).
- Más de 10 000 personas rescatadas por la Fuerza Aérea hasta la madrugada del 28-mar (Mongabay, 28-mar-2017).

### 1.6 Ciclón Yaku y Niño costero 2023 (febrero a abril)

Resumen: en la ciudad, el río Piura pasó el umbral naranja (1 290 m³/s, el de entonces; desde dic-2026, 1 300) en Sánchez Cerro pero no llegó al rojo (1 900). No se encontró fuente que registre desborde del río en Piura, Castilla ni el Bajo Piura. Hubo desbordes aguas arriba (Tambogrande, Curumuy). Los daños de la ciudad y del Bajo Piura vinieron de la lluvia: cuencas ciegas, drenes y aniegos.

#### Caudales (río Piura)

| Estación | Valor (m³/s) | Fecha y hora | Quién mide / tipo | Fuente |
|---|---|---|---|---|
| Puente Sánchez Cerro | 1 664 | 16-mar-2023, 06:00 | PECHP; lectura puntual, máximo documentado de la temporada | UDEP Hoy, 16-mar-2023: "A las 6:00 a. m., llegó a los 1664 m3/s" ([nota](https://www.udep.edu.pe/hoy/2023/03/jorge-reyes-la-capacidad-aproximada-actual-del-rio-piura-es-de-2000-m3-s/)) |
| Puente Sánchez Cerro | 1 366 | 16-mar-2023, 12:45 | PECHP | ídem; la Municipalidad de Castilla informó ese día que se descartaba "por ahora un posible desborde" ([nota](https://www.gob.pe/institucion/municastilla-piura/noticias/726990-caudal-en-estacion-puente-sanchez-cerro-continua-descendiendo-progresivamente)) |
| Puente Sánchez Cerro | 1 427 | 15-mar-2023, 10:00 | COER; se activa alerta naranja | [El Tiempo](https://eltiempo.pe/local/curumuy-rotura-de-dique-artesanal-provoca-desborde-del-rio-piura/); [Correo](https://diariocorreo.pe/peru/alerta-piura-aumento-caudal-rio-senamhi-coer-noticia/) |
| Puente Sánchez Cerro | 1 451 | 26-mar-2023, 10:00 | COER, alerta naranja | [La Hora](https://lahora.pe/hora-local/2023/03/26/como-va-el-caudal-del-rio-piura-hoy-domingo-26-de-marzo-de-2023-coer-piura-aj/) |
| Puente Ñácara | 1 110,69 | 14-mar-2023, 07:00 | SENAMHI; umbral rojo (1 100) | INDECI, Boletín de Aviso Hidrológico N.° 986-2023, p. 1 ([PDF](https://portal.indeci.gob.pe/wp-content/uploads/2023/03/BOLET%C3%8DN-INFORMATIVO-DE-AVISO-HIDROL%C3%93GICO-N%C2%B0986-2023-Del-14-03-2023.pdf)) |
| Tambogrande | 1 234 | 14-mar-2023, 07:00 | SENAMHI (estación automática), según prensa | El Tiempo ([nota](https://eltiempo.pe/local/rio-piura-en-alerta-amarilla-en-vivo-y-ultimas-noticias-de-hoy-13-de-marzo-de-2023-senamhi-coer-piura-gore-piura-lluvias-en-piura-aj/)) |
| Tambogrande | 1 249 | 14-mar-2023, 04:00 | COER; hora del desborde en Tambogrande | [La Hora](https://lahora.pe/hora-local/2023/03/14/ultimas-noticias-del-rio-piura-hoy-donde-se-desbordo-y-cual-es-el-caudal-del-puente-sanchez-cerro-senamhi-coer-peru-aj) |
| Tambogrande | 1 482 | 15-mar-2023, 06:00 | COER | [Infomercado](https://infomercado.pe/situacion-del-rio-piura-en-vivo-conoce-el-minuto-a-minuto-del-reporte-del-coer-14032023-esm/) |

**Serie horaria de SENAMHI** (API del Observatorio, archivada por el observatorio el 28-nov-2026 en `data/history/2023-0{2,3,4}/`; datos sujetos a revisión; URL de consulta `https://servicios.senamhi.gob.pe/api/hydrology/stations/{código}/hydrogram?type=HOURLY&variable=FLOW&date=YYYY-MM-DDTHH:00`). Comprobación: los valores de las 07:00 del 14-mar coinciden con los publicados (Ñácara 1 110,69, INDECI; Tambogrande 1 233,98, El Tiempo).

| Estación (código) | Máximo horario (m³/s) | Fecha y hora | Ventana archivada |
|---|---|---|---|
| Puente Ñácara (47E0415A) | 1 361,24 | 14-mar-2023, 13:00 | 21-feb a 30-abr-2023 |
| Tambogrande (47E0522C) | 1 441,69 | 15-mar-2023, 03:00 | 7-mar a 30-abr-2023 |
| Puente Eguiguren (210503) | sin serie 2023 en el archivo | — | — |

Lectura (estimación del observatorio): en marzo de 2023 el pico de Ñácara (13:00 del 14-mar) precedió en 14 horas al de Tambogrande (03:00 del 15-mar). En la ciudad, la lectura más alta publicada (1 664 en Sánchez Cerro) es de las 06:00 del 16-mar, 27 horas después del pico de Tambogrande, pero no se sabe si fue el pico real porque no hay serie horaria de Sánchez Cerro ni de Eguiguren para 2023. Hubo varios pulsos y aportes de quebradas intermedias; no sirve para fijar un tiempo de tránsito sin la serie de la ciudad.

Discrepancias: El Tiempo publicó 1 204 m³/s a las 10:00 del 16-mar en Sánchez Cerro, cifra que no encaja con 1 664 (06:00) y 1 366 (12:45) del mismo día ([nota](https://eltiempo.pe/local/caudal-del-rio-piura-continua-bajando/)). Mongabay escribió "casi 1700" sin fuente. En Tambogrande, los valores del COER (red del PECHP) y de la estación automática de SENAMHI difieren; se registran por separado. Puente Eguiguren (210503) y Los Ejidos: sin caudal publicado de 2023 encontrado.

#### Lluvia

- 5 al 14 y 23 al 31 de marzo: días "extremadamente lluviosos" en la costa norte; la primera racha fue "modulada por la presencia del ciclón … 'Yaku'" (SENAMHI, Boletín de Lluvias Región Norte, marzo 2023, p. 2, [PDF](https://www.senamhi.gob.pe/load/file/02245SENA-39.pdf)).
- 8 al 14 de marzo: Huarmaca 420,2 mm en la semana (SENAMHI, boletín semanal, [PDF](https://www.senamhi.gob.pe/load/file/02233SENA-246.pdf)).
- 28-mar al 4-abr: máximos diarios Miraflores 93,2, Morropón 114,1 y Chulucanas 161 mm; Chulucanas 361,9 mm en la semana. 5-6 de abril (07:00 a 07:00): Miraflores (Castilla) 75 mm, San Miguel (Catacaos) 93,7 mm, Chulucanas 73 mm (INDECI, Boletín de Monitoreo N.° 096, p. 4 y 12, [PDF](https://portal.indeci.gob.pe/wp-content/uploads/2023/04/BOLET%C3%8DN-INFORMATIVO-MONITOREO-DE-PELIGROS-Y-PERSPECTIVAS-N%C2%B0096-06-04-2023.pdf)).

#### Impactos

- **Tambogrande** (aguas arriba): "En la madrugada del día de hoy, se registró el desborde del río Piura, afectando a sectores del distrito de Tambogrande" (14-mar; INDECI, Informe de Emergencia N.° 2186, 27-jul-2023, p. 144, [PDF](https://portal.indeci.gob.pe/wp-content/uploads/2023/07/INFORME-DE-EMERGENCIA-N.%C2%BA-2186-27JUL2023-LLUVIAS-INTENSAS-EN-EL-DEPARTAMENTO-DE-PIURA-164-DEE.pdf)). La prensa dio 250, 300 o 370 viviendas afectadas según el medio.
- **Curumuy** (distrito de Piura, Medio Piura), 15-mar: "la rotura de un dique artesanal provocó un desborde, afectando a 690 hectáreas" (Junta de Usuarios, citada por [El Tiempo](https://eltiempo.pe/local/curumuy-rotura-de-dique-artesanal-provoca-desborde-del-rio-piura/)).
- **Catacaos**, 15-mar: el decano del Colegio de Ingenieros advirtió que en el "sector Rinconada de Catacaos, se ha filtrado agua del río por la parte inferior del dique" ([Correo](https://diariocorreo.pe/peru/lluvias-piura-cultivos-inundan-desborde-rio-medio-piura-noticia/)). No se encontró rotura.
- **Cura Mori**, 25-abr: "defensas ribereñas en las localidades de Chato Chico, Santa Rosa y San Antonio se encuentran afectadas ante el incremento del caudal" (COER, reporte N.° 79, en Informe de Emergencia 2186, p. 53); reforzamiento de dique en Santa Rosa y Chato Chico al 100 % el 26-abr (p. 51).
- **Sechura**, 20-mar, 18:30: desborde de la laguna La Niña, que destruyó la carretera Bayóvar-Chiclayo entre los km 6+000 y 6+100; el MTC lo atribuye a lluvias y a "las aguas que vierten del Rio Piura hacia las lagunas San Ramón y Ñapique" (Informe de Emergencia 2186, p. 2 y 126).
- **Cuencas ciegas** activadas al 23-mar, según el COER: Cura Mori unas 50, Catacaos unas 35, El Tallán 12, Castilla unas 4 más la quebrada Terela, Veintiséis de Octubre 3, Piura 2 (INDECI, Informe de Emergencia N.° 763, p. 29, [PDF](https://portal.indeci.gob.pe/wp-content/uploads/2023/03/INFORME-DE-EMERGENCIA-N%C2%BA-763-27MAR2023-LLUVIAS-INTENSAS-EN-EL-DEPARTAMENTO-DE-PIURA-55.pdf)). Veintiséis de Octubre, 24-mar: aniego de unos 1,50 m en la av. Los Algarrobos (p. 26). Defensoría del Pueblo: agua de "0.6 a 1 m de altura" en cuencas ciegas de Piura, Castilla, Veintiséis de Octubre y Catacaos tras las lluvias del 2 y 4 de abril ([NP 224](https://www.defensoria.gob.pe/wp-content/uploads/2023/04/NP-224-Caso-Cuencas-Ciegas-en-Piura.pdf)).
- **Simbilá**, 20-mar: socavación de la vía Catacaos-Dv. Catacaos en el km 2+350 (Informe de Emergencia 763, p. 15).
- **Pedregal Chico**: INDECI registra un centro poblado con ese nombre en Tambogrande (Valle de los Incas), distinto del de Catacaos (Informe 2186, p. 118). Pedregal Grande y La Legua: sin dato verificado.

Daños por distrito, enero a mayo de 2023, todos los peligros (SINPAD, en Informe de Emergencia 2186, p. 5, actualizado al 19-jul; Bellavista de la Unión, Bernal, Rinconada Llicuar y Sechura de la tabla de p. 8, al 9-jun):

| Distrito | Damnificados | Afectados | Viv. destruidas | Viv. inhabitables | Viv. afectadas | Fallecidos |
|---|---|---|---|---|---|---|
| Piura | 804 | 7 190 | 7 | 245 | 2 200 | 0 |
| Castilla | 1 692 | 10 400 | 4 | 654 | 4 335 | 0 |
| Veintiséis de Octubre | 3 457 | 13 010 | 180 | 924 | 4 324 | 0 |
| Catacaos | 590 | 32 090 | 43 | 134 | 9 428 | 0 |
| Cura Mori | 252 | 7 893 | 18 | 62 | 2 585 | 0 |
| El Tallán | 402 | 3 811 | 138 | 10 | 1 357 | 0 |
| La Arena | 45 | 15 856 | 14 | 4 | 5 220 | 0 |
| La Unión | 667 | 10 713 | 32 | 204 | 3 365 | 0 |
| Vice | 354 | 3 752 | 15 | 108 | 1 201 | 1 |
| Bellavista de la Unión | 36 | 816 | 21 | sin dato | 351 | sin dato |
| Bernal | 2 | 792 | sin dato | 1 | 265 | sin dato |
| Rinconada Llicuar | 5 | 1 442 | sin dato | 3 | 377 | sin dato |
| Sechura | 163 | 8 563 | 38 | 6 | 2 379 | sin dato |

Departamento de Piura (p. 5): 26 605 damnificados, 285 638 afectados, 12 fallecidos, 48 lesionados, 2 desaparecidos, 2 282 viviendas destruidas, 104 014 afectadas. Las cifras de fallecidos no coinciden entre tablas del mismo informe (12 en p. 5; 22 en la lista nominal del COEN al 2-jun, p. 9; 21 según COE Salud al 7-jun, p. 26). Estas cifras no se pueden asociar a un caudal: son daños por lluvia.

### 1.7 Capacidad del cauce urbano: por qué el mismo caudal no produce el mismo impacto

- Diseño: el encauzamiento urbano construido después de 1983 se diseñó para 4 000 m³/s (ANA-DEPHM, p. 73, [PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/972/descargar)). JICA (2017) da otra cifra: "De acuerdo con el Consejo de Recursos Hídricos de Cuenca Chira-Piura, el dique ha sido diseñado para un caudal de 1700 m3/s", y estima la capacidad del cauce a la altura de la ciudad "entre 1700 y 2000 m3/s" (parte 03, p. 47-48, [PDF](https://openjicareport.jica.go.jp/pdf/1000034201_03.pdf)). Las dos cifras de diseño no se concilian en las fuentes revisadas.
- Marzo de 2023: con ecosondaje del Instituto de Hidráulica de la UDEP, el equipo de Jorge Reyes estimó que "la capacidad aproximada actual del río es de 2000 m3/S" (UDEP Hoy, 16-mar-2023, [nota](https://www.udep.edu.pe/hoy/2023/03/jorge-reyes-la-capacidad-aproximada-actual-del-rio-piura-es-de-2000-m3-s/)). Es una estimación técnica, no una cifra oficial, y es anterior a la temporada 2026-27.
- 9 de marzo de 2023, opiniones de especialistas recogidas por El Tiempo (10-mar-2023, [nota](https://eltiempo.pe/local/rio-piura-amenaza-otra-vez-pero-con-menos-caudal-que-la-inundacion-del-marzo-del-2017-dp/)): con 556 m³/s en Sánchez Cerro "se había llegado hasta el 50 % de la capacidad hidráulica"; Mario Montero (ex gerente de operaciones del PECHP): "Si le pongo 1.000 m3/seg ya estaría al borde de la plataforma de concreto [de puentes]"; el decano del Colegio de Ingenieros, Hermer Alzamora: "con un caudal de 1.500 m³/seg, la ciudad y el Bajo Piura estarían en riesgo". Son opiniones, no impactos observados. Ese año el caudal en Sánchez Cerro llegó a 1 664 m³/s (ver §1.6) y no hubo desborde del río en la ciudad según las fuentes revisadas hasta ahora.
- Simulación de CENEPRED (ago-2015) para 24 km aguas abajo del puente Independencia: con 4 950 m³/s (periodo de retorno de 500 años) se estiman 5 860 ha agrícolas inundables y afectación en Cura Mori, La Arena, El Tallán y el centro poblado Chato Chico ([PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/2654/descargar)). Es un escenario modelado; la propia lámina advierte que el modelo de 100 años "No es real, se necesita más llanura o planicie en el modelo".
- Umbrales: el estudio técnico de SENAMHI que estimó umbrales de inundación para estas cuencas (J. Vidal, *Estimación de umbrales de inundación en las cuencas del Chira y Piura*, dic-2023, [PDF](https://www.senamhi.gob.pe/load/file/01403SENA-38.pdf)) da para Sánchez Cerro 960 / 1 280 / 1 800 m³/s (amarillo / naranja / rojo; regla de 4, 5 y 6,2 m; tabla 10, p. 42), para Puente Ñácara 218 / 690 / 1 151 (tabla 4, p. 26) y para Tambogrande 570 / 1 138 / 1 474 (tabla 8, p. 36). Son distintos de los que devuelve hoy la API (Eguiguren 900 / 1 290 / 1 900; Ñácara 647 / 830 / 1 100; Tambogrande 760 / 1 100 / 1 600). El observatorio usa los de la API (CLAUDE.md §2); la diferencia se anota para no confundir fuentes. El mismo estudio define el umbral rojo como el nivel en que "se declara una emergencia y se implementan acciones de evacuación" (tabla 2, p. 18), sin asociarlo a impactos observados por localidad.

## 2. Río Chira (Bajo Chira)

El Chira está regulado por el reservorio Poechos. El PECHP describió las crecidas de marzo de 2017 como "de magnitud controlables, las cuales fueron embalsadas en el caso del reservorio de Poechos" ([informe marzo 2017](https://cdn.www.gob.pe/uploads/document/file/3274125/Informes%20T%C3%A9cnicos%20hidro%20N%C2%B0%2000003-2017.pdf), p. 1). JICA resume que en el Chira "no es suficiente la capacidad hidráulica, razón por la cual se producen desbordamientos en todos los tramos" (JICA/MINAG, Estudio preparatorio, Anexo 4, Plan de control de inundaciones, 2013, tabla 2-9, [PDF](https://openjicareport.jica.go.jp/pdf/12125241_02.pdf)). Para Puente Simón Rodríguez (47E0B1DE), la estación que lee el observatorio en el Bajo Chira, no se encontró serie publicada de eventos anteriores a 2023; desde febrero de 2023 existe la serie horaria de SENAMHI archivada por el observatorio (§2.1).

### 2.1 Caudales

| Evento | Estación | Valor (m³/s) | Fecha | Tipo | Fuente |
|---|---|---|---|---|---|
| 1983 | Puente Sullana | 3 227,08 | 1983 | Máximo medio diario anual (DGIH-MINAGRI) | JICA/MINAG, *Appendix-5 Hydrologic Study of Chira River Basin*, tabla 4.4, p. 47 ([PDF](https://openjicareport.jica.go.jp/pdf/12123360_04.pdf)) |
| 1983 | Ardilla | 2 469,30 | 1983 | Máximo medio diario anual | ídem |
| 1983 | Chira (promedio mensual) | 1 646 | abr-1983 | Promedio mensual, "150% respecto a los valores normales" | CAF (2000), p. 36 ([PDF](https://dipecholac.net/docs/files/996-publicacion-caf-peru-nino-97-98.pdf)) |
| 1998 | Puente Sullana | 3 005,0 | 1998 | Máximo medio diario anual | JICA, p. 47-48 (alineación de la tabla reconstruida; ver nota) |
| 1998 | Ardilla | 3 620,8 | 1998 | Máximo medio diario anual | ídem |
| 1998 | Chira (promedio mensual) | cerca de 1 497 | abr-1998 | Promedio mensual; el río "no alcanzó en promedio los valores de 1982-83" | CAF (2000), p. 36 |
| 2017 | El Ciruelo | 2 286,2 | 31-mar-2017 | Instantáneo, PECHP | PECHP, informe marzo 2017, p. 2 |
| 2017 | Poechos, ingreso | 2 742,5 | 22-mar-2017 | Media diaria, PECHP | ídem, tabla del reservorio |
| 2017 | Poechos, aliviadero | 2 362,5 | 31-mar-2017 | Media diaria, PECHP (salida total 2 450,9; cota 99,70 msnm; 100,28 el 1-abr) | ídem |
| 2017 | Presa Sullana, río Chira | 2 969,6 | 31-mar-2017 | Media diaria, PECHP | ídem, tabla de descargas medias diarias |
| 2023 | Poechos, aliviadero | 2 945 | 16-17 abr-2023 | INDECI: "descargó por el aliviadero de la represa de Poechos un volumen de agua de 2945 m3/s" (sin tipo de registro) | INDECI, Informe de Emergencia N.° 2186, 27-jul-2023, p. 1 ([PDF](https://portal.indeci.gob.pe/wp-content/uploads/2023/07/INFORME-DE-EMERGENCIA-N.%C2%BA-2186-27JUL2023-LLUVIAS-INTENSAS-EN-EL-DEPARTAMENTO-DE-PIURA-164-DEE.pdf)); El Búho cita la misma cifra del PECHP para la estación "Río Chira-Poechos" la noche del 17-abr ([nota](https://elbuho.pe/?p=287476)) |
| 2023 | Laminación de Poechos | 3 200 | 27-abr-2023 | Alerta N.° 20-2023 del COER, vía prensa: "caudal de laminación de 3200 m3/s"; llegada al Bajo Chira prevista entre las 16:00 y las 17:00 | El Tiempo, 27-abr-2023 ([nota](https://eltiempo.pe/local/alerta-roja-en-el-bajo-chira-es-espera-incremento-del-caudal-en-las-proximas-horas/)) |

**Pte. Simón Rodríguez, serie horaria de SENAMHI 2023** (archivo del observatorio, `data/history/2023-0{2,3,4}/47E0B1DE.csv`; datos sujetos a revisión):

| Fecha | Valor (m³/s) | Hora | Qué pasaba |
|---|---|---|---|
| 9-mar-2023 | 999,8 | 16:00 y 17:00 | máximo de marzo |
| 16-abr-2023 | 1 528,8 | 23:00 | inicio de la descarga de Poechos (INDECI: 16-17 abr) |
| 17-abr-2023 | 2 045,7 | 17:00 y 20:00 | máximo de la temporada archivada; desborde del Chira en Sullana y Paita (INDECI) |
| 18-abr-2023 | 1 973,6 | 00:00 | descenso |
| 27-abr-2023 | 1 325,5 | 23:00 | noche del desborde por la margen derecha en Querecotillo (INDECI) |
| 28-abr-2023 | 1 680,6 | 14:00 | segundo pulso |
| 29-abr-2023 | 1 186,5 | 16:00 | hora en que empezó la rotura del dique 1020 (Correo), con el río ya en descenso (1 592 a las 00:00; 1 018 a las 23:00) |

La Ardilla (47E09732), entrada a Poechos: máximo horario 2 767,85 m³/s a las 03:00 del 27-abr-2023 (mismo archivo).

Notas: la tabla de JICA para 1998 sale desalineada al extraer el texto; el valor de Ardilla se reconstruyó del orden de la tabla; la serie de la ANA coincide en años vecinos (1999: 1 927; 2008: 3 141,94), lo que respalda la alineación (ANA-DCPRH, *Estudio de máximas avenidas, costa norte*, dic-2010, p. 57, [PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/9242/descargar)). Revisar a mano. En 2023 las cifras de prensa sobre Poechos van de 1 945 a 3 200 m³/s y no se encontró el informe del PECHP de ese año. Una nota de El Tiempo (18-sep-2023) menciona 8 000 m³/s de ingreso en abril de 2023 "según registros Chira Piura"; no está confirmado.

### 2.2 Impactos

- **1983**: el Comité de Defensa Civil de Sullana "declaró 1,700 casas inhabitables tras los desbordes del río Chira" (crónica de J. A. Vadillo, El Peruano, 9-abr-2023, [nota](https://www.elperuano.pe/noticia/209618-el-nino-mas-majadero-fue-el-de-1983-cronica)). JICA registra en 1983 y 1998 "floods with catastrophic damage in the areas of Sullana, Ignacio Escudero, Marcavelica, Querecotillo, Salitral, Amopate, Colan, La Huaca and Tamarindo", sin cifras (Appendix-5, p. 1).
- **1997-98**: colapsó el puente Simón Rodríguez, en el eje Paita-Talara, "por crecida del caudal del río y erosión en las bases"; su caída cortó la conducción de agua a Talara, El Alto, Negritos, Amotape, Vichayal y Lobitos (CAF, p. 61, 63, 75-76). Fecha exacta: sin dato verificado. Inundación prolongada de viviendas, con aislamiento y evacuación, en El Arenal, Amotape, Miramar, La Soledad, Tamarindo, Vichayal y La Huaca (CAF, p. 62). Al 12-mar-1998 la Panamericana estaba cortada en el puente El Mocho (km 1044, Ignacio Escudero) y destruida en el cruce Amotape-Tamarindo (km 1048) (CAF, cuadro V.3.3-1, p. 97). En Sullana, el desborde del canal Vía dejó 900 familias damnificadas, por las quebradas, no por el Chira (CAF, p. 62).
- **2017**: viviendas o damnificados por desborde del Chira: sin dato verificado.
- **2023**: el 18-abr, unas 300 ha de cultivo perdidas, sobre todo en Marcavelica; más de 100 ha en Tangarará y más de 200 ha de banano orgánico en Vista Florida (El Tiempo, [nota](https://eltiempo.pe/local/sullana-mas-de-300-hectareas-de-cultivo-afectada-por-desborde-del-rio-chira/)). El 29-abr, "Más de 11 mil hectáreas" inundadas en Querecotillo (barrio Vichayal, La Cocañera, Sócola, El Cucho), Miguel Checa, Jíbito, La Huaca, Amotape, Tamarindo y El Arenal (Correo, [nota](https://diariocorreo.pe/peru/piura-rio-chira-arrasa-con-11-mil-hectareas-de-cultivos-peru-noticia/)). Rotura del dique 1020 (margen izquierda, Bajo Chira): más de 100 m desde las 16:00 del sábado 29-abr; más de 1 000 familias en riesgo en Isla San Lorenzo y La Bocana de Colán; el COER pidió evacuar (Correo, [nota](https://diariocorreo.pe/peru/piura-mas-de-mil-familias-estan-en-riesgo-al-colapsar-el-dique-1020-en-el-bajo-chira-peru-noticia/); El Tiempo, [nota](https://eltiempo.pe/local/rotura-de-dique-en-el-bajo-chira-pone-en-riesgo-de-inundacion-a-pobladores/)). INDECI (Informe de Emergencia 2186, p. 1-2, [PDF](https://portal.indeci.gob.pe/wp-content/uploads/2023/07/INFORME-DE-EMERGENCIA-N.%C2%BA-2186-27JUL2023-LLUVIAS-INTENSAS-EN-EL-DEPARTAMENTO-DE-PIURA-164-DEE.pdf)): la descarga de 2 945 m³/s del 16-17 abr causó el "desborde del Río Chira afectando viviendas y cultivos en los distritos de Miguel Checa, Querecotillo, Lancones, Salitral y Marcavelica de la provincia de Sullana y los distritos de La Huaca, Amotape, El Arenal, Tamarindo y Vichayal, en la provincia de Paita"; "La noche del jueves 27 y parte de la madrugada del 28 abril" hubo desborde por la margen derecha en Querecotillo, con daños a 4 000 ha de cultivos. El mismo informe registra la evacuación de La Bocana (Colán) por la probable rotura y luego "la ruptura del dique 1020 ubicado en el Bajo Chira". No se encontraron cifras de viviendas o damnificados atribuidas solo al Chira.
- **Fallecidos por desborde del Chira**: sin dato verificado en ningún evento.
- **Escenario modelado** (no evento): aguas abajo de Poechos, con 4 810 m³/s (100 años) podrían inundarse 7 811 ha; La Huaca y Tangarará serían los distritos más afectados (presentación "Potenciales impactos de inundaciones Río Chira", ago-2015, [PDF](https://sigrid.cenepred.gob.pe/sigridv3/documento/2655/descargar)).

### 2.3 Contexto de 2026 (no histórico)

- Río Piura, marzo de 2026 (archivo horario SENAMHI del observatorio, `data/history/2026-03/`): Tambogrande 1 177,09 m³/s a las 07:00 del 14-mar-2026; Puente Eguiguren 997,46 m³/s a las 21:00 del 14-mar-2026. Impactos asociados: no investigados en este documento.
- 23-nov-2026: Pte. Simón Rodríguez 772,32 m³/s a las 10:00 y 1 056,27 m³/s en la tarde; el COEN listó como centros poblados en riesgo Miramar, Amotape, San Jorge, Rinconada, Paredones, San Felipe de Vichayal, Las Valencias, Tamarindo, Querecotillo, Vichayal, Salitral, Sojo, Marcavelica, Tangarará e Isla San Lorenzo (Andina, 23-nov-2026, [nota](https://andina.pe/agencia/noticia-fenomeno-nino-piura-rio-chira-registra-caudal-1056-m%C2%B3s-y-alertan-posibles-danos-1101138.aspx)).
- 28-nov-2026: 1 727,48 m³/s en Simón Rodríguez, en ascenso (06:00 o 07:00 según el medio; El Tiempo y APNoticias). La prensa da el umbral rojo como 1 250 o 1 300 m³/s; la API de SENAMHI devuelve 1 300 (ver `docs/fuentes-datos-rio-piura.md`). Aviso hidrológico SENAMHI N.° 1754, nivel rojo.

## 3. Declaraciones de impacto (borrador)

Formato tipo NWS. Cada declaración indica la estación que usa la fuente. Ninguna fuente histórica usa Puente Eguiguren (210503), la estación que lee el observatorio: todas citan Sánchez Cerro (PECHP) o Los Ejidos (PECHP, aguas arriba de la ciudad). SENAMHI aplica a Eguiguren los mismos umbrales que a Sánchez Cerro, pero los caudales de una sección y otra no son intercambiables sin calibración. Hasta tener esa comparación, estas declaraciones se muestran con la estación original y la advertencia.

Advertencia general: el cauce urbano cambia. En 1998, con un caudal estimado mayor que el de 2017, el río no se desbordó en la ciudad; en 2017 sí (§1.3 y §1.7). Una declaración vale para el estado del cauce de su año.

### Río Piura

Ordenadas de menor a mayor caudal.

1. **A 1 250 m³/s en Tambogrande (COER), 04:00 del 14-mar-2023**, históricamente: desborde del río Piura en sectores del distrito de Tambogrande (aguas arriba de la ciudad). El máximo horario de SENAMHI en Tambogrande esa temporada fue 1 441,69 m³/s (03:00 del 15-mar-2023). Fuentes: La Hora, 14-mar-2023 (caudal y hora); INDECI, Informe de Emergencia 2186, p. 144 (desborde); archivo horario SENAMHI (§1.6).
2. **A 1 361 m³/s en Puente Ñácara (SENAMHI, 13:00 del 14-mar-2023)**, umbral rojo, históricamente: en los días siguientes Tambogrande llegó a 1 441,69 (15-mar, 03:00) y Sánchez Cerro a 1 664 (16-mar, 06:00), sin desborde del río en la ciudad ni en el Bajo Piura. Impacto local en Chulucanas: sin dato verificado. Fuentes: archivo horario SENAMHI; INDECI, Boletín de Aviso Hidrológico 986-2023; UDEP Hoy, 16-mar-2023.
3. **A 1 400-1 660 m³/s en Puente Sánchez Cerro (PECHP/COER), 15 y 16 de marzo de 2023**, históricamente: el río no se desbordó en Piura, Castilla ni el Bajo Piura según las fuentes revisadas; filtración de agua del río por la base del dique en el sector Rinconada de Catacaos (15-mar); rotura de un dique artesanal en Curumuy, Medio Piura, con 690 ha afectadas (15-mar). El 25-abr, con caudales menores, el COER reportó defensas afectadas en Chato Chico, Santa Rosa y San Antonio (Cura Mori). Fuentes: UDEP Hoy, 16-mar-2023; Correo, 15-mar-2023; El Tiempo (Curumuy); INDECI, Informe de Emergencia 2186, p. 53 (enlaces en §1.6).
4. **A 2 754,5 m³/s de media diaria en Puente Sánchez Cerro (PECHP) y 3 468 m³/s de pico en la presa Los Ejidos (PECHP, 12:00), 27-mar-2017**, históricamente: desborde hacia las 06:00 en la ciudad de Piura, Catacaos y Cucungará (Cura Mori) y "punto crítico" hacia las 10:00, según INDECI; antes, a las 04:00, el río ya rebosaba los sacos del dique de Simbilá. En la ciudad, el agua represada por el puente Cáceres pasó sobre su losa, inundó Los Cocos del Chipe, la UNP, Open Plaza y el terminal de Castilla, llegó a la plaza de Armas (1,50 m en el centro) y al hospital Cayetano Heredia y el mercado de Castilla (1,20 m); se cerraron los puentes entre Piura y Castilla. En el Bajo Piura se rompió el muro de encauzamiento de la margen izquierda en cinco puntos (El Rancho, Pedregal, puente Independencia, Los Mores, Pan de Azúcar; 61 a 140 m cada uno) y hacia las 10:00 cedieron los diques de Narihualá, Pedregal y Chato Chico; el agua subió en el centro de Catacaos entre las 10:00 y las 14:00 y empezó a bajar después de las 23:00. Quedaron bajo el agua 10 de los 14 centros poblados de Catacaos y todo Cura Mori; El Tallán (33,83 km²), Cura Mori (32,51 km²) y Catacaos (27,39 km²) tuvieron la mayor área inundada. Cuatro personas murieron en Catacaos y Cura Mori (ISET). 11 964 personas pasaron a 34 albergues en Catacaos y Cura Mori. Fuentes: PECHP, informe marzo 2017; LACCEI 2020 (papers 275 y 276); INDECI, *Compendio 2017*, p. 28; INGEMMET A6787, p. 38-50; Andina, 27-mar-2017; El Comercio, 28-abr-2017; crónica de R. Zapata en UDEP Hoy, 27-abr-2017; El Tiempo, 27-mar-2025; Mongabay, 1-abr-2017; ISET 2017; INDECI 2017 citado en el PPRRD de Cura Mori (enlaces en §1.5). Salvo las de INDECI, las horas vienen de crónicas.
5. **A 3 642 m³/s en "Sánchez Cerro/Los Ejidos" (ANA, fuente única), abril de 2002**, históricamente: desborde del río Piura el 6 y 7 de abril con 11 700 damnificados en Catacaos (en parte por cuenca ciega), 8 390 en Cura Mori, 1 655 en El Tallán, 5 895 en Bernal, 3 852 en Cristo Nos Valga y 86 en Sechura. Fuentes: ANA-DEPHM, p. 74; SENAMHI, Inventario de eventos de inundaciones, anexo C, p. 35 (enlaces en §1.4). El caudal no tiene fecha ni confirmación independiente.
6. **A 4 424 m³/s (estimado) en Puente Sánchez Cerro, 12-mar-1998**, históricamente: el encauzamiento urbano contuvo el río en la ciudad ("la causa de la destrucción fue solamente la lluvia", CAF), pero hubo "numerosos desbordes" aguas abajo; el agua llegó a tocar el tablero del puente Cáceres; colapsaron los puentes San Miguel de Piura (hacia el 12-mar) y Bolognesi (16-mar, 10:20; 20 muertos), fechas y víctimas según prensa, e Independencia "por crecida del caudal del río y erosión en las bases"; inundación prolongada en El Arenal, Cura Mori, Chato Chico y El Tallán, con 2 300 evacuados en Cura Mori y 700 en La Arena; la laguna Ramón creció hasta formar con el Motupe-La Leche la laguna La Niña. Fuentes: CAF (2000), p. 36-37, 61-62 y 163-164; ANA-DEPHM, p. 73; UDEP Hoy, 21-sep-2017; Infomercado, 14-dic-2018 (enlaces en §1.3). CENEPRED (2015) da 3 367 m³/s para el mismo año en la misma estación.
7. **A 2 478 m³/s (CAF) o 3 200 m³/s (ANA) en Puente Sánchez Cerro, marzo de 1983**, históricamente: inundaciones en Piura y Castilla y defensa de emergencia en la calle Lima (crónica de El Peruano); sin impacto verificado por distrito del Bajo Piura.

### Río Chira

8. **A 1 000 m³/s en Pte. Simón Rodríguez (SENAMHI, 16:00-17:00 del 9-mar-2023)**: impacto local: sin dato verificado.
9. **A 1 530-2 046 m³/s en Pte. Simón Rodríguez (SENAMHI, del 16-abr 23:00 al 18-abr 00:00 de 2023; máximo 2 045,7 a las 17:00 y 20:00 del 17-abr)**, con 2 945 m³/s de descarga por el aliviadero de Poechos (INDECI), históricamente: desborde del Chira con daños a viviendas y cultivos en Miguel Checa, Querecotillo, Lancones, Salitral y Marcavelica (Sullana) y en La Huaca, Amotape, El Arenal, Tamarindo y Vichayal (Paita); unas 300 ha de cultivo perdidas al 18-abr, sobre todo en Marcavelica, Tangarará y Vista Florida. Ojo: Lancones, Miguel Checa, Querecotillo, Salitral y Marcavelica están aguas arriba de Simón Rodríguez; ahí el agua pasó antes de llegar a la estación. Fuentes: archivo horario SENAMHI (§2.1); INDECI, Informe de Emergencia 2186, p. 1-2; El Tiempo, 18-abr-2023.
10. **A 1 325-1 680 m³/s en Pte. Simón Rodríguez (SENAMHI, 23:00 del 27-abr a 14:00 del 28-abr-2023)**, con laminación de Poechos de 3 200 m³/s anunciada por el COER, históricamente: desborde por la margen derecha en Querecotillo la noche del 27 al 28-abr, con 4 000 ha de cultivos dañadas; al 29-abr, más de 11 000 ha inundadas en el valle. Fuentes: archivo horario SENAMHI; INDECI, Informe de Emergencia 2186, p. 2; El Tiempo, 27-abr-2023; Correo, 29-abr-2023.
11. **A 1 187 m³/s en Pte. Simón Rodríguez y en descenso (SENAMHI, 16:00 del 29-abr-2023)**, tras dos semanas de caudales altos, históricamente: rotura de más de 100 m del dique 1020 (margen izquierda del Bajo Chira), con más de 1 000 familias en riesgo en Isla San Lorenzo y La Bocana de Colán y orden de evacuación del COER. Lección: un dique puede ceder con el río bajando, después de días de carga. Fuentes: archivo horario SENAMHI; Correo, 1-may-2023; El Tiempo, 29-abr-2023; INDECI, Informe de Emergencia 2186.
12. **A unos 3 000-3 600 m³/s de media diaria en Puente Sullana y Ardilla, 1983 y 1998**, históricamente: daños "catastróficos" (sin cifras) en Sullana, Ignacio Escudero, Marcavelica, Querecotillo, Salitral, Amotape, Colán, La Huaca y Tamarindo (JICA); en 1983, 1 700 casas inhabitables en Sullana (crónica de El Peruano); en 1998, colapso del puente Simón Rodríguez e inundación prolongada en El Arenal, Amotape, Miramar, La Soledad, Tamarindo, Vichayal y La Huaca (CAF). No hay caudal de esos años en Simón Rodríguez. Fuentes en §2.

## 4. Pendientes y vacíos

### Datos que faltan

1. **Puente Eguiguren (210503)**: ninguna fuente histórica da caudales en esta estación. Tampoco se encontró documento que diga a qué puente o sección corresponde exactamente (coordenadas de la API: −5,18792, −80,625) ni dónde está la sección de aforo de Sánchez Cerro. Falta una relación Sánchez Cerro-Eguiguren (aforos simultáneos o la serie de ambas) para trasladar las declaraciones a la estación que lee el observatorio. Pedir a SENAMHI DZ01 y al PECHP.
2. **Serie de máximos instantáneos de Sánchez Cerro 1926-2008 y máximos diarios de Ñácara 1972-2003** (PECHP): existen según ANA-DEPHM (p. 79-80) pero no se encontraron publicadas. Resolverían las discrepancias de 1983 (2 300 / 2 478 / 3 200) y 1998 (3 367 / 4 424) y el valor de 2002 (3 642, fuente única).
3. **Hidrograma horario de 2017** en Los Ejidos, Sánchez Cerro, Tambogrande y Ñácara (PECHP). El informe mensual del PECHP solo trae medias diarias del río Piura. La API de SENAMHI no devuelve datos de 2017.
4. **Sánchez Cerro y Eguiguren en 2023**: falta la serie horaria; solo hay lecturas sueltas en prensa (la más alta, 1 664 a las 06:00 del 16-mar). Sin ella no se puede fijar el pico ni el tiempo de tránsito Tambogrande-ciudad de ese año.
5. **Hora de cada rotura de defensa en 2017** (El Rancho, Pedregal, puente Independencia, Los Mores, Pan de Azúcar, Viduque, Narihualá, Chato Chico): INGEMMET documenta dónde y cuánto, no cuándo. Las horas disponibles (04:00 Simbilá, ~06:00 y ~10:00 INDECI, ~10:00 Narihualá-Pedregal-Chato Chico) son aproximadas o de prensa. Fuentes posibles: COER Piura, Ejército, PECHP, testimonios de pobladores.
6. **Hora de llegada del agua a Cura Mori, El Tallán, La Arena, La Unión, Vice, Bernal, Bellavista de la Unión, Rinconada Llicuar y Sechura en 2017**: sin dato verificado. Tampoco para Pedregal Grande, Pedregal Chico, La Legua y Narihualá por separado.
7. **Viviendas afectadas, damnificados y fallecidos por distrito en 2017**: las cifras de INDECI citadas en el PPRRD de Cura Mori (154 a 236 damnificados en el distrito) son incompatibles con las crónicas ("totalmente inundados") y con la exposición de 4 230 habitantes en centros poblados inundados. Falta el detalle distrital del SINPAD del evento. La cifra regional de 91 835 damnificados viene de prensa que cita al COEN sin número de informe.
8. **1983 y 1998 por distrito**: damnificados, viviendas y fallecidos del Bajo Piura sin dato oficial verificado. Las tablas DesInventar del *Inventario de datos de eventos de inundaciones del Perú* de SENAMHI no se usaron porque la extracción del PDF deja filas sin año claro; revisar a mano el PDF (tablas 2, 4, 5 y 8).
9. **Víctimas del puente Bolognesi (1998)**: solo prensa (20 muertos). Falta fuente oficial.
10. **Laguna La Niña**: extensión en 1998, 2017 y 2023: sin dato verificado.
11. **2023 en el Bajo Piura**: Pedregal Grande y La Legua sin dato verificado. Falta un informe de evaluación del evento de ANA, SENAMHI o PECHP; no se encontró.
12. **Chira**: caudales de Simón Rodríguez antes de 2023; fecha y hora del colapso del puente Simón Rodríguez en 1998; caudal instantáneo de Poechos en 1983 y 1998; informe hidrometeorológico del PECHP de abril de 2023 (las cifras de prensa sobre Poechos van de 1 945 a 3 200 m³/s); viviendas y damnificados por desborde del Chira en cualquier año; fallecidos: sin dato verificado. La tabla JICA de 1998 (Puente Sullana 3 005, Ardilla 3 620,8) se reconstruyó a partir de texto desalineado: revisar a mano.
13. **Umbrales**: la API de SENAMHI y el estudio de umbrales de SENAMHI (dic-2023) dan valores distintos para Sánchez Cerro/Eguiguren, Ñácara y Tambogrande (§1.7). Preguntar a SENAMHI DZ01 cuál es el vigente y de dónde sale cada uno.
14. **Capacidad del cauce**: las fuentes dan 4 000 m³/s de diseño (ANA), 1 700 m³/s de diseño del dique (JICA, citando al Consejo de Recursos Hídricos) y unos 2 000 m³/s de capacidad actual (UDEP, 2023; JICA, 1 700-2 000). Falta una cifra oficial vigente para 2026, después de las obras de la Reconstrucción y de la ANIN.

### Fuentes que no se pudieron consultar

- Presentaciones del Plan Integral del río Piura (ARCC/UKDT) en congreso.gob.pe: devuelven error 404.
- Página de informes del PECHP en gob.pe: devuelve error 418 a consultas automáticas.
- Tesis UDEP de Palacios (2010, ICI_184) y repositorio PIRHUA: bloqueado por verificación anti-bots.
- Tesis de Terrones (UDEP, 2019) sobre caudales de Los Ejidos: encontrada en catálogo, no revisada (https://repositorioslatinoamericanos.uchile.cl/handle/2250/6503495).
- CENEPRED, evaluación de riesgo de Catacaos (https://sigrid.cenepred.gob.pe/sigridv3/documento/4104): no revisada.
- Plan de defensas ribereñas y encauzamiento de ríos (2007), citado por ANA-DEPHM: no encontrado.
- Evaluación de CEPAL de El Niño 1997-98: no encontrada.
- Presentación de la SGP sobre el puente Simón Rodríguez: bloqueada por Cloudflare.

### Dudas de método para la capa 2

- Las declaraciones deben mostrarse con la estación original (Sánchez Cerro o Los Ejidos) y con el año, porque el cauce cambia (1998 frente a 2017).
- En 2017 el Bajo Piura se inundó a la misma hora que la ciudad o antes. Un mensaje del tipo "el río pasa la ciudad; Catacaos, atentos en X horas" puede llegar tarde si el cauce está lleno: la amenaza para el Bajo Piura es la rotura de su propio muro de encauzamiento, no solo el agua que viene de la ciudad. Esto debe discutirse con SENAMHI DZ01, PECHP y COER antes de publicar cualquier tiempo de llegada.
