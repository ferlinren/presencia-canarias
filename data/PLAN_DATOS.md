# Datos v2 de "Presencia Canarias": análisis previo (15/12/2026)

> **Estado:** resuelto el 15/12/2026. Se aprobó la opción A y las tablas están creadas y verificadas. Ver `README.md` y `verify_output.txt`. Este documento queda como registro del análisis.

Antes de crear las tablas se ha revisado el estado real de los datos frente a `prompt-datos-sinteticos-presencia-canarias.md` (en ~/Downloads).

## Entorno
- CLI CARTO v0.7.1 con un HOME aislado en `~/.carto_homes/csteam` (perfil `cs`, org CS team `ac_p28l72nt`). El token caduca el 16/12/2026 a las 11:01.
- Uso: `export HOME=~/.carto_homes/csteam; carto sql query carto_dw "..." --json`.
- Si el SQL empieza por `--`, `carto sql job` falla: quita los comentarios y usa `--file`.
- Dataset `carto-dw-ac-p28l72nt.shared` (US).

## Hallazgos

1. **La cuota de mercado es casi plana dentro de cada isla.** El reparto por mercado se generó por isla, así que todos los municipios "normales" de una isla tienen la misma composición. Solo las capitales y los de sol y playa se separan algo. En febrero de 2026, por ejemplo, 17 de los 21 municipios de Gran Canaria tienen Reino Unido 14 %, Alemania 14 % y nórdicos 29 %. Lanzarote: Yaiza, Teguise y Tías están en el 43 % británico. La Gomera: todos sus municipios están en el 36 % alemán.
   Esto deja sin historia el mapa de "Cuota", el modo "Comparar 2 mercados" y la frase "{municipio} depende en un X % de {mercado}, frente al Y % de media en {isla}".
   **Pendiente de decisión** (ver más abajo).
2. **En volumen, los patrones sí están.**
   - Reino Unido: Adeje 24.028 y Arona 21.835 al día en febrero de 2026, y estable todo el año.
   - Alemania: San Bartolomé de Tirajana y Pájara a la cabeza, más fuerte en invierno.
   - Nórdicos: San Bartolomé de Tirajana 42.794 y Mogán 18.062, con un pico de diciembre a marzo. En julio bajan a ~25.000, un 20 % del pico (no a "casi cero").
3. **Carnaval de 2025:** el pico de Santa Cruz de Tenerife va del 28/02 al 05/03, que cuadra con el catálogo. El de Las Palmas de Gran Canaria cae en otras fechas: del 07/03 al 11/03 de 2025 y del 20/02 al 24/02 de 2026. El catálogo usa las fechas de Santa Cruz.
4. **Geometría:** `bbdo_presencia_mensual` ocupa 179 MB porque repite el polígono completo en cada fila. Copiarlo en `bbdo_presencia_mercado_mensual` (unas 27.000 filas) superaría los 2 GB. Propuesta: no poner `geom` en las tablas de mercado y que la app cargue la geometría una sola vez desde `bbdo_municipios`, cruzando por `cod_ine`. Alternativa: `ST_SIMPLIFY(geom, 50)`.
5. **Hueco frente a su dashboard:** tienen los rankings de "canarios por isla de residencia" y "por municipio de residencia", y el plan de datos no los cubre. Se podría añadir `bbdo_origen_canario_mensual` (isla destino × mes × isla o municipio de residencia, cuadrando con `canarias_medios`).

## Decisión pendiente sobre el punto 1

- **Opción A (recomendada).** Repartir de nuevo Reino Unido, Alemania, nórdicos y resto internacional entre los municipios de cada isla, día a día, con IPF (ajuste proporcional iterativo). Así se conservan a la vez dos márgenes:
  - los `turistas_internacionales` de cada municipio y día;
  - el total de cada mercado en la isla y día.

  No cambia ningún valor de prueba: peso local, presión, población presente, % internacional, variación interanual por isla, horaria, vivienda y la variación de la campaña Alemania en Fuerteventura y Gran Canaria. Sí cambian las columnas por mercado de `bbdo_presencia_diaria` y `mercado_principal` en la mensual, que hay que recalcular. Va en contra de la regla del prompt ("no modifiques las tablas existentes"), así que necesita el visto bueno.

  Pesos de partida:
  - Reino Unido: Adeje, Arona y Lanzarote;
  - Alemania: Pájara, La Oliva, el sur de Gran Canaria y La Palma;
  - nórdicos: Mogán y San Bartolomé de Tirajana;
  - en los municipios residenciales o rurales, la composición se mueve hacia la media de su isla.
- **Opción B.** No tocar nada. Solo variarán por municipio los 8 mercados nuevos que salen de "resto internacional".
