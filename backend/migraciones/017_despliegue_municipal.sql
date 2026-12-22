-- 6.7: la plataforma ya es la del Municipio. Desaparece el ajuste "etapa" (pocas personas / toda la ciudad): queda un solo
-- juego de umbrales, el de la ciudad. Los umbrales que el administrador cambio a mano se conservan.
DELETE FROM ajustes_sistema WHERE clave = 'etapa';

-- El area atendida son las parroquias (zonas), no el rectangulo del piloto. Los reportes que se descartaron solo por estar
-- "fuera de la zona" y que si caen en una parroquia quedan sin calcular: el servidor los vuelve a evaluar al encender.
-- No toca los que una persona del equipo decidio a mano.
UPDATE reportes SET estado_calidad = NULL
 WHERE NOT revisado AND zona_id IS NOT NULL AND motivo_calidad LIKE '%fuera de la zona%';
