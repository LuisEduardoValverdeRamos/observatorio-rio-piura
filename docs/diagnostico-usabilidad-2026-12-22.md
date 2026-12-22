# Diagnóstico de usabilidad y comprensión (22-dic-2026)

Pedido de Luis: un diagnóstico enfocado en usabilidad y comprensión, con propuestas, sin implementar. Cinco revisores
independientes (comunicación de riesgo, recorrido de tareas, diseño visual, arquitectura de la información y lenguaje
claro) trabajaron sobre capturas de las 16 páginas a 390 × 844 y 1366 × 768 px y su texto visible, con el sitio de main
(dc5ff71) y los datos de las 08:54 del 22-dic: los ríos normales, 10 de 12 estaciones sin dato reciente hacia las 10:00 y
un aviso de lluvias vigente. No hay capturas con el río en naranja o rojo: lo que se dice de esos casos sale del código.
Las afirmaciones en que se apoya el diagnóstico se comprobaron contra las capturas y el código.

## Diagnóstico

Con datos frescos y sin avisos, el sitio se entiende bien. Falla en las tres situaciones más frecuentes y en las que más
importa entender:

- **Cuando el dato se atrasa**, el sitio deja de decir cómo estaba el río. Pasa todas las noches (cortes de 9 a 15 horas
  en la última semana) y cada vez que SENAMHI se demora.
- **Cuando rige un aviso de lluvias**, muestra el nivel del aviso en todo el país, no el de Piura, y se contradice de una
  página a otra.
- **En la primera pantalla del celular**, la llenan avisos sobre los datos que faltan, y lo que la persona busca queda
  abajo.

## Prioridad 1: lo que hoy lleva a entender mal

1. **El aviso de lluvias dice «nivel fuerte» y en Piura es nivel 2** (los cinco revisores). El aviso 529 es «fuerte»
   (nivel 3) como máximo en el país; en Piura marca nivel 2 en 50 de los 65 distritos (en el Bajo Piura, Catacaos, Cura
   Mori y Sechura). La portada, Avisos, Bajo Piura (en un recuadro naranja) y el boletín decían «nivel fuerte»; Lluvia y
   Mi zona, «nivel 2 (moderado)». En la lista de Mi zona, La Arena, La Unión y El Tallán figuraban «sin aviso por ahora»
   mientras la página de Bajo Piura decía «fuerte». Propuesta: usar siempre el nivel de Piura, que el sitio ya calcula por
   distrito: «Aviso de lluvias de SENAMHI para hoy: nivel 2 (moderado) en 50 de los 65 distritos de Piura; rige hasta el
   23 dic. La lluvia puede inundar calles aunque el río esté normal.» En Avisos, el nivel en Piura y, aparte, el del país.
   En Bajo Piura, el recuadro con el color de sus distritos.
2. **Con el dato atrasado, el sitio no dice si el río estaba bien** (5 de 5). Titular: «ninguna estación con dato
   reciente sobre un umbral de SENAMHI; 10 sin dato reciente», con doble negación y sin «normal». En la lista de Mi zona,
   37 de los 38 lugares decían «Río: SIN DATO RECIENTE». Gráficos por río marcaba el Chira «NORMAL · sube en El Ciruelo» y
   la tarjeta del Chira de la portada, «SIN DATO RECIENTE». Propuesta: el último estado en pasado y con su hora, sin
   afirmar «normal» en presente: «Ríos Piura y Chira: normales en su último dato y sin subir. 10 de 12 estaciones no
   tienen dato después de las 07:00.»; etiqueta «ESTABA NORMAL · 07:00»; en WhatsApp, el estado aunque sea normal.
3. **«EN VIVO» en verde con la ciudad sin dato** (5 de 5): basta con que una estación principal esté al día (ese día, El
   Ciruelo, en el Chira). La hora de la barra («08:54») se lee como la hora del dato, que era de las 07:00. Propuesta:
   encender «EN VIVO» solo con las estaciones de referencia; si no, «DATO DE LAS 07:00»; en la barra, «Dato del río: 07:00
   · actualizado 08:54».
