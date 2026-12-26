/**
 * The staff commands card in Spanish (owner, 27.12: for the co-founder). /setup commands posts it
 * after the English and Russian ones — keep the three in step, group by group
 * (tests/takeOver.test.js checks the shape). Staff only: clients see English.
 */

export const STAFF_COMMANDS_ES = [
  ['🧭 Los dos caminos de un pedido', [
    ['Lo construyes tú', '1) en el ticket: `/take price:€…` (funciona aunque el cliente no haya terminado el formulario) → 2) el cliente paga (`/paylink` le da un botón Pay) → 3) pulsa **Confirm Payment**, está en el mismo ticket → 4) build entregada: **Mark as Complete**, también en el ticket → 5) el bot pide la reseña a los clientes (canal de reseñas + Trustpilot). Sin canal de presupuestos.'],
    ['Presupuestos de builders', 'El cliente pulsa Submit order → se abre un canal de presupuestos → el cliente acepta uno → Confirm Payment y Mark as Complete están en ese canal.'],
  ]],
  ['🧱 Llevar un pedido', [
    ['/take price:', 'Quedarte el pedido (o dárselo a un builder) sin esperar presupuestos. Funciona con el formulario a medias. Más opciones: deadline, note, builder, payment_link, payment_amount, payer.'],
    ['/paylink link: amount:', 'Botón "Pay" con el enlace de la factura en el ticket, p. ej. la segunda mitad de un pago 50/50.'],
    ['/invite user:', 'Añadir a otra persona al ticket (un socio del cliente). Cuenta como cliente: usa sus botones y deja su propia reseña.'],
    ['Botones "For the manager"', 'Confirm Payment y Mark as Complete en un ticket que has cogido. El cliente los ve, pero no puede usarlos.'],
  ]],
  ['🔒 Cerrar y reabrir', [
    ['Close ticket (botón)', 'El canal queda en solo lectura y se borra en 48 horas. El cliente recibe la transcripción.'],
    ['Keep archived (botón)', 'Debajo del aviso de cierre: conservar el canal para siempre.'],
    ['/archive', 'Cerrar el ticket y guardar su canal en el archivo: no se borra.'],
    ['/reopen', 'Deshacer Close ticket: vuelve a la fase en la que estaba, no se borra y el cliente puede escribir.'],
  ]],
  ['⭐ Reseñas', [
    ['Después de Mark as Complete', 'Cada cliente recibe 2 mensajes (canal de reseñas + Trustpilot) y durante 2 días puede publicar UN mensaje en el canal de reseñas. Después el bot le quita el permiso.'],
    ['/askreview', 'En el ticket de un pedido terminado: enviar otra vez esos 2 mensajes y dar 2 días más.'],
    ['/reviewpermission user: allow:', '`true`: un mensaje más en el canal de reseñas (p. ej. borró una reseña con un error); luego se quita el permiso. `false`: quitarlo ahora.'],
  ]],
  ['📊 Consultar', [
    ['/orders [status:]', 'Tickets abiertos del servidor, primero los atrasados.'],
    ['/stats [days:]', 'Pedidos, conversión, precios y reseñas de un periodo.'],
    ['/rules', 'Las reglas del servidor; solo tú ves la respuesta. Puede usarlo cualquiera.'],
  ]],
  ['🃏 Tarjetas del servidor (admins)', [
    ['/setup panel', 'Publicar el panel de tickets o actualizarlo.'],
    ['/setup info · rules · notifications', 'Tarjeta Welcome, reglas y roles de avisos.'],
    ['/setup commands', 'Estas tarjetas (inglés, ruso y español).'],
    ['/setup links', 'Enlaces Terms / Privacy / Trustpilot y el banner del panel.'],
  ]],
  ['⚙️ Configuración (admins, rara vez)', [
    ['/setup view', 'Todo lo que está configurado ahora.'],
    ['/setup notify [who:]', 'A quién avisar cuando un cliente envía un pedido o abre soporte / una solicitud. Vacío = apagado.'],
    ['/setup client_roles', 'Roles Client / Notable / VIP tras pedidos pagados.'],
    ['/setup manager_role · freelancer_role', 'Quién es manager / builder (hasta 5 roles).'],
    ['/setup active_orders · help_category · applications_category · quotes · archived', 'Categorías de los canales de tickets.'],
    ['/setup reviews · log_channel', 'Canal de reseñas; registro del staff (una línea por evento).'],
    ['/setup site_channel', 'Canal donde publica la web (portfolio, premade, free, anuncios).'],
    ['/setup staff_channels · showcase_reactions · color', 'Canales del staff, reacciones en los posts de la web, color.'],
  ]],
];

/** Title and footer of the Spanish card. */
export const STAFF_COMMANDS_ES_CARD = {
  head: '# 🛠️ Comandos del bot para el staff\nEscribe `/` en un canal y elige el comando. Solo funcionan para managers; a los demás el bot les dirá que no.',
  foot: '-# Usa los comandos de pedidos dentro del ticket de ese pedido (o en su canal de presupuestos).',
  groups: STAFF_COMMANDS_ES,
};
