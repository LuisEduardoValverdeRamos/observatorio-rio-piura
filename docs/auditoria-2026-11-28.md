# Auditoría del 28-nov-2026

Seis auditores revisaron el proyecto por separado, sin modificar archivos: desarrollo, experiencia de usuario, relevancia y utilidad, rigor de datos, metodología y redacción. Este documento resume qué encontraron, qué se corrigió y qué sigue pendiente. Los informes completos quedaron en la sesión de trabajo; las decisiones están en `docs/decisiones.md` (D31-D35).

## Resultado general

- **Rigor:**
  - 22 de 24 fuentes web revisadas (92 %) dicen exactamente lo que se les atribuye;
  - 38 de 40 afirmaciones puntuales (95 %) son correctas;
  - las 20 cifras del archivo SENAMHI verificadas coinciden al 100 % con la API.
- **Código:** 26 tests pasaban y no se encontró XSS con datos de la API, pero había dos fallas críticas: una fuente con datos raros abortaba toda la corrida, y el CSV del PECHP se archivaba sin validar.
- **Utilidad:** el aporte del proyecto es real: la hora de llegada, el archivo de la temporada, los impactos con fuente y el texto para WhatsApp. Pero no llega a nadie mientras no se publique ni tenga un cron en marcha.

## Qué se corrigió

**Datos e información pública**
- **Desbordes del Chira de abril de 2023:** ahora se asocian al caudal del momento del daño, no al pico. Querecotillo: 1 247-1 517 m³/s, no 1 681. Desborde del 16-17 abr: desde 1 529 m³/s, no 2 046. Se aclara qué distritos están aguas arriba de la estación.
- **Rotura del dique 1020:** la orden de evacuar se atribuye a los alcaldes de Colán y Vichayal (según Correo), no al COER.
- **Bajo Piura:** se retiró la frase "recibe esta agua después". En 2017 se inundó a la misma hora que la ciudad (INDECI).
- **Tiempos de llegada** (D32):
  - Ñácara → ciudad: 10-36 h. La subida puede empezar desde ~10 h y el pico llega entre 20 y 36 h.
  - Tambogrande → ciudad: 7-18 h.
  - Los pronósticos puntuales de SENAMHI de 2019 ya no se usan como tiempos de tránsito.
  - La hora de llegada solo se muestra si la estación está sobre un umbral o subiendo, y nunca con datos desactualizados.
- **Frase de inicio:**
  - las lluvias de nivel fuerte o extremo van primero;
  - "sin alerta" pasó a "en NORMAL" con su umbral;
  - en vez de "no viene subiendo" se revisa si una crecida pasó aguas arriba en las últimas 36 h y si ya debió llegar, según los tiempos observados;
  - se aclara que el Chira no pasa por el Bajo Piura.
- **Glosario:** se quitaron los umbrales escritos a mano.
- **Fechas y nombres:** la nota de Castilla es del 17-mar-2023; el 3 468 de 2017 es de Los Ejidos.

**Pipeline** (D31)
- Cada fuente y cada estación se aíslan: un dato inesperado ya no aborta la corrida.
- El CSV del PECHP se valida antes de archivarse.
- Los umbrales de la API deben ser positivos y crecientes.
- Las horas con zona se respetan.
- La lluvia negativa o en texto se descarta.
- Si un reservorio falta en la respuesta, se usa su último dato.
- Cliente HTTP:
  - los 5xx y los timeouts abren el cortacircuito;
  - los 4xx no se reintentan;
  - el bundle de certificados se crea con `mkstemp`.
- Tendencia con la variación de 6 h (D33): la de 3 h decía "estable" en subidas lentas, por ejemplo con Eguiguren en amarillo el 14-mar-2026.
- Los datos desactualizados no aportan tendencia, hora de llegada ni "peor estado" de la cuenca.
- El archivo guarda `value_first`, el primer valor publicado, cuando SENAMHI revisa una lectura.
- La recuperación histórica avanza de a 60 h: con 72 h quedaban huecos de madrugada.
- `build_site.py` se niega a borrar carpetas del proyecto.
- El Open Graph escapa la URL.
- CI:
  - un choque de commits ya no impide publicar;
  - los tests corren en Python 3.12 y 3.14.
