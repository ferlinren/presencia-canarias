#!/bin/bash
# Pulls the three inputs that generate_synthetic_v2.py needs. Usage: extract_inputs.sh <work_dir>
# Needs a CARTO CLI profile for the CS team org (use an isolated HOME, never `carto auth use`).
set -e
W=${1:?work dir}; mkdir -p "$W"
S='`carto-dw-ac-p28l72nt.shared'
# IMPORTANT: run this BEFORE the first run of build_v2.sql, i.e. on the ORIGINAL bbdo_presencia_diaria.
# After the update, read the backup table bbdo_zbak_presencia_diaria instead (same columns).
SRC=${SRC:-bbdo_presencia_diaria}
carto sql query carto_dw "SELECT cod_ine, isla, CAST(fecha AS STRING) fecha, turistas_internacionales ti, turistas_reino_unido uk, turistas_alemania de, turistas_nordicos nd, turistas_resto_internacional ri, turistas_resto_espana es, turistas_canarias ca, turistas_total tt FROM $S.$SRC\` ORDER BY cod_ine, fecha" --json > "$W/diaria.json"
carto sql query carto_dw "SELECT cod_ine, municipio, isla, perfil_turistico perfil, plazas_regladas pl FROM $S.bbdo_municipios\` ORDER BY cod_ine" --json > "$W/muni.json"
carto sql query carto_dw "SELECT isla, CAST(mes AS STRING) mes, SUM(resto_espana_medios) es FROM $S.bbdo_presencia_mensual\` GROUP BY 1,2 ORDER BY 1,2" --json > "$W/es_isla_mes.json"
