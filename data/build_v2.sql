-- Builds the v2 market tables and re-allocates the four existing market columns of bbdo_presencia_diaria.
-- Prerequisites: generate_synthetic_v2.py has run and its two CSVs were imported as
--   bbdo_tmp_mercado_wide and bbdo_tmp_origen_nacional (carto import ... --overwrite).
-- The import infers cod_ine as INT64: it is cast back with LPAD.
-- Statements are separated by "-- @@" lines; run_build.sh runs them one by one.
-- Backups taken before the first run: bbdo_zbak_presencia_diaria, bbdo_zbak_mensual_mercado_principal.

CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_tmp_mercado_clean` AS
SELECT LPAD(CAST(cod_ine AS STRING), 5, '0') AS cod_ine, fecha,
       reino_unido, alemania, nordicos, francia, paises_bajos, italia, irlanda, belgica, polonia, resto_europa, resto_mundo,
       francia + paises_bajos + italia + irlanda + belgica + polonia + resto_europa + resto_mundo AS resto_internacional
FROM `carto-dw-ac-p28l72nt.shared.bbdo_tmp_mercado_wide`;

-- @@
CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_mercados` AS
SELECT * FROM UNNEST([
  STRUCT('reino_unido' AS mercado_id, 'Reino Unido' AS mercado, 'Internacional' AS grupo, '#d7263d' AS color_hex, 1 AS orden),
  ('alemania', 'Alemania', 'Internacional', '#f2a900', 2),
  ('nordicos', 'Países nórdicos', 'Internacional', '#1f6fb5', 3),
  ('francia', 'Francia', 'Internacional', '#e377c2', 4),
  ('paises_bajos', 'Países Bajos', 'Internacional', '#8d5524', 5),
  ('italia', 'Italia', 'Internacional', '#17becf', 6),
  ('irlanda', 'Irlanda', 'Internacional', '#6b8e23', 7),
  ('belgica', 'Bélgica', 'Internacional', '#455a64', 8),
  ('polonia', 'Polonia', 'Internacional', '#00796b', 9),
  ('resto_europa', 'Resto de Europa', 'Internacional', '#9fa8da', 10),
  ('resto_mundo', 'Resto del mundo', 'Internacional', '#bdbdbd', 11),
  ('peninsula', 'Península y Baleares', 'Península y Baleares', '#3a9d23', 12),
  ('canarias', 'Visitantes canarios', 'Canarias', '#7b3fa0', 13)
]);

-- @@
UPDATE `carto-dw-ac-p28l72nt.shared.bbdo_presencia_diaria` d
SET turistas_reino_unido = w.reino_unido, turistas_alemania = w.alemania, turistas_nordicos = w.nordicos,
    turistas_resto_internacional = w.resto_internacional
FROM `carto-dw-ac-p28l72nt.shared.bbdo_tmp_mercado_clean` w
WHERE d.cod_ine = w.cod_ine AND d.fecha = w.fecha;

-- @@
CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_presencia_mercado_diaria`
PARTITION BY fecha CLUSTER BY isla, mercado_id, cod_ine AS
SELECT d.cod_ine, d.municipio, d.isla, d.fecha, u.mercado_id, u.turistas
FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_diaria` d
JOIN (
  SELECT cod_ine, fecha, mercado_id, turistas
  FROM `carto-dw-ac-p28l72nt.shared.bbdo_tmp_mercado_clean`
  UNPIVOT (turistas FOR mercado_id IN (reino_unido, alemania, nordicos, francia, paises_bajos, italia, irlanda, belgica, polonia, resto_europa, resto_mundo))
) u USING (cod_ine, fecha)
UNION ALL
SELECT cod_ine, municipio, isla, fecha, 'peninsula', turistas_resto_espana FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_diaria`
UNION ALL
SELECT cod_ine, municipio, isla, fecha, 'canarias', turistas_canarias FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_diaria`;

-- @@
-- No geom here on purpose: copying the polygon into 27,456 rows would be >2 GB. The app joins bbdo_municipios by cod_ine.
CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_presencia_mercado_mensual`
CLUSTER BY isla, mercado_id, cod_ine AS
WITH base AS (
  SELECT cod_ine, ANY_VALUE(municipio) AS municipio, ANY_VALUE(isla) AS isla, DATE_TRUNC(fecha, MONTH) AS mes, mercado_id,
         AVG(turistas) AS turistas_medios, SUM(turistas) AS suma
  FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_mercado_diaria` GROUP BY cod_ine, mes, mercado_id
), tot_muni AS (
  SELECT cod_ine, DATE_TRUNC(fecha, MONTH) AS mes, SUM(turistas_total) AS tt
  FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_diaria` GROUP BY 1, 2
), tot_isla AS (
  SELECT isla, DATE_TRUNC(fecha, MONTH) AS mes, SUM(turistas_total) AS tt
  FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_diaria` GROUP BY 1, 2
), isla_m AS (
  SELECT isla, mes, mercado_id, SUM(suma) AS suma FROM base GROUP BY 1, 2, 3
)
SELECT b.cod_ine, b.municipio, b.isla, b.mes, b.mercado_id,
       ROUND(b.turistas_medios, 1) AS turistas_medios,
       ROUND(100 * SAFE_DIVIDE(b.suma, tm.tt), 1) AS cuota_pct,
       ROUND(100 * SAFE_DIVIDE(im.suma, ti.tt), 1) AS cuota_isla_pct,
       ROUND(100 * (SAFE_DIVIDE(b.turistas_medios, LAG(b.turistas_medios, 12) OVER (PARTITION BY b.cod_ine, b.mercado_id ORDER BY b.mes)) - 1), 1) AS var_interanual_pct,
       ROW_NUMBER() OVER (PARTITION BY b.cod_ine, b.mes ORDER BY b.turistas_medios DESC, mk.orden) AS ranking_en_municipio