4. **El recuadro de estaciones sin dato se come la primera pantalla** (5 de 5): diez nombres, cada uno con «hace 4 h 1
   min», en la portada, la lista de Mi zona, Avisos y Fuentes. En Bajo Piura, en el celular, quedaba encima del veredicto
   (regresión de D76: le faltaba el orden en el CSS). Propuesta: una línea con desplegable («10 de 12 estaciones sin dato
   nuevo · Ver cuáles»), fuera de la lista de Mi zona y de Avisos, y el orden arreglado.
5. **De noche, el recuadro de datos viejos no ayuda a decidir** (3 de 5): decía «Consulte el Observatorio SENAMHI».
   Propuesta: desde cuándo no se actualiza, que de noche a veces pasa, el último dato del río en la ciudad y qué hacer
   mientras tanto (la municipalidad, el 115).

## Prioridad 2: que cada persona llegue a su respuesta

6. **Portada en el celular**: el contenido pasa por una ventana de unos 380 px bajo un mapa fijo; la tarjeta del río Piura
   aparece en la tercera pantalla. Propuestas: la hoja sube sola al primer gesto, como en Google Maps; arriba, el resumen
   de tres filas de Mi zona (río, lluvia, quebradas), el componente mejor evaluado; una portada más corta (las 12
   estaciones plegadas, el Tumbes solo en Gráficos por río, un solo bloque de compartir, «Cómo leer el mapa» como enlace).
7. **Mi zona no recuerda el lugar donde se entra**: la barra y la portada llevan siempre a la lista de 38 lugares, el
   buscador queda al pie de la pantalla y en el celular el botón es un alfiler sin palabra. Propuestas: con un lugar
   guardado, la barra y la portada abren su ficha; en la lista, el buscador primero; «Mi zona» con su palabra en el
   celular (la guía «?» pasa a «Más»); en la ficha, el resumen de tres filas antes de los botones.
8. **No hay una acción que cambie según el nivel**: el cierre del sitio y del boletín es igual con el río en normal que en
   rojo. Propuestas: con el río en naranja o rojo, o lluvia de nivel 3 o 4 en el distrito, la recomendación de SENAMHI o
   INDECI para ese nivel, citada tal cual (verificadas en `docs/acciones-contactos.md`); Qué hacer con anclas por situación
   (lluvias, río crecido, alerta, alarma) y cada aviso enlazado a la suya; mientras rija un aviso de lluvias, «Ante
   lluvias intensas» primero.
9. **Los enlaces del resumen de Mi zona llevan a páginas generales** («Ver avisos» llevaba a la página que decía «nivel
   fuerte»). Propuesta: a la lluvia y las quebradas del mismo distrito y al gráfico de su estación.

## Prioridad 3: palabras, colores y etiquetas

10. **Etiquetas de estado**: tres diseños distintos, y «sin dato» se confunde con «normal». Un solo componente con tres
    familias: nivel (con su color), conocido y tranquilo, y «no se sabe» (borde punteado). «SIN ZONAS» pasaría a «FUERA
    DEL AVISO». Una sola equivalencia (nivel 2 amarillo, 3 naranja, 4 rojo); niveles 2 y 3 más separados en los mapas y el
    mismo tono en todas las páginas.
11. **Vocabulario**: «nivel» es la altura del agua y también el nivel de aviso; «fuerte» es el nivel 3 de aviso y una
    intensidad de lluvia medida; «aviso» se usa también para reportar errores; «Bajo Piura» abarca 5, 6 u 11 distritos
    según la página. Con dato al día, «umbral» puede ir en titulares y en WhatsApp como «el amarillo de SENAMHI». El
    revisor de lenguaje dejó una tabla de términos completa.
12. **«No oficial» en los mensajes de WhatsApp**: el boletín no lo decía en ninguna parte. Propuesta: en el pie, «Este
    sitio no es oficial y no da alertas», y sin el 🟢 del estado normal.
