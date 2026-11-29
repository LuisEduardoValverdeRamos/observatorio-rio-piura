# Estimación empírica del tiempo de tránsito entre estaciones del río Piura
# con las series horarias archivadas (data/history). Capa 3 de CLAUDE.md §5.
#
# Dos métodos:
#   1. Picos emparejados: para cada crecida aguas arriba (pico local con prominencia),
#      se busca el pico aguas abajo dentro de una ventana y se mide el desfase.
#   2. Correlación cruzada de las series horarias en periodos de crecida.
#
# Uso: Rscript analysis/tiempos_transito.R  (desde la raíz del repositorio)
# Salidas: analysis/output/transito_picos.csv, analysis/output/transito_xcorr.csv,
#          analysis/output/transito_resumen.md

suppressPackageStartupMessages({
  library(tidyverse)
  library(lubridate)
})

stations <- c(
  "47E0415A" = "Puente Ñácara",
  "47E0522C" = "Tambogrande",
  "210503" = "Puente Eguiguren"
)

pairs <- tribble(
  ~from, ~to, ~min_up, ~window_h,
  "47E0415A", "47E0522C", 250, 30,
  "47E0522C", "210503", 300, 30,
  "47E0415A", "210503", 250, 40
)

read_station <- function(code) {
  files <- list.files("data/history", pattern = paste0("^", code, "\\.csv$"),
                      recursive = TRUE, full.names = TRUE)
  files |>
    map(\(f) read_csv(f, col_types = cols(.default = "c"))) |>
    list_rbind() |>
    transmute(
      time = ymd_hms(time_utc, quiet = TRUE),
      value = as.numeric(value),
      quality = quality
    ) |>
    filter(!is.na(time), quality != "suspect") |>
    distinct(time, .keep_all = TRUE) |>
    arrange(time) |>
    complete(time = seq(min(time), max(time), by = "1 hour"))
}

series <- names(stations) |> set_names() |> map(read_station)

# Picos locales: máximo en ±12 h, por encima de un mínimo y con al menos 20 % de subida
# respecto al mínimo de las 24 h previas.
find_peaks <- function(df, min_value) {
  df |>
    mutate(
      roll_max = slider_max(value, 12),
      prev_min = slider_min_before(value, 24)
    ) |>
    filter(!is.na(value), value >= min_value, value == roll_max,
           !is.na(prev_min), value >= 1.2 * prev_min) |>
    # En una meseta varias horas empatan como máximo: se queda la primera.
    filter(is.na(lag(time)) | difftime(time, lag(time), units = "hours") > 12) |>
    select(time, value)
}

slider_max <- function(x, k) {
  n <- length(x)
  map_dbl(seq_len(n), \(i) {
    w <- x[max(1, i - k):min(n, i + k)]
    if (all(is.na(w))) NA_real_ else max(w, na.rm = TRUE)
  })
}

slider_min_before <- function(x, k) {
  n <- length(x)
  map_dbl(seq_len(n), \(i) {
    w <- x[max(1, i - k):i]
    if (all(is.na(w))) NA_real_ else min(w, na.rm = TRUE)
  })
}

match_peaks <- function(from, to, min_up, window_h) {
  up <- find_peaks(series[[from]], min_up)
  down <- series[[to]]
  up |>
    pmap(\(time, value) {
      w <- down |> filter(time >= !!time, time <= !!time + hours(window_h), !is.na(value))
      if (nrow(w) < window_h * 0.7) return(NULL)
      best <- w |> slice_max(value, n = 1, with_ties = FALSE)
      # Pico no identificado si cae en un borde de la ventana o si abajo no hubo crecida
      # (subida menor al 20 % sobre el mínimo de las 24 h previas al pico de arriba).
      if (best$time >= time + hours(window_h - 1) || best$time < time + hours(2)) return(NULL)
      base <- down |> filter(time >= !!time - hours(24), time <= !!time, !is.na(value))
      if (nrow(base) == 0 || best$value < 1.2 * min(base$value)) return(NULL)
      tibble(
        from = stations[[from]], to = stations[[to]],
        peak_up_time = time, peak_up = value,
        peak_down_time = best$time, peak_down = best$value,
        lag_h = as.numeric(difftime(best$time, time, units = "hours"))
      )
    }) |>
    list_rbind()
}

xcorr_lag <- function(from, to, min_up, max_lag = 36) {
  # Las variaciones horarias se calculan sobre la grilla horaria completa, antes de filtrar:
  # así ninguna diferencia cruza un hueco de datos (corrección de la auditoría metodológica).
  joined <- full_join(series[[from]], series[[to]], by = "time", suffix = c("_up", "_down")) |>
    arrange(time) |>
    complete(time = seq(min(time), max(time), by = "1 hour")) |>
    mutate(d_up = value_up - lag(value_up), d_down = value_down - lag(value_down))
  active <- joined |> filter(!is.na(value_up), value_up >= min_up)
  if (nrow(active) < 48) return(NULL)
  lags <- 0:max_lag
  cors <- map_dbl(lags, \(k) {
    shifted <- joined |>
      mutate(d_down_k = lead(d_down, k)) |>
      filter(time %in% active$time, !is.na(d_up), !is.na(d_down_k))
    if (nrow(shifted) < 24) NA_real_ else cor(shifted$d_up, shifted$d_down_k)
  })
  tibble(from = stations[[from]], to = stations[[to]], lag_h = lags, cor = cors, n_hours = nrow(active))
}

peaks <- pmap(pairs, match_peaks) |> list_rbind()
xc <- pmap(pairs |> select(from, to, min_up), xcorr_lag) |> list_rbind()

