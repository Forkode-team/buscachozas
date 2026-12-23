-- Compatible con versiones anteriores. Aplicar antes de desplegar la app.
ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS fecha_publicacion text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS evidencia_deposito text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS condiciones_ocupacion text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS maps_url text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS revision_estado text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS revision_motivo text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS revision_fecha text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS revision_fallos integer NOT NULL DEFAULT 0;