13. **Centros poblados**: «el aviso no incluye el punto de Pedregal Grande» da una precisión que el mapa regional de
    SENAMHI no tiene. Propuesta: el nivel del distrito, con la salvedad de que el aviso es por distrito.
14. **Tiempos de llegada**: lo que más sirve al Bajo Piura está escondido (en 2017 el río se desbordó a la misma hora en la
    ciudad, en Catacaos y en Cucungará; una subida tardó solo 5 horas). Dejarlo a la vista y no anunciar una hora de
    llegada con subidas chicas (por ejemplo, desde el 50 % del amarillo).
15. **Quebradas en Catacaos**: el texto descarta las quebradas, pero la misma página registra quebradas secas que se
    activaron en 2017.

## Prioridad 4: estructura

16. **Menú**: «Mapa» como «Inicio: los ríos ahora», Mi zona en segundo lugar, Qué hacer en «Más», «Gráficos por río» como
    «Ríos, estación por estación», «Qué pasó en cada zona» como «Crecidas anteriores»; Avisos con el de quebradas.
17. **Lluvia**: una sección «Ahora en la sierra» con la lluvia de la última hora (la tarjeta de la portada enlaza a una
    página que no la muestra).
18. **Compartir**: botón principal «Enviar imagen por WhatsApp»; la imagen del boletín es lo más claro del sitio y está al
    final.
19. **Gráfico de 72 h de Mi zona**: el eje hasta «ahora», con el tramo sin dato, y los umbrales al margen, como en
    Gráficos por río.
20. **Mi zona con los 65 distritos**, como única entrada por lugar.
21. **Glosario**: quebrada (huaico), nivel de aviso por distrito, centro poblado, alerta y alarma, cuenca ciega; botones
    «i» también fuera de la portada.

## Lo que los cinco coinciden en no tocar

- El resumen de tres filas de la ficha de Mi zona.
- El esquema del Bajo Piura (los 124 km sin estación).
- «La lluvia puede inundar calles aunque el río esté normal».
- El botón «Qué hacer y teléfonos», siempre visible.
- La diferencia entre alerta y alarma.
- «Estimación del observatorio» y «territorio, no probabilidad».
- La imagen del boletín.
- Fuentes y actualización, que muestra los cortes sin esconderlos.

## Plan en cuatro paquetes

- **Paquete 1** (D80, hecho el 22-dic): puntos 1, 2, 4, 5, 9 y 12.
- **Paquete 2** (D81, hecho el 22-dic): puntos 6, 7 y 8.
- **Paquete 3** (D82, hecho el 22-dic): puntos 10, 11, 14, 15, 17, 18, 19 y 21.
- **Paquete 4**, con las decisiones de Luis del 22-dic:
  - Punto 3: «EN VIVO» se enciende con Puente Eguiguren o con cualquiera de las de referencia. Interpretado como Puente
    Eguiguren, Ñácara, Tambogrande o Simón Rodríguez; El Ciruelo y La Ardilla solas ya no (hoy lo encienden las seis
    principales de `stations.yml`). Falta que Luis lo confirme.
  - Punto 13: un centro poblado toma el nivel de aviso de su distrito, con la salvedad de que el aviso es por distrito.
  - Punto 20: Mi zona con los 65 distritos (33 nuevos: Lancones, 8 de Morropón, 10 de Ayabaca, 8 de Huancabamba y 6 de
    Talara). El aviso de lluvias, la lluvia por distrito, las quebradas, los límites y las capitales ya cubren los 65;
    falta lo que se arma a mano por lugar: muchos no tienen una estación de río de SENAMHI que les corresponda (buena
    parte de Huancabamba está en la vertiente del Atlántico; Talara drena al mar por quebradas), la ficha y el mensaje
    tendrían que decir «sin estación de río» y poner primero la lluvia y las quebradas, y casi no hay crecidas anteriores
    registradas allí.
  - Punto 16: los nombres del menú no cambian por ahora.
