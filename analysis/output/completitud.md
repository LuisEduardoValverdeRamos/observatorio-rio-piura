# Completitud del archivo horario

Generado: 2026-11-28 17:16 (hora de Lima). Script: `analysis/completitud.R`.

Porcentaje de horas del mes con dato válido de SENAMHI en el archivo del observatorio. El mes en curso y los meses recuperados solo en parte (ver docs/decisiones.md, D12) salen incompletos por construcción.

| Estación | 2023-02 | 2023-03 | 2023-04 | 2026-01 | 2026-02 | 2026-03 | 2026-04 | 2026-05 | 2026-09 | 2026-10 | 2026-11 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Alamor | — | — | — | — | — | — | — | — | 93 | 92 | 84 |
| Cabo Inga | — | — | — | — | — | — | — | — | 70 | 14 | 28 |
| El Ciruelo | 10 | 89 | 92 | 85 | 90 | 92 | 93 | 91 | 92 | 92 | 85 |
| El Tigre | — | — | — | — | — | — | — | — | 91 | 92 | 86 |
| Hacienda Barrios | — | — | — | — | — | — | — | — | 88 | 88 | 86 |
| La Ardilla | 44 | 89 | 78 | 65 | 86 | 91 | 93 | 85 | 89 | 90 | 79 |
| Lagartera | — | — | — | — | — | — | — | — | 32 | 91 | 85 |
| Pte. Int. Macará | — | — | — | — | — | — | — | — | 92 | 91 | 85 |
| Pte. Simón Rodríguez | 44 | 87 | 92 | 91 | 92 | 92 | 63 | 93 | 50 | 54 | 69 |
| Puente Eguiguren | — | — | — | — | 43 | 93 | 93 | 93 | — | 66 | 60 |
| Puente Ñácara | 23 | 75 | 90 | 49 | 90 | 92 | 93 | 93 | — | 13 | 85 |
| Salitral | — | — | — | — | — | — | — | — | 92 | 92 | 85 |
| San Pedro | — | — | — | — | — | — | — | — | 16 | 27 | 85 |
| Tambogrande | — | 63 | 85 | 26 | 45 | 86 | 45 | 41 | 48 | 58 | 66 |

## Huecos más largos por estación (de 6 h a 30 días, dentro de los periodos recuperados)

| Estación | Desde (hora Lima) | Hasta (hora Lima) | Horas sin dato |
|---|---|---|---|
| Cabo Inga | 2026-09-24 08:00 | 2026-10-05 06:00 | 261 |
| Cabo Inga | 2026-10-23 14:00 | 2026-10-24 06:00 | 15 |
| Cabo Inga | 2026-10-05 18:00 | 2026-10-06 06:00 | 11 |
| El Ciruelo | 2026-01-12 21:00 | 2026-01-14 14:00 | 40 |
| El Ciruelo | 2026-05-18 12:00 | 2026-05-19 06:00 | 17 |
| El Ciruelo | 2023-02-26 22:00 | 2023-02-27 06:00 | 7 |
| El Tigre | 2026-10-30 21:00 | 2026-10-31 06:00 | 8 |
| El Tigre | 2026-10-15 23:00 | 2026-10-16 06:00 | 6 |
| El Tigre | 2026-11-20 23:00 | 2026-11-21 06:00 | 6 |
| Hacienda Barrios | 2026-10-09 17:00 | 2026-10-10 16:00 | 22 |
| Hacienda Barrios | 2026-09-10 00:00 | 2026-09-10 12:00 | 11 |
| Hacienda Barrios | 2026-11-20 23:00 | 2026-11-21 06:00 | 6 |
| La Ardilla | 2026-01-09 22:00 | 2026-01-13 00:00 | 73 |
| La Ardilla | 2026-01-04 22:00 | 2026-01-05 23:00 | 24 |
| La Ardilla | 2026-01-07 23:00 | 2026-01-09 00:00 | 24 |
| Lagartera | 2026-09-14 09:00 | 2026-09-22 06:00 | 188 |
| Lagartera | 2026-09-10 17:00 | 2026-09-14 08:00 | 86 |
| Lagartera | 2026-09-09 08:00 | 2026-09-10 17:00 | 32 |
| Pte. Int. Macará | 2026-11-20 23:00 | 2026-11-21 06:00 | 6 |
| Pte. Simón Rodríguez | 2026-10-19 10:00 | 2026-11-06 11:00 | 432 |
| Pte. Simón Rodríguez | 2026-09-08 15:00 | 2026-09-14 03:00 | 131 |
| Pte. Simón Rodríguez | 2026-04-02 11:00 | 2026-04-05 15:00 | 75 |
| Puente Eguiguren | 2026-10-24 20:00 | 2026-10-25 11:00 | 14 |
| Puente Eguiguren | 2026-11-05 19:00 | 2026-11-06 09:00 | 13 |
| Puente Eguiguren | 2026-10-26 21:00 | 2026-10-27 10:00 | 12 |
| Puente Ñácara | 2023-02-28 23:00 | 2023-03-06 21:00 | 141 |
| Puente Ñácara | 2023-04-26 18:00 | 2023-04-27 14:00 | 19 |
| Puente Ñácara | 2023-04-06 23:00 | 2023-04-07 08:00 | 8 |
| Salitral | 2026-11-20 23:00 | 2026-11-21 06:00 | 6 |
| San Pedro | 2026-10-11 10:00 | 2026-10-12 06:00 | 19 |
| San Pedro | 2026-09-05 14:00 | 2026-09-06 06:00 | 15 |
| San Pedro | 2026-09-30 18:00 | 2026-10-01 10:00 | 15 |
| Tambogrande | 2026-01-15 22:00 | 2026-01-19 22:00 | 95 |
| Tambogrande | 2026-01-09 23:00 | 2026-01-13 06:00 | 78 |
| Tambogrande | 2026-02-15 23:00 | 2026-02-18 23:00 | 71 |
