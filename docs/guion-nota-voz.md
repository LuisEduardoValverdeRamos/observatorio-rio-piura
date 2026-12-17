# Guion de la nota de voz: cómo funciona el río (D69)

Para que Luis lo grabe con su voz y lo mande por WhatsApp junto con la tarjeta `data/rio-corredor.png`. Sin audio sintético. Son los mismos hechos de `rio.html`, con sus rangos; si cambian la página o `pipeline/config/transit.yml`, se cambia también este guion.

Duración: 191 palabras, entre 76 y 88 segundos leyendo con calma (150 a 130 palabras por minuto).

## Texto

> Hola, soy Luis Valverde, del Observatorio Río Piura. En un minuto, cómo funciona el río.
>
> El río Piura crece con la lluvia que cae en la sierra: en Huarmaca, en Canchaque, en Chalaco. Esa es la primera señal.
>
> Esa agua baja por el río y pasa por tres estaciones de SENAMHI: Puente Ñácara, en Chulucanas; Tambogrande; y Puente Eguiguren, en la ciudad de Piura.
>
> ¿Cuánto tarda? En las crecidas de 2026, el pico llegó a la ciudad entre 14 y 37 horas después de Ñácara, y entre 7 y 18 horas después de Tambogrande. Son estimaciones del observatorio, no un pronóstico: en una crecida grande los tiempos pueden ser otros, y si llueve sobre la ciudad, el río puede subir antes.
>
> Después de la ciudad vienen 124 kilómetros sin ninguna estación: Catacaos, Cura Mori, El Tallán, La Arena, La Unión, hasta el mar. Por eso, para el Bajo Piura, la señal está aguas arriba.
>
> Una cosa más: Poechos está en el río Chira, no en el Piura. Sus descargas van hacia Sullana y el Bajo Chira.
>
> La alerta y la orden de evacuar las dan su municipalidad o el COER Piura.

## Fuentes de cada dato

| Dato | Fuente |
|---|---|
| El río crece con la lluvia de la sierra; la lluvia en Huarmaca, Canchaque y Chalaco es la primera señal | `rio.html` («Llueve en la sierra»); ANA (2014), *Tratamiento del cauce del río Piura para el control de inundaciones*; PECHP (2017), *Informe hidrometeorológico, marzo 2017* |
| Tres estaciones antes del Bajo Piura: Puente Ñácara, Tambogrande y Puente Eguiguren | SENAMHI, API del Observatorio (`pipeline/config/stations.yml`) |
| El pico tardó de 14 a 37 horas de Ñácara a la ciudad (11 crecidas de 2026) | Cálculo del observatorio con las series horarias de SENAMHI: `docs/tiempos-transito.md` y `transit.yml` (`basis` del tramo Ñácara-Eguiguren) |
| De 7 a 18 horas de Tambogrande a la ciudad (5 crecidas de 2026) | Ídem, tramo Tambogrande-Eguiguren |
| En una crecida grande los tiempos pueden ser otros; con lluvia sobre la ciudad, el río puede subir antes | `docs/tiempos-transito.md`: las crecidas medidas no pasaron de 650 m³/s en Ñácara |
| 124 km sin estaciones de la ciudad al mar | Distancia sobre el eje del río de la ANA (2014), cálculo del observatorio (`docs/tiempos-transito.md`) |
| Poechos está en el río Chira y sus descargas van hacia Sullana y el Bajo Chira | ANA (2012), *Diagnóstico de la gestión de los recursos hídricos de la cuenca Chira-Piura*; INDECI (2023), *Informe de emergencia N.° 2186* |
| La alerta y la orden de evacuar las dan la municipalidad o el COER Piura | Aviso del pie del sitio (`site/_inc/footer.html`) |

## Lo que no se dice, a propósito

- La ventana de 10 a 36 horas desde Ñácara, la que usa el sitio para la hora de llegada: para una nota de voz basta el pico, que es lo que se midió. Está en la página y en la tarjeta.
- Las altitudes: son aproximadas y no cambian qué hacer.
- Ninguna hora de llegada concreta: la nota sirve en cualquier día de la temporada.
