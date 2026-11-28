# ¿Sirve GloFAS (vía Open-Meteo Flood API) para el río Piura y el Chira?
# Compara el caudal diario de GloFAS en la celda del cauce con la media diaria observada por
# SENAMHI (archivo del observatorio) en Ñácara, Eguiguren y Simón Rodríguez.
#
# Fuente: Open-Meteo Flood API (datos CC BY 4.0, GloFAS de Copernicus). Una consulta por estación.
# Celdas del cauce elegidas en docs/fuentes-pendientes.md §1.2 (Eguiguren) y por cercanía (resto).
#
# Uso: Rscript analysis/glofas_vs_observado.R  (desde la raíz del repositorio)
# Salida: analysis/output/glofas_vs_observado.md y .csv

suppressPackageStartupMessages({
  library(tidyverse)
  library(lubridate)
  library(jsonlite)
})

cells <- tribble(
  ~code, ~station, ~lat, ~lon,
  "47E0415A", "Puente Ñácara", -5.1129, -80.1730,
  "210503", "Puente Eguiguren", -5.175, -80.675,
  "47E0B1DE", "Pte. Simón Rodríguez", -4.8801, -81.0216
)
start <- "2026-01-01"
end <- format(today(tzone = "America/Lima") - days(1))

read_observed <- function(code) {
  list.files("data/history", pattern = paste0("^", code, "\\.csv$"), recursive = TRUE, full.names = TRUE) |>
    map(\(f) read_csv(f, col_types = cols(.default = "c"))) |>
    list_rbind() |>
    transmute(date = as_date(with_tz(ymd_hms(time_utc), "America/Lima")), value = as.numeric(value)) |>
    filter(!is.na(value)) |>
    group_by(date) |>
    filter(n() >= 18) |>
    summarise(observed = mean(value), .groups = "drop")
}

read_glofas <- function(lat, lon) {
  url <- sprintf(
    "https://flood-api.open-meteo.com/v1/flood?latitude=%s&longitude=%s&daily=river_discharge&start_date=%s&end_date=%s",
    lat, lon, start, end
  )
  res <- fromJSON(url)
  Sys.sleep(2)
  tibble(date = as_date(res$daily$time), glofas = as.numeric(res$daily$river_discharge))
}

compared <- cells |>
  mutate(data = pmap(list(code, lat, lon), \(code, lat, lon) inner_join(read_observed(code), read_glofas(lat, lon), by = "date"))) |>
  select(code, station, data) |>
  unnest(data)

fmt <- function(x, d = 0) formatC(x, format = "f", digits = d, big.mark = " ", decimal.mark = ",")

summary_tbl <- compared |>
  group_by(station) |>
  summarise(
    days = n(),
    r = cor(observed, glofas),
    bias_pct = 100 * (mean(glofas) - mean(observed)) / mean(observed),
    peak_obs = max(observed),
    peak_obs_date = date[which.max(observed)],
    peak_glofas = max(glofas),
    peak_glofas_date = date[which.max(glofas)],
    .groups = "drop"
  )

dir.create("analysis/output", showWarnings = FALSE, recursive = TRUE)
write_csv(compared, "analysis/output/glofas_vs_observado.csv")

lines <- c(
  "# GloFAS (Open-Meteo) frente a lo observado por SENAMHI",
  "",
  sprintf("Generado: %s (hora de Lima). Script: `analysis/glofas_vs_observado.R`. Periodo: %s a %s, solo días con al menos 18 horas observadas.",
          format(now(tzone = "America/Lima"), "%Y-%m-%d %H:%M"), start, end),
  "",
  "Caudal diario de GloFAS en la celda del cauce comparado con la media diaria de las lecturas horarias de SENAMHI. GloFAS es un modelo global de 5 km: estas cifras dicen cuánto se parece a lo medido aquí, no cuán bueno es como pronóstico.",
  "",
  "| Estación | Días | Correlación | Sesgo medio | Máx. observado | Máx. GloFAS |",
  "|---|---|---|---|---|---|",
  sprintf("| %s | %d | %s | %s %% | %s m³/s (%s) | %s m³/s (%s) |", summary_tbl$station, summary_tbl$days,
          fmt(summary_tbl$r, 2), fmt(summary_tbl$bias_pct), fmt(summary_tbl$peak_obs), summary_tbl$peak_obs_date,
          fmt(summary_tbl$peak_glofas), summary_tbl$peak_glofas_date),
  "",
  "Datos de GloFAS: Open-Meteo.com (CC BY 4.0) y Copernicus Emergency Management Service."
)
writeLines(lines, "analysis/output/glofas_vs_observado.md")
cat(lines, sep = "\n")
