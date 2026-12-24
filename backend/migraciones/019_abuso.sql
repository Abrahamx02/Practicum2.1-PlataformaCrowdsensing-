-- 6.9: reportes falsos y bloqueo de cuentas.

-- De que conexion llego cada reporte, sin guardar la IP: es una huella con llave que no se puede revertir y que se borra a los
-- pocos dias (confianza.red_dias). Sirve para que una sola persona no se haga pasar por muchos vecinos.
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS red TEXT;
-- llego en medio de muchos celulares nuevos en la misma conexion: lo mira una persona antes de darlo por bueno
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS red_dudosa BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_reportes_red ON reportes (red, recibido_en) WHERE red IS NOT NULL;

-- Las claves malas se cuentan por cuenta Y por conexion: quien adivina desde afuera se frena solo a si mismo, no deja sin
-- entrar al dueño de la cuenta. (usuarios.intentos_fallidos y bloqueado_hasta quedan solo por si se vuelve a la 6.8.)
CREATE TABLE IF NOT EXISTS intentos_acceso (
    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    red        TEXT NOT NULL,
    fallos     INTEGER NOT NULL DEFAULT 0,          -- desde la ultima vez que entro o que se freno
    en_la_hora INTEGER NOT NULL DEFAULT 0,          -- en la hora que empezo en "desde"
    desde      TIMESTAMPTZ NOT NULL DEFAULT now(),
    hasta      TIMESTAMPTZ,
    PRIMARY KEY (usuario_id, red)
);
