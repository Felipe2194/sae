# Envío de mails desde la cuenta institucional (Microsoft 365)

El módulo **Mails** de SAE manda un mail individual a cada alumno desde la casilla
`sae@frvm.utn.edu.ar`, usando Microsoft Graph. Hasta que esto esté configurado funciona en
**modo prueba**: arma y registra cada mail, pero no envía nada.

## Qué hay que pedirle a sistemas de la facultad

Lo tiene que hacer alguien con permisos de administrador en el tenant de Microsoft 365 de la
facultad (Entra ID).

1. **Registrar una aplicación** en Entra ID → *App registrations* → *New registration*.
   - Nombre: `SAE - envío de mails`.
   - Tipo de cuenta: *solo este directorio* (single tenant).
   - No hace falta URI de redirección.
2. **Darle el permiso de aplicación `Mail.Send`** de Microsoft Graph:
   *API permissions* → *Add a permission* → *Microsoft Graph* → *Application permissions* →
   `Mail.Send`. Después, **Grant admin consent**.
   - Es el único permiso que necesita: no lee ni modifica la casilla, solo envía.
3. **Limitar la app a una sola casilla.** Sin esto, `Mail.Send` como aplicación permite enviar
   desde cualquier casilla del tenant. Se hace con una *Application Access Policy* de Exchange
   Online (PowerShell, módulo ExchangeOnlineManagement):

   ```powershell
   # Grupo de seguridad con habilitación de correo que contiene solo a sae@
   New-DistributionGroup -Name "SAE app mails" -Type Security -Members sae@frvm.utn.edu.ar
   New-ApplicationAccessPolicy -AppId <ID de la aplicación> `
     -PolicyScopeGroupId "SAE app mails" -AccessRight RestrictAccess `
     -Description "La app de SAE solo envía desde sae@"
   Test-ApplicationAccessPolicy -Identity sae@frvm.utn.edu.ar -AppId <ID de la aplicación>
   ```

   (Si el tenant ya usa *RBAC for Applications* de Exchange, se puede hacer con un *management
   scope* en lugar de la policy.)
4. **Crear un secreto** (*Certificates & secrets* → *New client secret*) y pasarnos por un canal
   seguro (no por mail ni chat):
   - el **ID del directorio** (tenant ID),
   - el **ID de la aplicación** (client ID),
   - el **valor del secreto** y su fecha de vencimiento (hay que renovarlo antes).
5. **Revisar SPF, DKIM y DMARC** del dominio `frvm.utn.edu.ar`. Es lo que más influye en que
   los mails no lleguen como spam.

## Variables de entorno

| Variable | Qué es |
| --- | --- |
| `MAIL_PROVEEDOR` | `prueba` (por defecto, no envía), `graph` o `smtp`. |
| `MAIL_REMITENTE` | Casilla que envía: `sae@frvm.utn.edu.ar`. |
| `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` | Los tres datos del punto 4. |
| `MAIL_POR_MINUTO` | Máximo de mails por minuto (por defecto 20; Exchange admite 30). |
| `MAIL_DESVIAR_A` | Opcional: manda **todo** a esta dirección (para probar el envío real en una preview sin escribirle a alumnos). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Solo si se usa `smtp` como respaldo. |
| `CRON_SECRET` | Secreto de `/api/cron/mails` (ver abajo). |

Orden recomendado para activarlo:

1. En la preview, `MAIL_PROVEEDOR=graph` + `MAIL_DESVIAR_A=<tu mail>`, y mandar una tanda chica:
   tiene que llegar todo a tu casilla, con el destinatario real en el asunto.
2. Sacar `MAIL_DESVIAR_A` y mandarte una prueba desde el editor de plantillas.
3. Recién ahí, configurarlo en producción.

## Cómo avanza la cola

Cada mail queda en la tabla `mail_envio` como `pendiente` y sale de a uno, respetando
`MAIL_POR_MINUTO`. Si Microsoft responde con un error temporal (límite, caída), se reintenta
con espera creciente (1, 2, 4, 8… minutos, hasta 5 intentos). Un error definitivo (casilla
inexistente) lo marca como `fallido` y se puede reintentar a mano desde el Registro.

La cola la empujan:

- la propia pantalla de Mails mientras haya pendientes (cada 20 s),
- cada acción que encola, apenas responde,
- un cron que llame a `GET /api/cron/mails` con `Authorization: Bearer $CRON_SECRET`.

En Vercel, el plan Hobby solo permite crons diarios: si las tandas grandes tienen que avanzar
con la pantalla cerrada, hace falta el plan Pro (cron cada minuto) o un cron externo. En
servidores propios alcanza con el cron del sistema:

```
* * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<dominio>/api/cron/mails
```
