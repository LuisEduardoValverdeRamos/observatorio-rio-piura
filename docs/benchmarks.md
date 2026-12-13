# Benchmarks internacionales: cómo otros sistemas traducen el dato hidrológico

Investigación de §6 de `CLAUDE.md`. Fecha: 28-nov-2026.

**Convenciones.**
- Todas las URL se consultaron el 28-nov-2026. Las citas van entre comillas, en el idioma original, y solo reproducen texto leído en la página.
- «[buscador]» marca un dato visto solo en el extracto de un buscador. Hay que confirmarlo antes de publicarlo.
- «Sin dato verificado» marca lo que no se pudo comprobar.
- No se pudieron leer bom.gov.au (403), waterinfo.rws.nl, river.go.jp, gaugemap.co.uk ni ffwc.gov.bd. Se usaron documentos oficiales secundarios, que se citan.

---

## 1. NOAA/NWS National Water Prediction Service (EE. UU.)

**Muestra.** Mapa de puntos, hidrogramas, avisos, National Water Model, mapas de inundación y API; reemplazó a AHPS (https://www.weather.gov/media/owp/oh/docs/NWPS_Overview_Flyer_V10.pdf). En el mapa, el círculo es el dato observado y el cuadrado el pronóstico. Colores: celeste si "no flood categories are defined", verde, amarillo (*action*), naranja (*minor*), rojo (*moderate*) y morado (*major*) (https://www.weather.gov/media/dmx/Hydro/DMX_NWPS_WebPageResourcesFAQs.pdf). Cada punto trae umbrales, crestas históricas, impactos y un texto de confiabilidad (https://api.water.noaa.gov/nwps/v1/gauges/FGON8).

**Umbral → impacto.** El Manual 10-950 define *minor* como "minimal or no property damage, but possibly some public threat (e.g., inundation of roads)", *moderate* como "some inundation of structures and roads near stream, evacuations of people and/or transfer of property to higher elevations" y *major* como "extensive inundation of structures and roads, significant evacuations of people…" (https://www.weather.gov/media/directives/010_pdfs/pd01009050curr.pdf). Cada punto tiene una lista de impactos ordenada por nivel:
- Fargo, 18 ft: "MINOR FLOOD. Elm St between 14th and 15th Ave N is closed (Fargo). Storm sewer pump stations are beginning to operate (Fargo)." (FGON8)
- Harrisburg, 23 ft: "Evacuations are necessary in the Shipoke area of Harrisburg. Listen to local emergency officials for specific details." (https://api.water.noaa.gov/nwps/v1/gauges/HARP1)
- Harrisburg, 33,3 ft: "Flood of record from Hurricane Agnes in 1972." (HARP1)

La lista mezcla impactos en lugares con nombre, acciones municipales, periodos de retorno y crestas. Cada fila es valor + variable (nivel o caudal) + texto de hasta 512 caracteres (NWSI 10-924, https://www.weather.gov/media/directives/010_pdfs/pd01009024curr.pdf). Los impactos "are typically updated based on feedback from emergency managers and other local officials during and after flood ev[ents]" (FAQ DMX). Los Flood Warning siguen el orden WHAT / WHERE / WHEN / IMPACTS. Uno vigente hoy dice "* IMPACTS...At 5.3 feet, Major flooding occurs to many structures and marinas along the river and in the Hontoon Island area." y cierra con "The next statement will be issued this evening at 915 PM EST." (https://api.weather.gov/alerts/active?event=Flood%20Warning).

**Incertidumbre y antigüedad.** La API separa hora de emisión, hora de observación y hora de generación (https://api.water.noaa.gov/nwps/v1/gauges/HARP1/stageflow). Marca `"floodCategory": "fcst_not_current"` cuando el pronóstico venció (FGON8). Texto de confiabilidad de Fargo: "Forecasts are issued as needed during times of high water, but are not routinely available." HEFS da bandas a 10 días "ranging from most likely to less likely", rotuladas como experimentales (https://water.noaa.gov/about/short-term-probabilistic-guidance-product).

**Canales.** Web, avisos (https://www.weather.gov/safety/flood-products), NOAA Weather Radio (https://www.weather.gov/nwr/) y alertas al celular solo para crecidas repentinas graves, con límite de "90 characters on 3G and earlier networks" (https://www.weather.gov/wrn/wea).

**Abierto.** API JSON sin autenticación (https://api.water.noaa.gov/nwps/v1/). Contenido "in the public domain, unless specifically noted otherwise" (https://www.weather.gov/disclaimer).

**Nos llevamos.**
- Lista de impactos por estación, de mayor a menor caudal, con los umbrales oficiales intercalados como filas.
- Boletín con orden fijo y cierre "Próximo boletín: HH:MM".
- Marca de estimación vencida en `latest.json`.

## 2. USGS WaterWatch y sus sucesores (EE. UU.)

**Estado.** WaterWatch redirige a un blog que dice "WaterWatch and Water Quality Watch are set to be decommissioned by the end of 2025". Lo reemplazan el National Water Dashboard y Water Data for the Nation (https://waterdata.usgs.gov/blog/wdfn-stats-delivery/).

**Muestra y umbral.** Cada estación se colorea "compared to historic daily averages, expressed as percentiles" (https://waterdata.usgs.gov/blog/intro-state-pages/). No hay impactos. Las clases van de "Extremely below normal" a "Extremely above normal", con "Normal" entre los percentiles 25 y 75 (https://raw.githubusercontent.com/DOI-USGS/hyswap/main/hyswap/utils.py).

**Incertidumbre.** "This information is preliminary or provisional and is subject to revision." (https://waterdata.usgs.gov/provisional-data-statement/). Marca de dato antiguo en pantalla: sin dato verificado.

**Canales.** Web. WaterAlert: "Get notifications for changes in water conditions based on thresholds you choose. It's free" (https://accounts.waterdata.usgs.gov/wateralert/).

**Abierto.** API OGC (https://api.waterdata.usgs.gov). El paquete de percentiles hyswap es "CC0 1.0 Universal" (https://raw.githubusercontent.com/DOI-USGS/hyswap/main/LICENSE.md).

**Nos llevamos.**
- Lectura "respecto a lo normal para la fecha" junto al semáforo, cuando exista una serie diaria larga. El archivo propio no alcanza esta temporada.
- Aviso de dato provisional junto a cada número.

## 3. Environment Agency, "Check for flooding" (Inglaterra)

**Muestra.** La página de estación da el último nivel con hora ("Latest at 3:02pm on 28 November"), estado, tendencia ("Rising"), rango normal, máximo registrado con fecha y un CSV de 5 días (https://check-for-flooding.service.gov.uk/station/5020).

**Umbral → impacto.** Cada umbral lleva una frase: "Top of normal range. Low-lying land flooding possible above this level". Junto a los máximos: "Flooding might not happen again at the same historical levels." (station/5020). Los tres niveles de aviso son "A flood alert means that flooding is possible so you should prepare now.", "A flood warning means that flooding is expected so you should act now." y "A severe flood warning means that flooding could cause danger to life and significant disruption to communities. You must act now." (https://www.gov.uk/guidance/flood-alerts-and-warnings-what-they-are-and-what-to-do).

La investigación SC150013 de la EA (2020) encontró que la gente calibra la gravedad con "named car parks, bridges, roads, major shops and community facilities", que "The use of metric measurements was meaningless to many of the respondents" y que las comparaciones con eventos históricos "were likely to be confusing". Recomienda el orden "Impacts > Specific actions > Weather > River conditions > Hazard > Reassurance > Further information" (https://assets.publishing.service.gov.uk/media/6038c0a2e90e070563e5a6f9/Communicating_impacts_in_flood_warning_and_forecasting_-_summary.pdf).

**Antigüedad.** Una estación caída muestra "This measuring station is offline" y "This station is temporarily unavailable due to an equipment fault." (https://check-for-flooding.service.gov.uk/station/10427). La medición es "usually every 15 minutes" (https://api.gov.uk/ea/flood-monitoring/). Cómo muestra al público la incertidumbre del pronóstico: sin dato verificado.

**Canales.** Web. Suscripción gratuita por llamada, SMS o correo, y Floodline 24 h (https://www.gov.uk/sign-up-for-flood-warnings).

**Abierto.** API publicada como "open data under the Open Government Licence with no requirement for registration" (https://api.gov.uk/ea/flood-monitoring/).

**Nos llevamos.**
- Una frase de impacto por umbral, más el máximo registrado con la advertencia de que no se repite necesariamente al mismo caudal.
- Aviso fijo de estación sin datos.
- Impacto y acción primero, números después, siempre con lugares con nombre.

## 4. GaugeMap / Shoothill (Inglaterra y Gales)

**Muestra y canales.** Mapa de más de 2 400 estaciones de la EA y de Natural Resources Wales, con una cuenta de Twitter por estación (https://www.farminguk.com/news/gaugemap-brings-river-data-to-life-for-the-first-time-via-twitter_30396.html, 2014). Frecuencia: "We tweet twice a day, but if there's a flood situation, we can tweet more often." (https://www.nesta.org.uk/gaugemap).

**Sin dato verificado.** El texto de los mensajes, el tratamiento de la antigüedad, la licencia y si las cuentas siguen activas.

**Nos llevamos.** Frecuencia fija en calma que sube en crecida. Una URL estable por estación.

## 5. Google Flood Hub y Flood Forecasting API

**Muestra.** Pronóstico diario a 7 días con mapas de inundación (https://sites.research.google/gr/floodforecasting/). En 2024 tenía "close to 250k forecast points" en 150 países (https://research.google/blog/a-flood-forecasting-ai-model-trained-and-evaluated-globally/).

**Umbral → impacto.**
- Severidades `EXTREME`, `SEVERE`, `ABOVE_NORMAL`, `NO_FLOODING` y `UNKNOWN`. Tendencia `RISE / FALL / NO_CHANGE`. Campos `issuedTime` y `source` (https://developers.google.com/flood-forecasting/rest/v1/floodStatus).
- Fuera de India, Bangladesh y Brasil, el nivel de aviso es la crecida de 2 años del modelo y el de peligro la de 5 años [buscador] (https://sites.research.google/gr/floodforecasting/flood-hub-expert-mode).
- No da impactos locales.

**Incertidumbre.**
- Separa los puntos verificados de los "virtual gauges" no verificados (blog de 2024).
- El campo `qualityVerified` advierte "Please use with caution when this value is set to false" (floodStatus).
- Aviso del modo experto: "Flood conditions are approximate and are for informational purposes only. Check official sources for more information." (flood-hub-expert-mode).

**Canales.** Search, Maps y notificaciones de Android (https://sites.research.google/gr/floodforecasting/).

**Abierto.**
- La API es "public and offered at no charge". Pide lista de espera y API key. Datos bajo CC BY 4.0 (https://developers.google.com/flood-forecasting).
- El modelo está en GitHub, bajo Apache-2.0 (https://github.com/google-research/flood-forecasting).
- Puntos sobre el Piura y el Chira: sin dato verificado.

**Nos llevamos.**
- Marca "verificado / no verificado" en cada estimación propia.
- Si se integra, rotularlo "pronóstico externo, umbral estadístico del modelo", con hora de emisión. Nunca como umbral de SENAMHI.

## 6. GloFAS (Copernicus)

**Muestra.** Pronóstico diario a 15 días con 51 miembros. También ofrece productos subestacionales y estacionales (https://confluence.ecmwf.int/spaces/CEMS/pages/265028831/GloFAS+Hydrological+Products+Overview).

**Umbral → impacto.** Usa periodos de retorno de su propio modelo: amarillo 2 años, rojo 5 y púrpura 20. El punto se colorea cuando la probabilidad "exceeds 30%" (https://confluence.ecmwf.int/spaces/CEMS/pages/265028905/GloFAS+Reporting+Points). No da impactos locales.

**Incertidumbre.** Cada punto da el porcentaje de miembros sobre el umbral, la fecha de emisión, el tiempo al pico y la consistencia de las últimas siete corridas (Reporting Points).

**Abierto.**
- Licencia CEMS-FLOODS, gratuita, con la atribución "Generated using Copernicus Emergency Management Service information [Year]".
- Advierte que "does not constitute in any way a flood warning for which only national/regional institutions are authorized" (https://ewds.climate.copernicus.eu/licences/cems-floods).
- Canales al público: sin dato verificado.

**Nos llevamos.**
- Probabilidad en frecuencias ("7 de cada 10 escenarios") y persistencia ("tercer día seguido").
- El aviso legal y la atribución, si se usan sus datos.

## 7. Bureau of Meteorology (Australia)

**Muestra.** Alturas de río con su hora y avisos Flood Watch / Flood Warning [buscador] (https://www.bom.gov.au/resources/learn-and-explore/flood-knowledge-centre/flood-warning-services).

**Umbral → impacto.** Fuente de las definiciones y del método: AJEM 38:4, 2023 (https://knowledge.aidr.org.au/resources/ajem-october-2023-accurate-flood-classifications-are-critical-to-keep-our-communities-safe/).
- Minor: "Causes inconvenience." "Minor roads may be closed and low-level bridges submerged."
- Moderate: "Some buildings may be affected above the floor level." "Evacuation of flood-affected areas may be required."
- Major: "Properties and towns are likely to be isolated and major rail and traffic routes closed."
- Las clases se fijan "in consultation with the Bureau and other relevant State and local agencies". El método usa un gráfico "totem pole" de efectos contra altura del río. Donde faltan datos, las clases son provisionales y se revisan tras una crecida.

Aviso real (copia en Weatherzone): "The Warrego River at Fords Bridge Bywash is currently at 1.64 metres and steady, below the minor flood level (1.70 m)." Incluye la frase fija "Never drive, ride or walk through flood water." y cierra con "This is a final warning, no further warnings will be issued for this event." (https://www.weatherzone.com/au/warning/IDN36631).

**Antigüedad.** Muestra la hora de emisión y la de cada observación. Los datos en tiempo real "have not been quality controlled" [buscador] (https://www.bom.gov.au/australia/flood/additional_notes.shtml).

**Canales.** Web y app con notificaciones para "up to 3 locations" (https://qld.gov.au/emergency/dealing-disasters/disaster-types/flood/flood-warnings-and-alerts/bom-weather-app-flood-warning-notifications).

**Abierto.** CC BY 4.0 [buscador] (https://www.bom.gov.au/copyright).

**Nos llevamos.**
- Una frase por estación: "[río] en [lugar] está en [valor] y [tendencia], debajo del umbral [nivel] ([valor])".
- Un "totem pole" por localidad, con clases provisionales que se revisan tras cada crecida.
- Un mensaje de cierre del evento.

## 8. CEMADEN y Defesa Civil (Brasil)

**Muestra.**
- CEMADEN vigila 1 133 municipios (https://www.gov.br/cemaden/pt-br/cemaden-amplia-a-lista-de-municipios-monitorados-de-1038-para-1133).
- Tiene "2.751 pluviômetros ativos de 3.698 instalados" (https://www.gov.br/cemaden/pt-br/acesso-a-informacao/institucional-1/programa-de-gestao-e-desempenho/Relatorio_Anual_PGD_CEMADEN_2025.pdf).
- Declara la zona horaria: "Todos os dados do CEMADEN são registrados em UTC" (http://www2.cemaden.gov.br/mapainterativo/).
- Llegó a tener "994 pluviômetros em 266 municípios" operados por la comunidad (https://www.gov.br/cemaden/pt-br/acesso-a-informacao/acoes-e-programas-1/projeto-pluviometros-nas-comunidades).

**Umbral → impacto.** Los niveles son "Observação; Moderado; Alto; Muito Alto" (https://www.gov.br/cemaden/pt-br/paginas/sala-de-situacao). CEMADEN alerta a Defesa Civil, no al público. SMS de Defesa Civil de Rio Grande do Sul: "DEFESA CIVIL: Alerta AMARELO: Condicao de ATENCAO p/ chuva isolada, raios, granizo." / "Risco MODERADO de alagamentos pontuais. Val ate 00h. Fique atento" (https://estado.rs.gov.br/defesa-civil-atualiza-protocolos-de-comunicacao-de-alertas-a-populacao).

**Incertidumbre.** El mensaje indica su validez ("Val ate 00h"). Probabilidades al público: sin dato verificado.

**Canales.**
- "SMS, TV por assinatura, aplicativo Telegram e aplicativo WhatsApp". En WhatsApp hay un bot para "cadastrar as áreas de interesse ou pesquisar os alertas já vigentes" (https://www.gov.br/pt-br/servicos/solicitar-cadastro-para-recebimento-de-avisos-e-alertas-de-desastres).
- Cell broadcast: 805 alertas en 2025 (https://teletime.com.br/08/01/2026/defesa-civil-e-abr-telecom-emitiram-805-alertas-de-risco-em-2025/).

**Abierto.** Descarga con captcha. API y licencia: sin dato verificado.

**Nos llevamos.**
- Mensaje de dos líneas: fuente + nivel + condición; riesgo + validez + acción breve.
- Bot de WhatsApp por zona (Fase 4) y pluviómetros comunitarios.

## 9. ANA y SGB: Salas de Situação y SACE (Brasil)

**Muestra.** ANA apoya Salas de Situação en todos los estados (https://www.gov.br/ana/es/monitoreo-2). El SACE reúne datos automáticos "a cada 1 hora", manchas de inundación y boletines por cuenca para las defensas civiles (https://sace.sgb.gov.br/).

**Umbral → impacto.**
- Las cotas se definen por daño: "Cota de Inundação: Cota em que o primeiro dano é observado no município" y "Cota de Inundação Severa: Cota em que a inundação provoca danos severos ao município" (SACE).
- El boletín del río Doce de hoy liga municipio, estación y cotas. Governador Valadares: alerta 320 cm, inundación 360 cm, nivel "em 28/11 às 13:00 = 180 cm" (https://sace.sgb.gov.br/boletins/Doce/20261128_13-20261128%20-%20141841.pdf).

**Incertidumbre.**
- Usa escenarios: "um cenário piorado foi simulado… caso ocorram chuvas 50% mais volumosas do que as previstas". El boletín cierra con "Elaborado em 28/08/2026 com dados das 12:00" (https://sace.sgb.gov.br/boletins/Guaiba/20260828_12-20260828%20-%20134359.pdf).
- Sobre fallas: "É possível a ocorrência de falhas nos dados…" (boletín Doce).

**Canales.** PDF, correo y la app "Prevenção SGB".

**Abierto.** HidroWebService con token pedido por correo. El contenido del sitio de ANA va bajo CC BY-ND 3.0 (https://www.gov.br/ana/pt-br/assuntos/noticias-e-eventos/noticias/agencia-disponibiliza-series-historicas-de-dados-de-niveis-e-vazoes-de-estacoes-em-todo-o-pais).

**Nos llevamos.**
- Por localidad, el caudal del primer daño y del daño severo observados, como hecho histórico con fuente. No como umbral.
- Escenarios en lenguaje llano y la línea "con datos de las HH:MM".

## 10. IDEAM (Colombia)

**Muestra.**
- Boletín PDF con tabla por subzona y un hidrograma con "Nivel Medio Histórico", lluvia y una línea del momento actual (Boletín No. 176, 25-jun-2026, https://www.ideam.gov.co/file-download/download/public/21166).
- App con alertas "categorizadas por severidad (amarillo, naranja, rojo)" (https://www.ideam.gov.co/sites/default/files/archivos/abc_ideam_en_tu_mano.pdf).

**Umbral → impacto.** Cada color lleva un verbo: roja "PARA TOMAR ACCIÓN", naranja "PARA PREPARARSE", amarilla "PARA INFORMARSE", verde "CONDICIONES NORMALES". Las descripciones nombran río y municipios, sin cifras. Ejemplos del Boletín No. 176 (se restituyeron letras dobles perdidas en la extracción):
- "Niveles altos del río Atrato a la altura del municipio de Vigía del Fuerte (Chocó). Especial atención en los municipios Medio Atrato, Vigía del Fuerte y Bojayá."
- "Nota: Se reportó avenida torrencial a la altura de la vereda La Arboleda en el municipio del Carmen de Atrato, Chocó (23/06/2026)."

**Incertidumbre.**
- El boletín advierte: "Las alertas hidrológicas pueden ser corregidas y/o actualizadas en el futuro. No representa una certificación oficial del IDEAM."
- Los niveles en línea "no han sido validados por el IDEAM" y pueden tener "cierto retraso en el tiempo debido a las frecuencias de envío" (https://www.datos.gov.co/d/bdmn-sqnh).
- La app guarda en caché el último dato.

**Canales.** Web, PDF, visor FEWS, app y redes.

**Abierto.** Datos en datos.gov.co bajo CC BY-SA 4.0, con API SODA libre (https://www.datos.gov.co/resource/bdmn-sqnh.json).

**Nos llevamos.**
- Un verbo por nivel, si SENAMHI o INDECI lo definen.
- El impacto observado como "Nota: se reportó… (fecha, fuente)".
- Banda de nivel medio histórico en el hidrograma y caché del último dato.

## 11. INA Argentina (alerta de la Cuenca del Plata)

**Muestra.** Portal con fecha en cada producto: reporte diario "Actualizado al 27-11-2026", pronóstico del Paraná "Horizonte a 4 días" (https://www.ina.gob.ar/alerta/).

**Umbral → impacto.**
- Tabla por puerto con nivel, alerta, evacuación y perspectiva. Rosario: 4,98 m; alerta 5,00; evacuación 5,25 (https://alerta.ina.gob.ar/a5/diario/pdf/reporte_diario_2026-11-27.pdf).
- Clases por percentiles 1991-2020.
- No hay impactos por localidad. Definición oficial de "alerta" y "evacuación": sin dato verificado.

**Incertidumbre.**
- "Rango Probable" a 7 días. Rosario: [4,70 – 5,20].
- Redacción de la probabilidad: "se prevé probabilidad de aproximación/excedencia del nivel de Alerta en Corrientes-Barranqueras, con mayores chances a partir del 2/12" (https://www.ina.gob.ar/archivos/alerta/2026Nov25_10481_.pdf).
- Calendario fijo: "Los pronósticos del río Paraná (tramo medio) se actualizan los días martes (a 7 y 14 días) y viernes (4 y 11 días)" (portal).

**Canales.** Web, RSS y correo.

**Abierto.** API "a5" sin autenticación, según el cliente hydrodownloadR (https://rdrr.io/cran/hydrodownloadR/src/R/adapter_AR_INA.R). Licencia: sin dato verificado.

**Nos llevamos.**
- Estimaciones como rango y ventana ("mayores chances a partir de…").
- Calendario de actualización publicado.

## 12. DGA (Chile)

**Muestra.** Boletines semanales con embalses en porcentaje de capacidad y comparación con el año anterior (https://dga.mop.gob.cl/uploads/sites/13/2026/01/2026-04-27_Boletin-hidrometeorologico.pdf).

**Umbral → impacto.**
- La DGA fija umbrales azul, amarillo y rojo por estación. SENAPRED declara la alerta por comuna.
- Ejemplo: el Aconcagua en Chacabuquito "registró un caudal de 155,129 m³/s … mediciones que superaron el umbral amarillo referencial de la estación". SENAPRED pidió "reforzar el monitoreo preventivo de los cauces, riberas, sectores habitados…" (Emol, 13-nov-2026, https://www.emol.com/noticias/Nacional/2026/11/13/1217038/deshielos-altas-temperaturas-afectan-chile.html).
- Definición oficial de los umbrales: sin dato verificado.

**Incertidumbre.** "Nota: Datos provisorios sujetos a modificación" (https://dga.mop.gob.cl/uploads/sites/13/2026/02/Boletin-Hidrometrico-DGA-mayo-2026.pdf).

**Canales.** Web y PDF. SENAPRED usa mensajería celular "llamando a la población a evitar acercarse a las riberas" (Emol).

**Abierto.** Metadatos de la red en ArcGIS REST. API de datos y licencia: sin dato verificado.

**Nos llevamos.**
- Separación de roles: SENAMHI fija el umbral; COER e INDECI declaran la alerta.
- Poechos en porcentaje, comparado con la misma fecha del año anterior.

## 13. CONAGUA / SMN (México)

**Muestra.** El SIH publica lluvia acumulada e históricos en CSV. Su página marca la última actualización en 2019 (https://sih.conagua.gob.mx/). Monitor de ríos con alertas por estación: sin dato verificado.

**Umbral → impacto.** El SIAT-CT (ciclones tropicales) liga color, horas al impacto, frecuencia de boletines y acción (https://www.gob.mx/cms/uploads/attachment/file/460326/MANUAL_SIAT_CT_2019.pdf):
- Verde: "entre 72 y 24 horas"; boletines "cada 12 horas".
- Amarilla: "entre 60 y 12 horas"; "cada 6 horas"; "Estar preparada para una posible evacuación."
- Naranja: "entre 36 y 6 horas"; "cada 3 horas"; "Evacuar zonas y construcciones de riesgo".
- Roja: "Resguardo total de la población."

**Incertidumbre.** El tiempo al impacto se da en rangos de horas.

**Canales.**
- Usa CAP desde 2014, en "formatos estándares e interoperables que permiten a terceros replicar el mensaje" (https://mexico.quadratin.com.mx/Se-adhiere-SMN-al-Protocolo-General-de-Alertamiento/).
- En julio de 2026 se anunciaron alertas al celular (https://politica.expansion.mx/mexico/2026/07/09/sheinbaum-anuncia-alerta-lluvias-celulares).

**Abierto.** Web service de pronóstico por municipio (https://smn.conagua.gob.mx/es/web-service-api). Licencia: sin dato verificado.

**Nos llevamos.**
- El estado también como ventana de horas al impacto en el Bajo Piura (capa 3).
- Frecuencia del boletín ligada al nivel.
- Datos en formato abierto (JSON y, más adelante, CAP) para que otros los repliquen.

## 14. PetaBencana.id (Indonesia)

**Muestra.** Mapa de reportes ciudadanos, hecho con el software Siti OSS, antes CogniCity (https://github.com/petabencana).

**Umbral → impacto.** No usa caudales: el ciudadano declara la profundidad. Una guía de 2020 describe colores por profundidad, con rojo para más de 150 cm ("di atas 150 cm"); si la escala sigue vigente: sin dato verificado (https://www.pricebook.co.id/article/news/6007/petabencana-id-situs-pemantau-dan-laporan-lokasi-banjir).

**Flujo.**
- Entrada por WhatsApp (desde 2023), X, Messenger y Telegram: "Any resident in Indonesia can submit disaster reports anonymously…"; "These reports are mapped in real-time on a free and open source platform" (https://blog.petabencana.id/2023/01/31/2023-ahead-of-extreme-monsoon-weather-indonesia-launches-first-whatsapp-humanitarian-chatbot/).
- El bot entrega un enlace único a un formulario con foto, profundidad y ubicación (https://github.com/urbanriskmap/cognicity-reports-telegram; https://inet.detik.com/tips-dan-trik/d-6333390/cara-pantau-dan-lapor-banjir-pakai-petabencanaid).

**Antigüedad.**
- El servidor muestra por defecto los reportes de la última hora (https://github.com/urbanriskmap/cognicity-server).
- En Yakarta, la autoridad marcaba los reportes como verificados [buscador] (https://www.thejakartapost.com/news/2020/01/03/petabencana-id-offers-real-time-flood-updates-via-interactive-map).

**Abierto.** Código GPL-3.0. Datos CC BY-NC 4.0 [buscador] (https://docs.petabencana.id/master-1/end-user-license-agreement).

**Nos llevamos.**
- Un bot que responde a "inundación" con un formulario de una pantalla, con reporte anónimo.
- Ventana de tiempo visible y marca "confirmado" solo cuando confirma una autoridad.

## 15. CrowdWater (Universidad de Zúrich)

**Regla virtual.** "a picture of a staff gauge is digitally inserted into a photo of a stream bank or a bridge pillar". Tiene diez clases relativas (Seibert et al. 2019, https://www.frontiersin.org/articles/10.3389/feart.2019.00070/full). La app pide "Take the photo perpendicular to the stream…" y guarda la observación sin conexión (https://crowdwater.ch/en/virtual-staff-gauge/).

**Precisión y límites.**
- "For about 70% of the classified pictures, the water level class was the same for the CrowdWater app and game". El juego terminó "correcting a third of all app values" (Strobl et al. 2019, https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0222579).
- Las clases son relativas, no en cm, y la erosión cambia la referencia.
- De 675 sitios, solo 79 tenían más de cinco actualizaciones (Seibert et al. 2019).

**Abierto.** CSV con cuenta [buscador] (https://crowdwater.ch/en/manual-data-download/). Licencia y código: sin dato verificado. La app es de una empresa privada (SPOTTERON).

**Nos llevamos.**
- Reglas virtuales en pocos puntos fijos, con foto de referencia en estiaje y voluntarios fijos.
- Doble clasificación de cada foto.

## 16. Bangladesh FFWC

**Umbral → impacto.**
- El "danger level" es el nivel "above which it is likely that the flood may cause damages to nearby crops and homesteads".
- Las clases dependen de la distancia a ese nivel: "warning" si está a menos de 50 cm por debajo; "severe flood" si lo supera en más de 100 cm.
- Fuente de ambos puntos: [buscador] (https://ddrs.bwdb.gov.bd/assets/storage/fax/HYDROLOGY.docx).
- La prensa reporta la distancia: "31cm above the danger level at the Fenchuganj point" [buscador] (https://www.dhakatribune.com/bangladesh/nation/415058/ffwc-flood-situation-may-worsen-in-sylhet).

**Incertidumbre.** "5-day lead-time deterministic and 10-day lead-time probabilistic flood forecasts" (https://www.thedailystar.net/node/1787881).

**Canales.**
- Web, SMS y una línea de voz, el 1090 [buscador].
- Alianza con Google desde 2020. Google cita que "65 percent of people who receive flood warnings before the flooding begins" actúan (https://blog.google/technology/ai/flood-forecasts-india-bangladesh/).

**Abierto.** Sin dato verificado.

**Nos llevamos.**
- La distancia al umbral en la unidad del dato ("faltan 365 m³/s").
- Boletín en nota de voz (Fase 4).

## 17. FbF y Early Action Protocols (Cruz Roja / IFRC)

**Qué es.** Fuente: folleto del pilar anticipatorio del DREF, 2023 (https://www.ifrc.org/sites/default/files/2023-12/Anticipatory%20Pillar%20of%20the%20DREF%20brochure%20practice%20V3.pdf).
- "The Early Action Protocol is the 'plan' that guides timely implementation of early action activities and is based on a clear weather or climate forecast".
- El disparador "is determined based on analysis of forecast and risks, historical impact and vulnerability data".
- Un EAP dura cinco años, cubre eventos de 1 en 5 años y financia hasta CHF 500 000.
- Sobre Perú: "Peru Red Cross has developed three Early Action Protocols, one for coldwave and one for floods, and one for El Nino."

**Precedente en el Bajo Piura (2015-16).** Fuente: nota técnica (https://www.forecast-based-financing.org/wp-content/uploads/2019/01/El-Nino-Norte-Peru_NotaTecnica_English.pdf).
- Cruz Roja, gobierno local, INDECI, CENEPRED y SENAMHI fijaron disparadores para Morropón y el Bajo Piura:
  - anomalía de TSM en Niño 1+2 de 2, 2,5 y 3 °C;
  - probabilidad ENFEN de El Niño extraordinario de 10, 15 y 20 %;
  - a escala semanal, "66% probability of exceeding the 10 year return period threshold of GloFAS model (for Bajo Piura)".
- Acciones por plazo:
  - a 3 meses, sesiones de agua e higiene para 2 000 familias;
  - a 1 mes, 2 000 baldes con cloro y refuerzo de 300 viviendas;
  - a 7 días, reparto de kits.
- La inundación por desborde del río figura como "WAS NOT FORECASTED".

**EAP de El Niño.** Fuente: Anticipation Hub (https://www.anticipation-hub.org/global-overview/countries/peru/implementing-the-fbf-mechanism-in-peru).
- La página lo marca "El Niño—Coastal Flooding (Under development)" y a la vez lo lista como vigente. Incluye Piura.
- Su fase final se activa cuando "short-term forecasts reach a level-4 warning".
- Solo registra activaciones por frío (2016) y nevada (2018).
- Activación de un EAP de El Niño en 2023 o en 2026: sin dato verificado.

**Estado institucional.**
- IFRC suspendió a la Cruz Roja Peruana en agosto de 2022 (https://www.ifrc.org/press-release/statement-suspension-peruvian-red-cross-member-ifrc). El directorio aún dice "This National Society is currently suspended" [buscador] (https://www.ifrc.org/national-societies-directory/peruvian-red-cross).
- IFRC GO no lista llamamientos de acción anticipatoria para Perú (https://goadmin.ifrc.org/api/v2/appeal/?country__iso3=PER).
- El PMA "prevé asistir a miles de familias mediante acciones anticipatorias" (El Peruano, 11-ago-2026, https://elperuano.pe/noticia/302259-naciones-unidas-refuerza-su-apoyo-a-la-preparacion-del-peru-frente-al-fenomeno-el-nino). Su disparador: sin dato verificado.

**Nos llevamos.**
- Una tabla de disparador → acción por plazo: estacional (ENFEN), semanal (GloFAS / Flood Hub) y horario (SENAMHI).
- Las acciones solo se citan de protocolos de autoridad.
- Un mecanismo de parada: el boletín dice cuándo baja el pronóstico.
- Documentar que no hay un EAP de El Niño activo verificable para Piura.

## 18. Rijkswaterstaat Waterinfo (Países Bajos)

**Muestra.** "actuele, verwachte en historische watergegevens" en mapa, gráfico o tabla (https://iplo.nl/thema/water/applicaties-modellen/berichtgeving-crisismanagement/waterinfo/).

**Umbral → impacto.** Cada color lleva su impacto y su frecuencia (https://www.rijkswaterstaat.nl/water/waterbericht/rijn-maas):
- Amarillo: "kan meerdere keren per jaar voorkomen".
- Naranja: "komt gemiddeld eens in de vijf jaar voor … Buitendijkse gebieden lopen onder".
- Rojo: "komt gemiddeld eens in de 20 tot 100 jaar voor … Schade aan waterkeringen kan optreden".

**Incertidumbre.**
- Separa el pronóstico validado a 4 días ("gevalideerde eindverwachting") del de 15 días, que sale "zonder expertcontrole (niet gevalideerd)" y "geeft inzicht in de onzekerheid" (https://www.rijkswaterstaat.nl/water/waterdata/waterstanden-en-afvoeren-rivieren).
- El boletín abre con "Laatste update: 28 november 2026, 22.00 uur Waarschuwing: Geen bijzonderheden" (waterbericht).

**Canales.** Web. App y NL-Alert: sin dato verificado.

**Abierto.** "Iedereen mag de open data van Rijkswaterstaat vrij inzien" (https://www.rijkswaterstaat.nl/zakelijk/open-data).

**Nos llevamos.**
- Separación visual entre el dato oficial y la estimación propia ("no validado").
- La frecuencia de cada nivel junto al color, si los registros lo permiten.
- Un boletín que abra con "Última actualización · Aviso".

## 19. Japón: 川の防災情報 (MLIT)

**Muestra.**
- El nivel se dibuja sobre una sección transversal del río ("河川の横断面図と現在の水位").
- También muestra cámaras, avisos y el nivel previsto a 1-3 h.
- Los mapas traducen la profundidad a la casa: "1階軒下まで浸かる程度" (hasta el alero del primer piso) (https://www.mlit.go.jp/river/gijutsu/bousai-jouhou/pdf/201807_panphlet.pdf).
- En 2021 había unas 3 000 cámaras CCTV, 4 000 cámaras simples y 7 000 medidores de bajo costo (https://www.mlit.go.jp/report/press/mizukokudo03_hh_001058.html).

**Umbral → impacto.**
- El número de nivel va en el nombre ("レベル４ 氾濫危険水位", https://www.jma.go.jp/jma/kishou/know/bosai/flood.html).
- Cada nivel tiene una acción. En el 4, la persona decide evacuar aunque no haya orden (https://www.jma.go.jp/jma/kishou/know/bosai/alertlevel.html).
- El mensaje celular del MLIT dice qué pasó, dónde, qué puede pasar y dónde confirmar: "…付近で水位が上昇し、避難勧告等の目安となる「氾濫危険水位」に到達しました。堤防が壊れるなどにより浸水のおそれがあります。防災無線、テレビ等で自治体の情報を確認し…" (https://www.mlit.go.jp/river/gijutsu/kinkyusokuhou/pdf/pamphlet.pdf).

**Antigüedad.**
- El folleto advierte que el mensaje envejece: "受信後、時間を経ると河川の状況は変化し、配信したメールの内容と異なることとなります" (pamphlet.pdf).
- Un medidor de bajo costo transmite cada hora, o cada 5 min si se supera un umbral. Muestra una "バーチャル量水標" (regla virtual) sobre la imagen (https://www.mlit.go.jp/river/gijutsu/inovative_project/pdf/ip_02.pdf).
- Cómo muestra river.go.jp la hora del dato: sin dato verificado.

**Canales.** Web y mensaje celular en los niveles 4 y 5 (https://www.mlit.go.jp/river/gijutsu/kinkyusokuhou/index.html).

**Abierto.** Datos pagados al costo (press 001058). Medidores de 300 000 a 1 000 000 de yenes (ip_02.pdf).

**Nos llevamos.**
- Nivel y acción oficial en la misma línea, solo con lo que defina la autoridad.
- Un esquema de sección transversal en Eguiguren.
- Los medidores de bajo costo como precedente para pedir una estación en el Bajo Piura.

## 20. Otros insumos para la distribución

- **Canales de WhatsApp.** "a one-way broadcast tool for admins to send text, photos, videos, stickers, and polls". El número del administrador no se muestra: "your phone number and profile photo won't be shown to followers" (https://blog.whatsapp.com/introducing-whatsapp-channels-a-private-way-to-follow-what-matters?lang=en, 2023). Negrita con `*texto*` (https://faq.whatsapp.com/539178204879377).
- **Grupos de WhatsApp en Malawi (Concern).** 22 grupos de comités de gestión de desastres. El personal administra los grupos, "only allowing verified messages to be shared". Los avisos van por etapas: "72-24 hours" antes, luego "24-12 hours" antes y durante el evento (https://www.concern.net/knowledge-hub/leveraging-whatsapp-increase-disaster-preparedness-malawi).
- **SISMATE (Perú).** SENAMHI lo usó el 9-ene-2026 para un aviso de lluvias (https://larepublica.pe/sociedad/2026/01/09/por-que-sono-la-alarma-de-sismate-hoy-en-peru-todo-sobre-la-alerta-meteorologica-de-senamhi-atmp-231534). El 20-may-2026 el MTC confirmó "acceso no autorizado y emisión de mensajes falsos del Sismate" (titular en https://elcomercio.pe/noticias/sismate).
- **Cell broadcast.** "does not require users to subscribe, download apps or have Internet access" (https://wmo.int/resources/wmo-bulletin/wmo-bulletin-vol-74-2-2025/leveraging-common-alerting-protocol-and-cell-broadcast-technology-advancing-early-warnings-all).

## 21. Alertas FEN · Lluvias y quebradas en el norte (Perú, dic-2026)

**Qué es.** Tablero público de los avisos de lluvia y de activación de quebradas de SENAMHI para ciudades de Tumbes a Áncash: https://inberninzon.github.io/alertas-fen/ (código: https://github.com/inberninzon/alertas-fen, creado el 6-dic-2026; el repositorio no dice quién está detrás). Revisado el 13-dic-2026. Es el proyecto más parecido a este, pero no mide ríos: trabaja con avisos y pronósticos por ciudad.

**Cómo funciona** (README y `scripts/actualizar.py`):
- Corre en GitHub Actions dos veces al día (05:40 y 17:40 de Lima), con corridas de respaldo a las 07:13 y 19:13 «por si GitHub retrasa u omite alguna».
- Lee la lista de avisos de la web de SENAMHI; si no responde («bloquea IPs de fuera del Perú, como las de GitHub», según su autor), recorre los números de aviso en el GeoServer público `idesep.senamhi.gob.pe` (capa `g_aviso:view_aviso`, con `viewparams=qry:{nro}_{dia}_{anio}`), que sí responde desde GitHub con paciencia: `descargar(url, intentos=3, timeout=90)` y hasta 120 s en las capas grandes. El 13-dic su `alertas.json` venía en `"modo": "geoserver"` y sin errores.
- Cruza los polígonos de cada día con las ciudades y toma el nivel más alto (verde, amarillo, naranja, rojo).
- **Activación de quebradas** para las próximas 24 horas: capa `g_acti_quebrada:view_av_activ_qdra` del mismo GeoServer, filtrada por departamento (`cql_filter=nombdep IN (...)`); cada polígono trae `nivel`, `fecha`, `descripcion`, `recomendacion`, `nombprov` y `nombdist`. A cada ciudad le asigna el nivel más alto entre las quebradas a 10 km o menos y cuenta las quebradas con aviso en su provincia. Página oficial: https://www.senamhi.gob.pe/?p=aviso-activacion-quebrada .
- Suma el pronóstico de lluvia del día de Open-Meteo, marcado como referencial.
- Correo de alerta (SMTP de Gmail con secretos de Actions) solo si alguna ciudad pasa a naranja o rojo; copia diaria en `data/historico/`; si SENAMHI no responde, termina con error y la página conserva la última versión buena.

**Qué aprender o integrar aquí:**
1. **Activación de quebradas de SENAMHI** en Avisos y en Bajo Piura (en Piura las quebradas también inundan; la capa trae distrito y recomendación).
2. **Avisos desde GitHub Actions por el GeoServer**, con tiempos de espera de 90-120 s y reintentos: así los avisos seguirían al día aunque el equipo que sube los datos esté apagado. Los caudales no: salen de `servicios.senamhi.gob.pe`, que no responde desde GitHub (D43).
3. **Corridas de respaldo** desfasadas en los workflows programados (ya lo hace a su modo `vigilancia.yml`).
4. **Historial diario** de lo que se publicó (aquí: la lluvia diaria por estación, que hoy solo guarda el último día; D55).
5. **Correo o canal de alerta** cuando algo pasa a naranja o rojo, con opción de suscripción (hoy solo hay la alerta técnica de sitio desactualizado).

---

## Síntesis: qué adopta el observatorio

Prioridades: P1 = Fase 1 (ahora); P2 = Fases 2-3; P3 = Fase 4.

Ninguna recomendación crea umbrales, impactos ni acciones: el observatorio cita a SENAMHI, COER, INDECI y las municipalidades. Quien mide fija el umbral y la autoridad de gestión del riesgo declara la alerta (DGA/SENAPRED, CEMADEN/Defesa Civil). El observatorio nunca declara una alerta.

### (a) Franja de estado y tarjetas por estación

1. **P1.** El nombre del nivel oficial va en palabras y el color solo lo refuerza (NWPS, EA). Ejemplo con la lectura del 28-nov-2026: "Río Piura en la ciudad: NORMAL · 535 m³/s · 14:00 · estable".
2. **P1.** Distancia al umbral siguiente en m³/s, además del porcentaje: "59 % del amarillo · faltan 365 m³/s" (FFWC, BoM).
3. **P1.** Las estaciones sin umbral oficial llevan color propio y el rótulo "sin umbral oficial" (NWPS).
4. **P1.** Tendencia en tres palabras (sube / estable / baja), con el cambio de las últimas 3 h (Flood Hub, EA).
5. **P1.** Aviso de estación sin datos, con la hora del último dato. El valor viejo va en gris (EA).
6. **P2.** Una frase de impacto por umbral y el máximo registrado con fecha (EA, NWPS).
7. **P2.** El dato observado va en línea continua y la estimación del observatorio en línea punteada (NWPS, Rijkswaterstaat).
8. **P2.** Hidrograma con banda de nivel medio histórico y línea de "ahora" (IDEAM). Esquema de sección transversal en Eguiguren (Japón).
9. **P2.** Poechos en porcentaje, comparado con la misma fecha del año anterior (DGA).
10. **P3.** "Normal para la fecha" por percentiles, cuando haya una serie larga (USGS, INA).

### (b) Declaraciones de impacto por localidad

**Reglas.**
- Una fila por hecho, de mayor a menor caudal. Los umbrales oficiales van como filas propias (NWPS).
- Sujeto + verbo + lugar con nombre conocido: calle, puente, dren, colegio, caserío. Nunca m³/s ni profundidades sin lugar (EA SC150013).
- Hay cuatro tipos de fila:
  - UMBRAL;
  - IMPACTO, observado en un año;
  - ACCIÓN, de una autoridad y citada;
  - RÉCORD.
- Cada fila lleva año, fuente y confianza, en 512 caracteres como máximo (NWSI 10-924).
- Nota fija: el mismo caudal no produce siempre el mismo daño (EA).
- Las clases son provisionales. Se revisan con la municipalidad y el COER después de cada crecida (BoM, NWS).
- Un impacto reportado durante una crecida se agrega como "Nota: se reportó {impacto} en {caserío} ({fecha}, {fuente})" (IDEAM).

**Plantilla** (solo marcadores; ningún impacto se escribe sin fuente):

```
QUÉ SIGNIFICA PARA {LOCALIDAD}
Referencia: caudal del río Piura en Pte. Eguiguren (ciudad), en m³/s.
Umbrales oficiales SENAMHI: amarillo 900 · naranja 1 290 · rojo 1 900.

{caudal} m³/s · RÉCORD
  {Lugar}: {qué pasó}. {fecha}. Fuente: {institución, documento, página}.
{caudal} m³/s · IMPACTO
  {Lugar}: {qué pasó, con verbo concreto}. {año}. Fuente: {…}. Confianza: {documentado | testimonio}.
1 900 m³/s · UMBRAL ROJO (SENAMHI)
{caudal} m³/s · ACCIÓN
  {Autoridad} {hace qué} cuando {condición}. Fuente: {protocolo, fecha}.
1 290 m³/s · UMBRAL NARANJA (SENAMHI)
900 m³/s · UMBRAL AMARILLO (SENAMHI)

El agua llega a {localidad} entre {X} y {Y} horas después de pasar por Eguiguren
(estimación del observatorio con {n} eventos; no es pronóstico oficial).
El mismo caudal no produce siempre el mismo daño: el cauce, las defensas y los drenes cambian.
```

En el boletín, cada fila se convierte en una frase: "A {caudal} m³/s en Eguiguren, en {año} {lugar} {qué pasó} ({fuente})". Los umbrales de la plantilla son los de `docs/fuentes-datos-rio-piura.md`. En el sitio vienen de `latest.json`.

### (c) Antigüedad del dato e incertidumbre de las estimaciones propias

1. **P1.** Siempre dos horas: la del dato y la de consulta, más el tiempo relativo ("hace 40 min") y la indicación "hora de Lima" (CEMADEN declara su zona horaria).
2. **P1.** Escalones de antigüedad:
   - hasta 1 h, sin marca;
   - de 1 a 3 h, "dato de hace X h";
   - más de 3 h, franja "DESACTUALIZADO" en gris (principio 1 de `CLAUDE.md`).
3. **P1.** Etiqueta "dato provisional" junto a cada valor, con el texto de SENAMHI (USGS, DGA, IDEAM). El sitio guarda en caché el último `latest.json` y lo muestra con su hora si se cae la conexión (IDEAM).
4. **P1.** Rótulo fijo en toda estimación: "Estimación del observatorio. No es pronóstico oficial." (Rijkswaterstaat, GloFAS, Flood Hub).
5. **P2.** Tiempo de llegada como rango y ventana, nunca como hora única: "entre las 02:00 y las 06:00" (INA, SIAT-CT).
6. **P2.** Respaldo visible en cada estimación: "validada con {n} eventos" o "sin validar" (Flood Hub, `qualityVerified`).
7. **P2.** Una estimación calculada con datos de más de 3 h se rotula "estimación vencida" (NWPS, `fcst_not_current`).
8. **P2.** El pronóstico externo se expresa en frecuencias ("7 de cada 10 escenarios…"), con fuente, hora de emisión y persistencia (GloFAS).
9. **P3.** Escenarios en lenguaje llano cuando haya modelo: "si llueve 50 % más de lo previsto…" (SGB).

### (d) Boletín de WhatsApp

1. **P1.** La primera línea se entiende sola y tiene 90 caracteres o menos: estado, lugar y hora, en negrita de WhatsApp. El límite viene de las alertas al celular por 3G en EE. UU.
2. **P1.** Orden fijo:
   1. estado;
   2. qué significa y qué hacer, solo con fuente;
   3. números;
   4. aviso SENAMHI;
   5. fuente;
   6. próximo boletín;
   7. enlace.

   El orden sigue a la EA (SC150013) y al NWS.
3. **P1.** Cierre con "Próximo boletín: HH:MM" (NWS). Al terminar la crecida, un "último boletín de este evento" (BoM).
4. **P1.** Mismo formato y misma firma siempre, con enlace al sitio en cada mensaje. El caso SISMATE de mayo de 2026 muestra que circulan mensajes falsos con apariencia oficial, y un formato estable ayuda a detectar copias. El boletín no imita el formato de SISMATE ni el de INDECI.
5. **P1.** Al final, el teléfono de emergencia verificado del COER o de Defensa Civil (BoM). Si no hay teléfono verificado, la línea no va.
6. **P2.** Frecuencia según el nivel: dos al día en normal, cada 3 h en amarillo y cada hora en naranja o rojo. Lo decide Luis. Referencias:
   - el SIAT-CT pasa de boletines cada 24 h a cada 3 h según el color;
   - Rijkswaterstaat actualiza "meerdere keren per dag" desde el amarillo;
   - GaugeMap publica dos veces al día en calma.
7. **P2.** Un canal de WhatsApp para el público: de una vía y con el número del administrador oculto. Además, grupos administrados para líderes comunales y Defensa Civil local, donde solo se publica información verificada (Concern, Malawi).
8. **P2.** Un mensaje de "baja el nivel" cuando se revierte la tendencia o el pronóstico (mecanismo de parada del FbF).
9. **P3.** Una nota de voz de unos 30 s con el mismo contenido (FFWC).

Ajuste propuesto a la plantilla de §10 (mismos campos, otro orden):

```
*RÍO PIURA EN LA CIUDAD: {ESTADO} · {dd-mmm} {HH:MM}*
{Qué significa para el Bajo Piura: una frase con fuente, o se omite}
Pte. Eguiguren: {valor} m³/s, {sube/estable/baja} ({delta} en 3 h). Amarillo desde 900.
Aguas arriba: Ñácara {valor} ({ESTADO}), Tambogrande {valor} ({ESTADO}).
Estimación del observatorio (no oficial): {rango de llegada a la ciudad o a Catacaos}.
Río Chira en Amotape: {valor} m³/s, {ESTADO}. Poechos: {pct} % ({fecha}).
Aviso SENAMHI: {título o "ninguno"}.
Emergencias: {teléfono verificado}.
Fuente: SENAMHI/PECHP, datos sujetos a revisión. Próximo boletín: {HH:MM}. {url}
```

### (e) Fase comunitaria

1. **P3. Bot de reporte por WhatsApp** (PetaBencana). La palabra "inundación" devuelve un enlace a un formulario de una pantalla: foto, punto en el mapa y profundidad en pocos rangos. Costos y condiciones de WhatsApp para empresas: sin dato verificado.
2. **P3. Anonimato por defecto y ubicación aproximada** (principio 9; PetaBencana). Las fotos se publican sin sus metadatos de ubicación.
3. **P3. Tres estados para cada reporte**: recibido, revisado por moderador y confirmado por autoridad (modelo de Yakarta). Se muestran los reportes de las últimas 6 h, siempre separados de los datos de SENAMHI.
4. **P3. Reglas virtuales en 3 a 5 puntos fijos** (CrowdWater, Japón).
   - Puntos: pilares de puente y muros de drenes del Bajo Piura, por identificar en campo.
   - Foto de referencia tomada en estiaje.
   - Clases relativas, no centímetros.
   - Dos personas clasifican cada foto.
   - Voluntarios fijos por punto: solo 79 de 675 sitios de CrowdWater lograron series.
5. **P3. Pluviómetros comunitarios** operados por vecinos capacitados (CEMADEN).
6. **P2. Argumento para una estación aguas abajo de la ciudad.** Japón instaló miles de medidores de bajo costo, de 300 000 a 1 000 000 de yenes por equipo.
7. **P3. Toda serie ciudadana lleva el rótulo** "observación ciudadana, nivel relativo, no oficial". Los datos van bajo CC BY 4.0, como el resto del proyecto.

---

## Tabla resumen

| Sistema | Umbral → impacto | Incertidumbre / antigüedad | Canales | Abierto | Qué tomamos |
|---|---|---|---|---|---|
| NWS NWPS | Impactos por nivel y localidad | Hora de emisión; pronóstico vencido; HEFS | Web, avisos, radio, celular | API sin autenticación; dominio público | Plantilla de impactos; "próximo boletín" |
| USGS (ex WaterWatch) | Percentiles del día, sin impacto | Dato provisional | Web, WaterAlert | API OGC; hyswap CC0 | Normal para la fecha |
| EA Check for flooding | Frase por umbral; 3 niveles con acción | Hora por dato; estación caída | Web, SMS, voz, correo | API OGL | Impacto primero; estación caída |
| GaugeMap | Sin dato verificado | Sin dato verificado | Twitter por estación | Sin dato verificado | Frecuencia que sube |
| Google Flood Hub | Periodo de retorno del modelo | `qualityVerified`; hora de emisión | Search, Maps, Android | API gratuita con API key; CC BY 4.0 | Verificado / no verificado |
| GloFAS | Retorno 2/5/20 años | % de miembros; persistencia | Visor web | CEMS, gratuita | Frecuencias; aviso legal |
| BoM | Minor/moderate/major con impactos | Hora de emisión y observación | Web, app, radio | CC BY 4.0 [buscador] | Totem pole; cierre de evento |
| CEMADEN / Defesa Civil | 4 niveles; SMS con riesgo y acción | Validez del mensaje | SMS, WhatsApp, Telegram, cell broadcast | Descarga con captcha | Mensaje de dos líneas |
| ANA / SGB | Cota del primer daño y del daño severo | Escenarios; hora de los datos | PDF, correo, app | API con token | Primer daño por localidad |
| IDEAM | Color con verbo; lugares nombrados | Alertas corregibles; dato no validado | Web, app, redes | CC BY-SA 4.0; API SODA | Verbo por nivel; nota fechada |
| INA | Alerta y evacuación por puerto | Rango probable; ventana de fechas | Web, RSS, correo | API sin autenticación | Rangos; calendario fijo |
| DGA / SENAPRED | Umbral referencial; alerta por comuna | Datos provisorios | Web, celular, X | Metadatos | Separar quien mide de quien alerta |
| CONAGUA / SMN | Color con horas al impacto | Rangos de horas | Web, CAP, celular | Web service | Frecuencia por nivel; CAP |
| PetaBencana | Profundidad declarada | Ventana de 1 h | WhatsApp, Telegram, X | GPL-3.0; CC BY-NC | Bot anónimo |
| CrowdWater | Clases relativas | 70 % de coincidencia | App | CSV con cuenta | Reglas virtuales |
| FFWC | cm sobre el danger level [buscador] | 5 días determinista; 10 probabilista | Web, SMS, voz | Sin dato verificado | Distancia al umbral |
| FbF / EAP | Disparador ligado a acción por plazo | Probabilidad del pronóstico | Cruz Roja | Documentos públicos | Disparador-acción; parada |
| Rijkswaterstaat | Color con impacto y frecuencia | Validado frente a no validado | Web | Datos abiertos | Separar oficial de estimado |
| Japón (MLIT) | Nivel 1-5 con acción | El mensaje envejece | Web, celular | Pagado al costo | Nivel + acción; bajo costo |

## Pendientes y lo que no se pudo verificar

- Si Google Flood Hub tiene puntos sobre el Piura y el Chira, y el periodo de retorno de su nivel extremo.
- El texto real de un mensaje de GaugeMap, de un alerta de CEMADEN y de un cell broadcast de Defesa Civil.
- La definición oficial de los niveles de "alerta" y "evacuación" de Prefectura Naval (Argentina) y de los umbrales de la DGA (Chile).
- El estado del EAP de El Niño de la Cruz Roja Peruana y si sigue la suspensión ante IFRC.
- El disparador del PMA para Piura.
- Cómo muestran river.go.jp y ffwc.gov.bd la antigüedad del dato.
- Las licencias de CrowdWater, HidroWeb, INA y la API de Rijkswaterstaat.
- Los costos y condiciones de WhatsApp para empresas, que hacen falta para el bot.
- Benchmarks locales no cubiertos en esta ronda:
  - el SAT de Soluciones Prácticas en la cuenca del Piura;
  - los SAT de CIIFEN en Querecotillo y Salitral;
  - el SAT y el radar de la ANIN;
  - las fuentes peruanas de §6: SIGRID, SINPAD, ANA y UDEP.
