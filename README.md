# Presencia Canarias (demo)

Demo de CARTO + deck.gl para la presencia de visitantes en Canarias por municipio. **Todos los datos de presencia son sintéticos.**

- `app/`: la aplicación (React + Vite + deck.gl + `@carto/api-client`). Dos páginas: **Presencia** y **Movilidad** (pendiente).
- `data/`: cómo se generaron las tablas de demostración en BigQuery (ver `data/README.md`).

## Arrancar en local
```bash
cd app
npm install
HOME=<carpeta con el perfil de CARTO> npm run token   # crea el token público acotado y escribe .env
npm run dev                                            # http://localhost:5175
```
El token solo autoriza las consultas de `app/src/data/sql.json`, con las APIs `sql,maps` y los orígenes `localhost:5175` y `ferlinren.github.io`. Si cambia una consulta, hay que volver a crear el token.

## Publicar
`npm run build` y copiar `app/dist/` a la rama `gh-pages` (desde un `git worktree` aparte, nunca desde esta carpeta).
