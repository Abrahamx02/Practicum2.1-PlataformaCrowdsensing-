-- Llave secreta de cada celular (solo se guarda su huella) para que el codigo visible del participante no sirva de contrasena.
CREATE TABLE IF NOT EXISTS participantes_tokens (
    participante_id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- El indice (participante, fecha) de la migracion 007 nunca se creo: tenia el mismo nombre que el de la 003 y "IF NOT EXISTS" lo omitio.
-- Se crea ahora con otro nombre (sirve para el calculo de "reporte anterior" y "rafaga").
CREATE INDEX IF NOT EXISTS idx_reportes_participante_fecha ON reportes (participante_id, fecha_dispositivo);
