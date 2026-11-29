# Tiempos de tránsito: estimación empírica del observatorio

Generado: 2026-11-28 19:27 (hora de Lima). Script: `analysis/tiempos_transito.R`.

**Estimación del observatorio, no cifra oficial.** Se basa en las series horarias de SENAMHI archivadas por el observatorio (datos sujetos a revisión).

## Datos usados

| Estación | Desde (UTC) | Hasta (UTC) | Horas con dato |
|---|---|---|---|
| Puente Ñácara | 2023-02-21 | 2026-11-28 | 5 091 |
| Tambogrande | 2023-03-07 | 2026-11-28 | 4 105 |
| Puente Eguiguren | 2026-02-16 | 2026-11-29 | 3 270 |

## Picos emparejados

Desfase entre el pico de una crecida aguas arriba y el máximo aguas abajo dentro de la ventana.

| Tramo | Crecidas | Mediana (h) | Rango intercuartil (h) | Mín.-máx. (h) |
|---|---|---|---|---|
| Puente Ñácara → Puente Eguiguren | 11 | 21,0 | 18,5-28,5 | 14-37 |
| Puente Ñácara → Tambogrande | 27 | 9,0 | 7,0-12,5 | 3-26 |
| Tambogrande → Puente Eguiguren | 5 | 14,0 | 7,0-15,0 | 7-18 |

Por tamaño de la crecida aguas arriba:

| Tramo | Pico aguas arriba | Crecidas | Mediana (h) | Mín.-máx. (h) |
|---|---|---|---|---|
| Puente Ñácara → Puente Eguiguren | < 500 m³/s | 9 | 20,0 | 14-37 |
| Puente Ñácara → Puente Eguiguren | ≥ 500 m³/s | 2 | 27,0 | 23-31 |
| Puente Ñácara → Tambogrande | < 500 m³/s | 14 | 7,5 | 3-26 |
| Puente Ñácara → Tambogrande | ≥ 500 m³/s | 13 | 10,0 | 5-17 |
| Tambogrande → Puente Eguiguren | < 500 m³/s | 2 | 7,0 | 7-7 |
| Tambogrande → Puente Eguiguren | ≥ 500 m³/s | 3 | 15,0 | 14-18 |

## Correlación cruzada (variaciones horarias, periodos de crecida)

| Tramo | Desfase con mayor correlación (h) | Correlación | Horas en crecida |
|---|---|---|---|
| Puente Ñácara → Puente Eguiguren | 33 | 0,24 | 829 |
| Puente Ñácara → Tambogrande | 9 | 0,45 | 829 |
| Tambogrande → Puente Eguiguren | 10 | 0,64 | 1 036 |

## Detalle de crecidas emparejadas

