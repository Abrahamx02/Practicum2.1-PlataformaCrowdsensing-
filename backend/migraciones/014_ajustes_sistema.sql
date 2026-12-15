-- Ajustes que el administrador cambia desde el panel (version 6.4). Una fila por ajuste cambiado; si no hay fila, vale lo de
-- configuracion.json. Borrar una fila devuelve ese ajuste a su valor por defecto. Lista de ajustes permitidos: backend/ajustes.py
CREATE TABLE IF NOT EXISTS ajustes_sistema (
    clave       TEXT PRIMARY KEY CHECK (clave ~ '^[a-z_]+(\.[a-z_]+)*$'),
    valor       JSONB NOT NULL,
    usuario_id  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    cambiado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
