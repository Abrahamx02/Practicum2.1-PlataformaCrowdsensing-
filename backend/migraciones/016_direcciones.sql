-- 6.6: direccion aproximada (calle y barrio, desde OpenStreetMap) y una referencia escrita por quien reporta
-- ("frente a la escuela", "junto a la parada"), para que el Municipio ubique el problema sin leer coordenadas.
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS direccion text;      -- NULL = aun no se consulto; '' = alli no hay calle conocida
ALTER TABLE reportes ADD COLUMN IF NOT EXISTS referencia text;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reportes_direccion_largo') THEN
    ALTER TABLE reportes ADD CONSTRAINT reportes_direccion_largo CHECK (char_length(direccion) <= 200);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reportes_referencia_largo') THEN
    ALTER TABLE reportes ADD CONSTRAINT reportes_referencia_largo CHECK (char_length(referencia) <= 140);
  END IF;
END $$;

-- lo que ya se pregunto a Nominatim, por punto redondeado a unos 11 m (sus reglas piden guardar las respuestas)
CREATE TABLE IF NOT EXISTS direcciones_cache (
  clave      text PRIMARY KEY,
  direccion  text,
  creado_en  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reportes_sin_direccion ON reportes (id) WHERE direccion IS NULL;