| Tramo | Pico arriba (hora Lima) | m³/s | Pico abajo (hora Lima) | m³/s | Desfase (h) |
|---|---|---|---|---|---|
| Puente Ñácara → Tambogrande | 2023-03-08 16:00 | 446 | 2023-03-09 09:00 | 761 | 17 |
| Puente Ñácara → Tambogrande | 2023-03-11 16:00 | 1 082 | 2023-03-12 08:00 | 995 | 16 |
| Puente Ñácara → Tambogrande | 2023-03-14 13:00 | 1 361 | 2023-03-15 03:00 | 1 442 | 14 |
| Puente Ñácara → Tambogrande | 2023-03-16 08:00 | 575 | 2023-03-16 19:00 | 606 | 11 |
| Puente Ñácara → Tambogrande | 2023-03-20 17:00 | 538 | 2023-03-21 02:00 | 592 | 9 |
| Puente Ñácara → Tambogrande | 2023-03-24 16:00 | 970 | 2023-03-25 07:00 | 1 283 | 15 |
| Puente Ñácara → Tambogrande | 2023-03-29 08:00 | 613 | 2023-03-29 17:00 | 699 | 9 |
| Puente Ñácara → Tambogrande | 2023-04-04 09:00 | 725 | 2023-04-04 14:00 | 874 | 5 |
| Puente Ñácara → Tambogrande | 2023-04-05 15:00 | 814 | 2023-04-06 01:00 | 923 | 10 |
| Puente Ñácara → Tambogrande | 2023-04-06 19:00 | 418 | 2023-04-07 00:00 | 812 | 5 |
| Puente Ñácara → Tambogrande | 2023-04-07 08:00 | 553 | 2023-04-07 15:00 | 708 | 7 |
| Puente Ñácara → Tambogrande | 2023-04-12 02:00 | 616 | 2023-04-12 11:00 | 792 | 9 |
| Puente Ñácara → Tambogrande | 2023-04-14 00:00 | 359 | 2023-04-14 03:00 | 510 | 3 |
| Puente Ñácara → Tambogrande | 2023-04-15 01:00 | 308 | 2023-04-15 08:00 | 386 | 7 |
| Puente Ñácara → Tambogrande | 2023-04-19 21:00 | 343 | 2023-04-20 03:00 | 388 | 6 |
| Puente Ñácara → Tambogrande | 2023-04-21 06:00 | 566 | 2023-04-21 13:00 | 567 | 7 |
| Puente Ñácara → Tambogrande | 2023-04-23 01:00 | 403 | 2023-04-23 08:00 | 464 | 7 |
| Puente Ñácara → Tambogrande | 2026-02-21 06:00 | 252 | 2026-02-21 14:00 | 248 | 8 |
| Puente Ñácara → Tambogrande | 2026-02-25 07:00 | 256 | 2026-02-25 17:00 | 261 | 10 |
| Puente Ñácara → Tambogrande | 2026-02-26 06:00 | 252 | 2026-02-26 15:00 | 230 | 9 |
| Puente Ñácara → Tambogrande | 2026-03-01 05:00 | 260 | 2026-03-02 07:00 | 267 | 26 |
| Puente Ñácara → Tambogrande | 2026-03-11 12:00 | 511 | 2026-03-12 01:00 | 672 | 13 |
| Puente Ñácara → Tambogrande | 2026-03-13 14:00 | 627 | 2026-03-14 07:00 | 1 177 | 17 |
| Puente Ñácara → Tambogrande | 2026-03-16 05:00 | 388 | 2026-03-16 12:00 | 414 | 7 |
| Puente Ñácara → Tambogrande | 2026-03-17 15:00 | 364 | 2026-03-18 00:00 | 425 | 9 |
| Puente Ñácara → Tambogrande | 2026-11-16 06:00 | 299 | 2026-11-16 12:00 | 246 | 6 |
| Puente Ñácara → Tambogrande | 2026-11-27 05:00 | 425 | 2026-11-27 17:00 | 626 | 12 |
| Tambogrande → Puente Eguiguren | 2026-03-14 07:00 | 1 177 | 2026-03-14 21:00 | 997 | 14 |
| Tambogrande → Puente Eguiguren | 2026-03-16 12:00 | 414 | 2026-03-16 19:00 | 478 | 7 |
| Tambogrande → Puente Eguiguren | 2026-03-18 00:00 | 425 | 2026-03-18 07:00 | 444 | 7 |
| Tambogrande → Puente Eguiguren | 2026-05-18 09:00 | 640 | 2026-05-19 00:00 | 45 | 15 |
| Tambogrande → Puente Eguiguren | 2026-11-27 17:00 | 626 | 2026-11-28 11:00 | 539 | 18 |
| Puente Ñácara → Puente Eguiguren | 2026-02-17 04:00 | 264 | 2026-02-18 00:00 | 399 | 20 |
| Puente Ñácara → Puente Eguiguren | 2026-02-18 09:00 | 301 | 2026-02-19 04:00 | 465 | 19 |
| Puente Ñácara → Puente Eguiguren | 2026-02-21 06:00 | 252 | 2026-02-22 00:00 | 382 | 18 |
| Puente Ñácara → Puente Eguiguren | 2026-02-25 07:00 | 256 | 2026-02-26 04:00 | 404 | 21 |
| Puente Ñácara → Puente Eguiguren | 2026-03-01 05:00 | 260 | 2026-03-02 18:00 | 365 | 37 |
| Puente Ñácara → Puente Eguiguren | 2026-03-11 12:00 | 511 | 2026-03-12 11:00 | 659 | 23 |
| Puente Ñácara → Puente Eguiguren | 2026-03-13 14:00 | 627 | 2026-03-14 21:00 | 997 | 31 |
| Puente Ñácara → Puente Eguiguren | 2026-03-16 05:00 | 388 | 2026-03-16 19:00 | 478 | 14 |
| Puente Ñácara → Puente Eguiguren | 2026-03-17 15:00 | 364 | 2026-03-18 07:00 | 444 | 16 |
| Puente Ñácara → Puente Eguiguren | 2026-11-16 06:00 | 299 | 2026-11-17 09:00 | 137 | 27 |
| Puente Ñácara → Puente Eguiguren | 2026-11-27 05:00 | 425 | 2026-11-28 11:00 | 539 | 30 |

## Limitaciones

- Entre estaciones entran quebradas y afluentes, y la lluvia local puede producir un pico aguas abajo que no viene de arriba. Un pico emparejado no prueba que sea la misma onda. En casi todas las crecidas Ñácara → Eguiguren el pico de la ciudad supera 1,2 veces al de Ñácara: el desfase entre picos mide sobre todo la llegada de los aportes laterales, no el viaje del agua de Ñácara.
- Algunos pares tienen horas faltantes cerca de un pico (en 15 de 43, según la auditoría metodológica del 28-nov-2026); el par Tambogrande 640 → Eguiguren 45 m³/s del 18-may-2026 es espurio.
- Las crecidas de 2026 son moderadas (Eguiguren no pasó de ~1 000 m³/s). En crecidas grandes la onda viaja a otra velocidad y el desborde la atenúa: no extrapolar a eventos como 1998 o 2017 sin validación.
- Eguiguren solo tiene datos horarios desde 2026 en la API. Ñácara y Tambogrande tienen años anteriores.
- Ciudad → Bajo Piura: sin estación aguas abajo, este método no puede estimarlo.
