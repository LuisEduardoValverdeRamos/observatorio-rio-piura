# Completitud del archivo horario (data/history): % de horas con dato por estación y mes,
# y huecos más largos. Insumo para el criterio de la Fase 2 (CLAUDE.md §9).
#
# Uso: Rscript analysis/completitud.R  (desde la raíz del repositorio)
# Salida: analysis/output/completitud.md

suppressPackageStartupMessages({
  library(tidyverse)
  library(lubridate)
})

files <- list.files("data/history", pattern = "\\.csv$", recursive = TRUE, full.names = TRUE)

readings <- files |>
  map(\(f) read_csv(f, col_types = cols(.default = "c"))) |>
  list_rbind() |>
  transmute(
    code = station_code,
    station = station_name,
    time = ymd_hms(time_utc, quiet = TRUE),
    month = format(with_tz(time, "America/Lima"), "%Y-%m"),
    has_value = value != "" & !is.na(value) & quality != "suspect"
  ) |>
  filter(!is.na(time))

hours_in_month <- function(month) {
  start <- ymd(paste0(month, "-01"), tz = "America/Lima")
  as.numeric(difftime(start + months(1), start, units = "hours"))
}

by_month <- readings |>
  filter(has_value) |>
  count(station, month, name = "hours") |>
  mutate(pct = 100 * hours / map_dbl(month, hours_in_month))

gaps <- readings |>
  filter(has_value) |>
  arrange(code, time) |>
  group_by(station) |>
  mutate(gap_h = as.numeric(difftime(time, lag(time), units = "hours")) - 1) |>
  # Huecos de más de 30 días son periodos que no se recuperaron, no fallas de la estación.
  filter(!is.na(gap_h), gap_h >= 6, gap_h < 720) |>
  slice_max(gap_h, n = 3, with_ties = FALSE) |>
  ungroup() |>
  mutate(from = with_tz(time - hours(gap_h + 1), "America/Lima"), to = with_tz(time, "America/Lima"))

fmt <- function(x, d = 0) formatC(x, format = "f", digits = d, big.mark = " ", decimal.mark = ",")

wide <- by_month |>
  mutate(cell = fmt(pct)) |>
  select(station, month, cell) |>
  pivot_wider(names_from = month, values_from = cell, values_fill = "—", names_sort = TRUE)

header <- paste0("| Estación | ", paste(names(wide)[-1], collapse = " | "), " |")
sep <- paste0("|---|", paste(rep("---", ncol(wide) - 1), collapse = "|"), "|")
rows <- apply(wide, 1, \(r) paste0("| ", paste(r, collapse = " | "), " |"))

lines <- c(
  "# Completitud del archivo horario",
  "",
  sprintf("Generado: %s (hora de Lima). Script: `analysis/completitud.R`.", format(now(tzone = "America/Lima"), "%Y-%m-%d %H:%M")),
  "",
  "Porcentaje de horas del mes con dato válido de SENAMHI en el archivo del observatorio. El mes en curso y los meses recuperados solo en parte (ver docs/decisiones.md, D12) salen incompletos por construcción.",
  "",
  header, sep, rows,
  "",
  "## Huecos más largos por estación (de 6 h a 30 días, dentro de los periodos recuperados)",
  "",
  "| Estación | Desde (hora Lima) | Hasta (hora Lima) | Horas sin dato |",
  "|---|---|---|---|",
  sprintf("| %s | %s | %s | %s |", gaps$station, format(gaps$from, "%Y-%m-%d %H:%M"), format(gaps$to, "%Y-%m-%d %H:%M"), fmt(gaps$gap_h))
)
dir.create("analysis/output", showWarnings = FALSE, recursive = TRUE)
writeLines(lines, "analysis/output/completitud.md")
cat(lines, sep = "\n")