- El plan B en PowerShell ya completa la corrida y el commit; se probó.
- Correlación cruzada en R: las diferencias ya no cruzan huecos. Ñácara → Eguiguren no tiene correlación útil (r = 0,24); Tambogrande → Eguiguren, 10 h (r = 0,64).

**Sitio y boletín** (D34)
- **Nuevo orden:** frase de inicio → franjas → Bajo Piura → qué hacer → teléfonos → compartir → avisos → lluvia → estaciones. El bloque del Bajo Piura pasó de 8 950 px a ~860 px desde arriba.
- **"Qué hacer":** recomendaciones oficiales citadas (INDECI) y la aclaración de que la alerta y la orden de evacuar las dan la municipalidad o el COER.
- **Estaciones:** afluentes y Chira plegados (el Chira se abre solo si hay un nivel distinto de normal). Las tarjetas ya no son botones enteros: tienen un botón "Ver gráfico de 72 horas".
- **Avisos:** los meteorológicos van en color neutro; los de temperatura, plegados.
- **Accesibilidad:**
  - sin `aria-label` que tape el contenido de la tarjeta;
  - objetivos táctiles de 44-52 px;
  - líneas de umbral con contraste de 3:1 o más;
  - la barra roja ya se ve roja;
  - la frase de inicio solo se vuelve a anunciar si cambió.
- **Textos:**
  - "SIN DATO" cuando hay umbrales pero no hay valor;
  - nombres completos ("Puente Simón Rodríguez");
  - fechas cortas ("30 nov");
  - nivel "extremo";
  - sin "PHISIS (WFS)" ni "MMC";
  - PECHP desarrollado;
  - Sánchez Cerro junto a Eguiguren;
  - acumulado de lluvia de 24 h solo con 20 h o más de datos.
- **Boletín:** 11 líneas. Empieza por el Bajo Piura, agrupa aguas arriba y cierra con quién da la orden de evacuar y los teléfonos. Ya no afirma "ninguno" cuando la capa de avisos viene vacía, y la lluvia máxima se atribuye a "la estación de SENAMHI", no a "Piura".
- **Imagen:** separa el río Piura del Chira, destaca el Bajo Piura y los teléfonos, y ajusta las líneas al ancho.

## Pendiente (para Luis)

1. **Publicar y operar** (prioridad 1 según relevancia). Sin URL pública ni cron, el producto no le sirve a nadie. Ver `docs/publicar.md`.
2. **Confirmar con SENAMHI DZ01:**
   - el juego de umbrales vigente (la API da 900/1 290/1 900; el estudio de dic-2023 da 960/1 280/1 800 para Sánchez Cerro; con los de ese estudio, Ñácara habría pasado 79 días en amarillo o más, en vez de 12);
   - el tiempo de tránsito Ñácara → ciudad;
   - la calidad de Tambogrande en estiaje (ruido del 5-8 % y 134-190 m³/s mientras Ñácara tiene 11-40).
3. **Llamar a los teléfonos** antes de difundirlos, y no difundir albergues ni rutas de evacuación sin confirmación.
4. **Boletín por evento:** que se envíe cuando Ñácara o Tambogrande crucen el umbral amarillo, a Defensa Civil y a dirigentes del Bajo Piura. Requiere decidir el canal (WhatsApp Business, lista de difusión).
5. **GloFAS** (D29 corregida): no sirve todavía como señal. Hay que evaluar los pronósticos archivados con 1 a 5 días de anticipación antes de mostrarlo.
6. **Métricas para defender el observatorio ante DZ01:**
   - aciertos, falsas alarmas y anticipación de la tendencia, por evento;
   - validación de la ventana de llegada dejando una crecida fuera;
   - demora y completitud medidas en vivo;
   - registro de revisiones, que ya empezó con `value_first`.
7. **Repetir la recuperación histórica con pasos de 60 h** para llenar los huecos de madrugada. Ver la bitácora.
8. **Mejoras de experiencia de usuario no aplicadas:**
   - un `summary.json` liviano para la primera carga;
   - resumen de cada zona arriba de su tabla en `impactos.html`.
