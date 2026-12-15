-- Tablas compactas para la app "Presencia Canarias" (fase 1).
-- Una fila por municipio y periodo (24 meses + 12 periodos con nombre), media diaria por categoría.
-- Los periodos con nombre son rangos de fechas contiguos, así que todo sale de las tablas diarias.
-- @@
CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_app_presencia` AS
WITH per AS (
  SELECT FORMAT_DATE('%Y-%m', m) AS periodo_key, m AS d0, LAST_DAY(m) AS d1
  FROM UNNEST(GENERATE_DATE_ARRAY('2024-11-01', '2026-10-01', INTERVAL 1 MONTH)) AS m
  UNION ALL
  SELECT periodo_id, fecha_inicio, fecha_fin FROM `carto-dw-ac-p28l72nt.shared.bbdo_periodos`
),
mk AS (
  SELECT cod_ine, fecha,
    SUM(IF(mercado_id='reino_unido', turistas, 0)) AS reino_unido,
    SUM(IF(mercado_id='alemania', turistas, 0)) AS alemania,
    SUM(IF(mercado_id='nordicos', turistas, 0)) AS nordicos,
    SUM(IF(mercado_id='francia', turistas, 0)) AS francia,
    SUM(IF(mercado_id='paises_bajos', turistas, 0)) AS paises_bajos,
    SUM(IF(mercado_id='italia', turistas, 0)) AS italia,
    SUM(IF(mercado_id='irlanda', turistas, 0)) AS irlanda,
    SUM(IF(mercado_id='belgica', turistas, 0)) AS belgica,
    SUM(IF(mercado_id='polonia', turistas, 0)) AS polonia,
    SUM(IF(mercado_id='resto_europa', turistas, 0)) AS resto_europa,
    SUM(IF(mercado_id='resto_mundo', turistas, 0)) AS resto_mundo,
    SUM(IF(mercado_id='peninsula', turistas, 0)) AS peninsula,
    SUM(IF(mercado_id='canarias', turistas, 0)) AS canarias
  FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_mercado_diaria`
  GROUP BY cod_ine, fecha
),
d AS (
  SELECT p.cod_ine, p.fecha, p.residentes, p.habituales, p.estancia_media_noches, p.turistas_total, mk.* EXCEPT (cod_ine, fecha)
  FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_diaria` p
  JOIN mk USING (cod_ine, fecha)
)
SELECT d.cod_ine, per.periodo_key,
  ROUND(AVG(residentes), 1) AS residentes,
  ROUND(AVG(habituales), 1) AS habituales,
  ROUND(SAFE_DIVIDE(SUM(estancia_media_noches * turistas_total), SUM(turistas_total)), 2) AS estancia_media_noches,
  ROUND(AVG(reino_unido), 1) AS reino_unido,
  ROUND(AVG(alemania), 1) AS alemania,
  ROUND(AVG(nordicos), 1) AS nordicos,
  ROUND(AVG(francia), 1) AS francia,
  ROUND(AVG(paises_bajos), 1) AS paises_bajos,
  ROUND(AVG(italia), 1) AS italia,
  ROUND(AVG(irlanda), 1) AS irlanda,
  ROUND(AVG(belgica), 1) AS belgica,
  ROUND(AVG(polonia), 1) AS polonia,
  ROUND(AVG(resto_europa), 1) AS resto_europa,
  ROUND(AVG(resto_mundo), 1) AS resto_mundo,
  ROUND(AVG(peninsula), 1) AS peninsula,
  ROUND(AVG(canarias), 1) AS canarias
FROM d JOIN per ON d.fecha BETWEEN per.d0 AND per.d1
GROUP BY d.cod_ine, per.periodo_key
-- @@
-- Origen nacional por isla y periodo: media de los meses ponderada por los días de solape.
CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_app_origen` AS
WITH per AS (
  SELECT FORMAT_DATE('%Y-%m', m) AS periodo_key, m AS d0, LAST_DAY(m) AS d1
  FROM UNNEST(GENERATE_DATE_ARRAY('2024-11-01', '2026-10-01', INTERVAL 1 MONTH)) AS m
  UNION ALL
  SELECT periodo_id, fecha_inicio, fecha_fin FROM `carto-dw-ac-p28l72nt.shared.bbdo_periodos`
),
o AS (
  SELECT isla, mes, provincia, turistas_medios,
    DATE_DIFF(LAST_DAY(mes), mes, DAY) + 1 AS dias_mes
  FROM `carto-dw-ac-p28l72nt.shared.bbdo_origen_nacional_mensual`
)
SELECT o.isla, per.periodo_key, o.provincia,
  ROUND(SUM(o.turistas_medios * (DATE_DIFF(LEAST(per.d1, LAST_DAY(o.mes)), GREATEST(per.d0, o.mes), DAY) + 1))
        / SUM(DATE_DIFF(LEAST(per.d1, LAST_DAY(o.mes)), GREATEST(per.d0, o.mes), DAY) + 1), 1) AS turistas_medios
FROM o JOIN per ON o.mes <= per.d1 AND LAST_DAY(o.mes) >= per.d0
GROUP BY o.isla, per.periodo_key, o.provincia
