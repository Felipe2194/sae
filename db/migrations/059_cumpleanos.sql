-- Cumpleaños de cada integrante, para que /hoy salude el día que corresponde
-- ("¡Feliz cumpleaños!" a quien cumple y un aviso al resto del equipo).
-- Solo día y mes: el año no hace falta y es un dato que no todos quieren dar.
-- Cada quien lo carga (o lo borra) desde /perfil; es opcional.

alter table usuario
  add column cumple_dia smallint,
  add column cumple_mes smallint,
  add constraint usuario_cumple_valido check (
    (cumple_dia is null and cumple_mes is null)
    or (
      cumple_mes between 1 and 12
      and cumple_dia between 1 and
        case when cumple_mes = 2 then 29
             when cumple_mes in (4, 6, 9, 11) then 30
             else 31 end
    )
  );

grant update (cumple_dia, cumple_mes) on usuario to sae_app;