dir.create("analysis/output", showWarnings = FALSE, recursive = TRUE)
write_csv(peaks, "analysis/output/transito_picos.csv")
write_csv(xc, "analysis/output/transito_xcorr.csv")

fmt <- function(x, d = 0) formatC(x, format = "f", digits = d, big.mark = " ", decimal.mark = ",")

summary_tbl <- peaks |>
  group_by(from, to) |>
  summarise(
    n = n(), median_h = median(lag_h), p25 = quantile(lag_h, .25), p75 = quantile(lag_h, .75),
    min_h = min(lag_h), max_h = max(lag_h), .groups = "drop"
  )
by_size <- peaks |>
  mutate(size = if_else(peak_up >= 500, "≥ 500 m³/s", "< 500 m³/s")) |>
  group_by(from, to, size) |>
  summarise(n = n(), median_h = median(lag_h), min_h = min(lag_h), max_h = max(lag_h), .groups = "drop")
best_xc <- xc |> filter(!is.na(cor)) |> group_by(from, to) |> slice_max(cor, n = 1) |> ungroup()

periods <- map(names(stations), \(code) {
  s <- series[[code]] |> filter(!is.na(value))
  tibble(station = stations[[code]], first = min(s$time), last = max(s$time), hours = nrow(s))
}) |> list_rbind()

lines <- c(
  "# Tiempos de tránsito: estimación empírica del observatorio",
  "",
  sprintf("Generado: %s (hora de Lima). Script: `analysis/tiempos_transito.R`.", format(now(tzone = "America/Lima"), "%Y-%m-%d %H:%M")),
  "",
  "**Estimación del observatorio, no cifra oficial.** Se basa en las series horarias de SENAMHI archivadas por el observatorio (datos sujetos a revisión).",
  "",
  "## Datos usados",
  "",
  "| Estación | Desde (UTC) | Hasta (UTC) | Horas con dato |",
  "|---|---|---|---|",
  sprintf("| %s | %s | %s | %s |", periods$station, format(periods$first, "%Y-%m-%d"), format(periods$last, "%Y-%m-%d"), fmt(periods$hours)),
  "",
  "## Picos emparejados",
  "",
  "Desfase entre el pico de una crecida aguas arriba y el máximo aguas abajo dentro de la ventana.",
  "",
  "| Tramo | Crecidas | Mediana (h) | Rango intercuartil (h) | Mín.-máx. (h) |",
  "|---|---|---|---|---|",
  sprintf("| %s → %s | %d | %s | %s-%s | %s-%s |", summary_tbl$from, summary_tbl$to, summary_tbl$n,
          fmt(summary_tbl$median_h, 1), fmt(summary_tbl$p25, 1), fmt(summary_tbl$p75, 1),
          fmt(summary_tbl$min_h), fmt(summary_tbl$max_h)),
  "",
  "Por tamaño de la crecida aguas arriba:",
  "",
  "| Tramo | Pico aguas arriba | Crecidas | Mediana (h) | Mín.-máx. (h) |",
  "|---|---|---|---|---|",
  sprintf("| %s → %s | %s | %d | %s | %s-%s |", by_size$from, by_size$to, by_size$size, by_size$n,
          fmt(by_size$median_h, 1), fmt(by_size$min_h), fmt(by_size$max_h)),
  "",
  "## Correlación cruzada (variaciones horarias, periodos de crecida)",
  "",
  "| Tramo | Desfase con mayor correlación (h) | Correlación | Horas en crecida |",
  "|---|---|---|---|",
  sprintf("| %s → %s | %d | %s | %s |", best_xc$from, best_xc$to, best_xc$lag_h, fmt(best_xc$cor, 2), fmt(best_xc$n_hours)),
  "",
  "## Detalle de crecidas emparejadas",
  "",
  "| Tramo | Pico arriba (hora Lima) | m³/s | Pico abajo (hora Lima) | m³/s | Desfase (h) |",
  "|---|---|---|---|---|---|",
  sprintf("| %s → %s | %s | %s | %s | %s | %s |", peaks$from, peaks$to,
          format(with_tz(peaks$peak_up_time, "America/Lima"), "%Y-%m-%d %H:%M"), fmt(peaks$peak_up),
          format(with_tz(peaks$peak_down_time, "America/Lima"), "%Y-%m-%d %H:%M"), fmt(peaks$peak_down),
          fmt(peaks$lag_h)),
  "",
  "## Limitaciones",
  "",
  "- Entre estaciones entran quebradas y afluentes, y la lluvia local puede producir un pico aguas abajo que no viene de arriba. Un pico emparejado no prueba que sea la misma onda. En casi todas las crecidas Ñácara → Eguiguren el pico de la ciudad supera 1,2 veces al de Ñácara: el desfase entre picos mide sobre todo la llegada de los aportes laterales, no el viaje del agua de Ñácara.",
  "- Algunos pares tienen horas faltantes cerca de un pico (en 15 de 43, según la auditoría metodológica del 28-nov-2026); el par Tambogrande 640 → Eguiguren 45 m³/s del 18-may-2026 es espurio.",
  "- Las crecidas de 2026 son moderadas (Eguiguren no pasó de ~1 000 m³/s). En crecidas grandes la onda viaja a otra velocidad y el desborde la atenúa: no extrapolar a eventos como 1998 o 2017 sin validación.",
  "- Eguiguren solo tiene datos horarios desde 2026 en la API. Ñácara y Tambogrande tienen años anteriores.",
  "- Ciudad → Bajo Piura: sin estación aguas abajo, este método no puede estimarlo."
)
writeLines(lines, "analysis/output/transito_resumen.md", useBytes = FALSE)
cat(lines, sep = "\n")