FROM base b
JOIN tot_muni tm USING (cod_ine, mes)
JOIN tot_isla ti USING (isla, mes)
JOIN isla_m im USING (isla, mes, mercado_id)
JOIN `carto-dw-ac-p28l72nt.shared.bbdo_mercados` mk USING (mercado_id);

-- @@
-- "Mercado principal" of bbdo_presencia_mensual becomes the biggest single international market
-- (before it only chose among UK / Germany / Nordics / "Resto internacional"). Resto de Europa / Resto del mundo are aggregates and are excluded.
UPDATE `carto-dw-ac-p28l72nt.shared.bbdo_presencia_mensual` m
SET mercado_principal = x.mercado
FROM (
  SELECT cod_ine, mes, mercado FROM (
    SELECT mm.cod_ine, mm.mes, mk.mercado,
           ROW_NUMBER() OVER (PARTITION BY mm.cod_ine, mm.mes ORDER BY mm.turistas_medios DESC, mk.orden) AS rn
    FROM `carto-dw-ac-p28l72nt.shared.bbdo_presencia_mercado_mensual` mm
    JOIN `carto-dw-ac-p28l72nt.shared.bbdo_mercados` mk USING (mercado_id)
    WHERE mk.grupo = 'Internacional' AND mk.mercado_id NOT IN ('resto_europa', 'resto_mundo')
  ) WHERE rn = 1
) x
WHERE m.cod_ine = x.cod_ine AND m.mes = x.mes;

-- @@
CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_origen_nacional_mensual` CLUSTER BY isla, mes AS
SELECT isla, mes, provincia, comunidad_autonoma, ROUND(turistas_medios, 1) AS turistas_medios
FROM `carto-dw-ac-p28l72nt.shared.bbdo_tmp_origen_nacional`;

-- @@
CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_periodos` AS
SELECT periodo_id, periodo, tipo, fecha_inicio, fecha_fin,
       GENERATE_DATE_ARRAY(DATE_TRUNC(fecha_inicio, MONTH), DATE_TRUNC(fecha_fin, MONTH), INTERVAL 1 MONTH) AS meses
FROM UNNEST([
  STRUCT('invierno_2024_25' AS periodo_id, 'Temporada de invierno 2024-25' AS periodo, 'Temporada' AS tipo, DATE '2024-11-01' AS fecha_inicio, DATE '2025-04-30' AS fecha_fin),
  ('verano_2025', 'Temporada de verano 2025', 'Temporada', DATE '2025-05-01', DATE '2025-10-31'),
  ('invierno_2025_26', 'Temporada de invierno 2025-26', 'Temporada', DATE '2025-11-01', DATE '2026-04-30'),
  ('verano_2026', 'Temporada de verano 2026', 'Temporada', DATE '2026-05-01', DATE '2026-10-31'),
  ('navidad_2024_25', 'Navidad 2024-25', 'Evento', DATE '2024-12-22', DATE '2025-01-06'),
  ('navidad_2025_26', 'Navidad 2025-26', 'Evento', DATE '2025-12-22', DATE '2026-01-06'),
  ('carnaval_2025', 'Carnaval 2025', 'Evento', DATE '2025-02-28', DATE '2025-03-05'),
  ('carnaval_2026', 'Carnaval 2026', 'Evento', DATE '2026-02-13', DATE '2026-02-18'),
  ('semana_santa_2025', 'Semana Santa 2025', 'Evento', DATE '2025-04-13', DATE '2025-04-20'),
  ('semana_santa_2026', 'Semana Santa 2026', 'Evento', DATE '2026-03-29', DATE '2026-04-05'),
  ('verano_jul_ago_2025', 'Verano jul-ago 2025', 'Evento', DATE '2025-07-01', DATE '2025-08-31'),
  ('verano_jul_ago_2026', 'Verano jul-ago 2026', 'Evento', DATE '2026-07-01', DATE '2026-08-31')
]);

-- @@
-- Fuerteventura + Gran Canaria only grow +1.7 % in German visitors (Nov-Jan YoY), too flat for the story.
-- The three western islands grow clearly (La Palma +14.9 %, La Gomera +7.9 %, El Hierro +7.8 %), so the sample campaign uses them.
CREATE OR REPLACE TABLE `carto-dw-ac-p28l72nt.shared.bbdo_campanas` AS
SELECT 'camp_invierno_alemania' AS campana_id, 'Campaña de ejemplo · Invierno Alemania' AS campana, 'alemania' AS mercado_id,
       ['La Palma', 'La Gomera', 'El Hierro'] AS islas, DATE '2025-10-15' AS fecha_inicio, DATE '2025-12-31' AS fecha_fin,
       'Campaña ficticia de demostración' AS nota;
