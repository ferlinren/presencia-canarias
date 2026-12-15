# Datos de "Presencia Canarias" (v2, 15/12/2026)

Datos **sintéticos** de demostración en BigQuery, conexión `carto_dw`, dataset `carto-dw-ac-p28l72nt.shared` (org CS team, región US). Los límites municipales son reales (IGN) y las viviendas del censo también (INE 2011).

## Cómo se regeneran
```bash
export HOME=~/.carto_homes/csteam            # HOME aislado, perfil `cs`; no usar `carto auth use`
./extract_inputs.sh <dir>                    # lee bbdo_presencia_diaria, bbdo_municipios, bbdo_presencia_mensual
python3 -I generate_synthetic_v2.py <dir> <dir>/out     # semilla 42; hace sus propias comprobaciones
carto import --file <dir>/out/mercado_wide.csv     --connection carto_dw --destination carto-dw-ac-p28l72nt.shared.bbdo_tmp_mercado_wide --overwrite
carto import --file <dir>/out/origen_nacional.csv  --connection carto_dw --destination carto-dw-ac-p28l72nt.shared.bbdo_tmp_origen_nacional --overwrite
./run_build.sh                               # ejecuta build_v2.sql sentencia a sentencia
./verify_v2.sh | tee verify_output.txt       # comprobaciones finales
```
Si se vuelve a ejecutar tras la primera vez, `extract_inputs.sh` debe leer la tabla original: `SRC=bbdo_zbak_presencia_diaria ./extract_inputs.sh <dir>`.
Los `bbdo_tmp_*` se borran al terminar. Las copias `bbdo_zbak_presencia_diaria` y `bbdo_zbak_mensual_mercado_principal` quedan como seguro y se pueden borrar cuando todo esté validado.

## Qué ha cambiado en las tablas que ya existían
- **`bbdo_presencia_diaria`:** se han repartido de nuevo `turistas_reino_unido`, `turistas_alemania`, `turistas_nordicos` y `turistas_resto_internacional` entre los municipios de cada isla.
  - Motivo: antes los municipios "normales" de una isla tenían todos la misma mezcla de mercados, y el mapa de cuota no contaba nada.
  - Se conservan **exactamente** los internacionales de cada municipio y día y el total de cada mercado en cada isla y día.
  - Ninguna otra columna cambia: el peso local, la presión, la variación por isla, la tabla horaria y la vivienda vacacional dan lo mismo que antes.
  - Método: IPF (ajuste proporcional iterativo) con afinidades por municipio y una variación fija pequeña para que no haya dos municipios idénticos.
- **`bbdo_presencia_mensual`:** solo cambia `mercado_principal`. Ahora es el mayor mercado internacional individual, sin contar "Resto de Europa" ni "Resto del mundo", y antes elegía entre Reino Unido, Alemania, nórdicos y "Resto internacional".
  - Reino Unido: 1.421 filas (antes 948).
  - Alemania: 650 (antes 592).
  - Países nórdicos: 41 (antes 247).
  - "Resto internacional" desaparece (antes 325).

## Tablas nuevas

| Tabla | Filas | Grano |
|---|---|---|
| `bbdo_mercados` | 13 | mercado |
| `bbdo_presencia_mercado_diaria` | 835.120 | municipio × día × mercado (partida por `fecha`) |
| `bbdo_presencia_mercado_mensual` | 27.456 | municipio × mes × mercado |
| `bbdo_origen_nacional_mensual` | 8.400 | isla × mes × provincia |
| `bbdo_periodos` | 12 | periodo con nombre |
| `bbdo_campanas` | 1 | campaña de ejemplo |

### `bbdo_mercados`
`mercado_id`, `mercado` (texto de pantalla), `grupo` (Internacional / Península y Baleares / Canarias), `color_hex`, `orden`. Los cinco más distintos entre sí son Reino Unido `#d7263d`, Alemania `#f2a900`, nórdicos `#1f6fb5`, Península `#3a9d23` y Canarias `#7b3fa0`.

### `bbdo_presencia_mercado_diaria`
`cod_ine`, `municipio`, `isla`, `fecha`, `mercado_id`, `turistas`.
- Reino Unido, Alemania, nórdicos, Península y Canarias son copia exacta de su columna en `bbdo_presencia_diaria`.
- Los 8 mercados que salen de "resto internacional" (Francia, Países Bajos, Italia, Irlanda, Bélgica, Polonia, Resto de Europa y Resto del mundo) suman exactamente `turistas_resto_internacional`.
- Patrones:
  - Italia: pico muy marcado en agosto (3,7 veces su mínimo), fuerte en La Oliva y Tenerife sur.
  - Irlanda: casi toda en Lanzarote, con picos en Semana Santa y octubre.
  - Países Bajos y Bélgica: Gran Canaria y Tenerife sur en invierno.
  - Polonia: invierno, y crece un 18,7 % el año 2 frente al año 1.
  - Francia: Lanzarote y Fuerteventura, con repuntes en agosto, febrero y abril.
