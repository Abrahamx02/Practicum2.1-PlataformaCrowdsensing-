-- Recuperacion del administrador (version 6.2). Solo puede usarla quien tiene acceso a la base de datos: escribe una fila
-- con el usuario y una clave temporal, y el servidor la aplica al siguiente intento de ingreso (o al encender). Despues de
-- aplicarla, la clave en texto se borra de esta tabla; si nadie la usa en 24 h, se borra igual. Guia: docs/guias/RECUPERAR_ADMIN.md
CREATE TABLE IF NOT EXISTS recuperaciones_admin (
    id             SERIAL PRIMARY KEY,
    creada_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
    usuario        TEXT NOT NULL,
    clave_temporal TEXT,
    aplicada_en    TIMESTAMPTZ,
    resultado      TEXT
);
CREATE INDEX IF NOT EXISTS idx_recuperaciones_pendientes ON recuperaciones_admin (usuario) WHERE aplicada_en IS NULL;
