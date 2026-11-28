# GloFAS (Open-Meteo) frente a lo observado por SENAMHI

Generado: 2026-11-28 18:14 (hora de Lima). Script: `analysis/glofas_vs_observado.R`. Periodo: 2026-01-01 a 2026-11-27, solo días con al menos 18 horas observadas.

Caudal diario de GloFAS en la celda del cauce comparado con la media diaria de las lecturas horarias de SENAMHI. GloFAS es un modelo global de 5 km: estas cifras dicen cuánto se parece a lo medido aquí, no cuán bueno es como pronóstico.

| Estación | Días | Correlación | Sesgo medio | Máx. observado | Máx. GloFAS |
|---|---|---|---|---|---|
| Pte. Simón Rodríguez | 188 | 0,72 | 160 % | 1 963 m³/s (2026-02-20) | 3 507 m³/s (2026-03-14) |
| Puente Eguiguren | 123 | 0,92 | 60 % | 949 m³/s (2026-03-14) | 803 m³/s (2026-03-14) |
| Puente Ñácara | 164 | 0,88 | 96 % | 554 m³/s (2026-03-13) | 666 m³/s (2026-03-13) |

Datos de GloFAS: Open-Meteo.com (CC BY 4.0) y Copernicus Emergency Management Service.