- Cada municipio de perfil Residencial o Turismo rural tiene un reparto más uniforme.

### `bbdo_presencia_mercado_mensual`
`cod_ine`, `municipio`, `isla`, `mes`, `mercado_id`, `turistas_medios` (media diaria), `cuota_pct` (% de los visitantes del municipio), `cuota_isla_pct` (% en el conjunto de la isla), `var_interanual_pct` (NULL antes de nov-2025) y `ranking_en_municipio`.
**No lleva `geom`:** copiar el polígono en 27.456 filas superaría los 2 GB (`bbdo_presencia_mensual` ya ocupa 179 MB con solo 2.112). La app carga los polígonos una vez desde `bbdo_municipios` y cruza por `cod_ine`.

### `bbdo_origen_nacional_mensual`
`isla`, `mes`, `provincia`, `comunidad_autonoma`, `turistas_medios`. Las 50 provincias de Península, Baleares, Ceuta y Melilla. Madrid va por delante, con aproximadamente el doble que Barcelona, y detrás Barcelona, Sevilla, Málaga, Valencia, Cádiz, Bizkaia y A Coruña. Picos en agosto, Semana Santa y el puente de diciembre.

### `bbdo_periodos`
`periodo_id`, `periodo`, `tipo` (Temporada / Evento), `fecha_inicio`, `fecha_fin`, `meses` (ARRAY de DATE). Los periodos que no son meses completos (Carnaval, Semana Santa, Navidad) se calculan con la tabla diaria.

### `bbdo_campanas`
`campana_id`, `campana`, `mercado_id`, `islas` (ARRAY), `fecha_inicio`, `fecha_fin`, `nota`.
**La campaña no usa Fuerteventura y Gran Canaria, como pedía el plan inicial.** Alemania solo crece un 1,7 % en esas dos islas entre noviembre y enero (Gran Canaria 0 %, Fuerteventura +3,8 %), y una historia de "antes y después" no se vería. La campaña de ejemplo usa **La Palma, La Gomera y El Hierro**, donde Alemania crece un **+11,7 %** frente al año anterior (La Palma +14,9 %, La Gomera +7,9 %, El Hierro +7,8 %). Fechas: 15/10/2025 a 31/12/2025.

## Resultados de las comprobaciones (salida completa en `verify_output.txt`)
1. Mercado diaria frente a presencia diaria: **0** filas con diferencia en internacionales, Península, Canarias o total (64.240 filas).
2. Mercado mensual frente a presencia mensual: diferencia máxima en internacionales **0,8** (límite 1).
3. Origen nacional frente a presencia mensual: diferencia máxima por isla y mes **0,0** en 168 combinaciones, con 50 provincias.
4. Patrones, en febrero de 2026:
   - Reino Unido por cuota: Tías 45 %, Yaiza 45 % y Teguise 41 %. Por volumen: Adeje, Arona y San Bartolomé de Tirajana.
   - Alemania por cuota: Alajeró y Vallehermoso (La Gomera) 38 % y Pájara 38 %. Por volumen: San Bartolomé de Tirajana, Pájara y La Oliva.
   - Nórdicos por cuota: Mogán 42 %, San Bartolomé de Tirajana 33 % y Arona 19 %.
   - Italia: La Oliva, Guía de Isora y Arona. Irlanda: Tías, Teguise y Yaiza.
   - Mes pico, en los últimos 12 meses: Italia y Francia en agosto, Península y Canarias en agosto, nórdicos en febrero, Países Bajos y Bélgica en enero, Irlanda en octubre.
5. Valores de prueba intactos: peso local de febrero de 2026 **76,8 %** (680.020 visitantes al día), top 5 de presión (Antigua 262,8, San Bartolomé de Tirajana 232,5, Mogán 232,1, Santiago del Teide 191,1, Yaiza 187,0) y **5.848** viviendas "Posible vacía". Frente a la copia de seguridad, ninguna otra columna cambia, y los totales de los 5.110 pares isla-día son idénticos.
6. Filas y tamaño, en la tabla de arriba. Ninguna tabla nueva supera los 50 MB.

## Observaciones
- **Carnaval 2025:** el catálogo (28/02 al 05/03) cuadra con el pico de Santa Cruz de Tenerife (01/03/2025). Las Palmas de Gran Canaria tiene su pico en otras fechas (09/03/2025, y del 20 al 24/02 en 2026). El catálogo solo recoge las de Santa Cruz.
- **Nórdicos:** en julio bajan a una quinta parte de su pico (no a casi cero).
- **Frases de "se concentran en":** conviene calcularlas por **volumen**, no por cuota, porque la cuota premia a municipios pequeños (por ejemplo, Fasnia sale tercero en Países Bajos con un 4,3 %).
- **Hueco frente a su dashboard:** tienen rankings de canarios por isla y por municipio de residencia. Ninguna tabla los cubre; se puede añadir `bbdo_origen_canario_mensual` si hace falta.
- Movilidad queda fuera, como indicaba el plan.
