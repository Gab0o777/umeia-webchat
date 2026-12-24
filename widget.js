/**
 * Umeia webchat widget — floating chat bubble embeddable on any website.
 *
 * Embed with:
 *   <script src="https://webchat.umeia.io/widget.js" data-tenant="TENANT_SLUG" async></script>
 *
 * Optional data-attributes on the same <script> tag:
 *   data-api-base     umeiacore base URL (default: https://umeia.space)
 *   data-color        accent color, any valid CSS color (default: #6c3ce0)
 *   data-position     "bottom-right" | "bottom-left" (default: bottom-right)
 *   data-title        header name (default: "Umeia Team")
 *   data-subtitle     small line under the header name (default: "En línea")
 *   data-greeting     bold greeting line in the header (default: "¡Hola! 👋")
 *   data-description  line under the greeting (default: "¿En qué te puedo ayudar hoy?")
 *   data-bubble-icon  "logo" (Umeia mark, default) | "chat" (plain speech-bubble
 *                     glyph — for tenants that don't want Umeia's own branding
 *                     showing in a widget embedded on their site)
 *   data-qr-title     label above the opening quick-reply buttons
 *                     (default: "Preguntas frecuentes")
 *   data-quick-replies JSON array of {icon, label}, replacing the default
 *                     Umeia-sales-pitch buttons. `icon` is one of the keys in
 *                     QR_ICONS below (falls back to "chat" if unknown/omitted).
 *                     Clicking a button sends its `label` as if the visitor
 *                     had typed it — e.g. for a tenant whose menu.json root
 *                     node has its own options, setting `label` to match one
 *                     of those option labels exactly routes straight into it
 *                     (see core/menu/navigator.py _match_option_single).
 *   data-demo-label   label for the floating pill the quick-replies card
 *                     collapses into on scroll (default: "Agendar demo")
 *   data-demo-icon    icon key for that pill (default: "calendar")
 *   data-demo-reply   message sent when that pill is clicked
 *                     (default: same text as data-demo-label)
 *   data-greet-bubble  text for the small callout that floats above the
 *                     closed launcher button on page load, inviting
 *                     first-time visitors to open the chat (default:
 *                     "¿En qué podemos ayudarte?"). Only shown to visitors
 *                     with no conversation yet — set to "" to disable it.
 *   data-hide-first-reply  "true" to silently send the "hola" auto-greet
 *                     (still needed so the tenant's menu sets its server-side
 *                     state to "root") without showing its reply anywhere —
 *                     neither a message bubble nor in the header. Pairs with
 *                     data-greeting/data-quick-replies set to a short static
 *                     line + the same options as the tenant's menu root, so
 *                     the panel reads as one clean screen instead of
 *                     restating the whole welcome text. Default: unset
 *                     (existing behavior — the reply shows as a bubble).
 *   data-voice-agent-id  ElevenLabs (ElevenAgents) agent id. When set, the
 *                     greet bubble is replaced by a voice card above the
 *                     launcher ("¿Tenés dudas? Hablá con …" + "Hablar ahora"
 *                     + a chat button) that starts a live voice call with
 *                     that agent. The ElevenLabs SDK is only downloaded when
 *                     the visitor actually presses "Hablar ahora". Default:
 *                     unset (no voice, widget unchanged).
 *   data-voice-name   the voice agent's display name (default: "Catalina")
 *   data-voice-cta    the card's invitation line (default:
 *                     "¿Tenés dudas? Hablá con {data-voice-name}")
 *
 *   data-mode        "page" mounts the chat as the whole page (no launcher,
 *                     no close button, no FAQ card) — for a standalone
 *                     chat page like webchat.umeia.io/faaeduca.
 *   data-theme       "whatsapp" gives the chat a familiar messaging-app look
 *                     (green header, beige wallpaper, time inside bubbles,
 *                     reply buttons under the message) — for visitors who
 *                     arrive from a WhatsApp conversation.
 *   data-avatar      image URL for the bot's avatar (default: Umeia mark)
 *   data-message-avatar  "true" shows the avatar beside bot messages (whatsapp theme)
 *   data-greeting-image  image URL shown on top of the bot's first message
 *   data-hide-team   "true" hides the three team photos in the header
 *   data-agent-replies "true" polls GET {api-base}/webhook/webchat/updates
 *                     for messages a human agent writes from the CRM, and
 *                     shows them in the chat (captioned data-agent-title,
 *                     default "Equipo").
 *
 * Bot replies may carry `options` (the menu's current choices); they render
 * as buttons under the last message and send their label when clicked.
 *
 * URL query parameter (not a script attribute — this varies per visit, e.g.
 * per link shared from another channel, not per embed):
 *   ?umeia_send=TEXT  On load, opens the panel and sends TEXT to the bot as
 *                     if the visitor had typed it (same "hola" handshake
 *                     first, if needed, as a real visitor gets — see
 *                     maybeGreet). Lets another channel (e.g. a WhatsApp
 *                     menu option "Abrir webchat") deep-link straight into a
 *                     specific flow instead of dropping the visitor on the
 *                     opening quick-replies, e.g.
 *                     https://webchat.umeia.io/adultos2000?umeia_send=Quiero%20inscribirme
 *
 *   ?t=TOKEN          Personal link sent from another channel (e.g. the
 *                     WhatsApp welcome message). A new token starts a new
 *                     conversation tied to that contact; the token is sent
 *                     with every message and removed from the address bar.
 *                     Also opens the chat on load, so an embedded widget
 *                     picks up the conversation right away.
 *   ?utm_*            Campaign parameters, recorded on the conversation.
 *
 * JS API (for the host page): window.umeiaWidget.open(text?) opens the panel
 * and, with `text`, sends it as the visitor's message — same as ?umeia_send
 * but without a reload, e.g. for a "Agendá una demo" button.
 *
 * Talks to umeiacore's webchat channel: POST {api-base}/webhook/webchat/message
 * (see core/webhook/webchat.py). No build step, no dependencies.
 */
(function () {
  "use strict";

  var scriptTag = document.currentScript;
  if (!scriptTag) return;

  var TENANT_ID = scriptTag.getAttribute("data-tenant");
  if (!TENANT_ID) {
    console.error("[umeia-widget] Missing required data-tenant attribute.");
    return;
  }

  var API_BASE = (scriptTag.getAttribute("data-api-base") || "https://umeia.space").replace(/\/$/, "");
  var ACCENT_COLOR = scriptTag.getAttribute("data-color") || "#6c3ce0";
  var POSITION = scriptTag.getAttribute("data-position") === "bottom-left" ? "left" : "right";
  var TITLE = scriptTag.getAttribute("data-title") || "Umeia Team";
  var SUBTITLE = scriptTag.getAttribute("data-subtitle") || "En línea";
  var GREETING = scriptTag.getAttribute("data-greeting") || "¡Hola! 👋";
  // Distinguishing "attribute not set" (null, use the default) from
  // "attribute set to empty" (deliberately no sub-line at all — e.g. a
  // tenant whose greeting is a full sentence on its own, no follow-up
  // question needed) — a plain `|| default` can't tell those apart since
  // "" is falsy too.
  var descriptionAttr = scriptTag.getAttribute("data-description");
  var DESCRIPTION = descriptionAttr !== null ? descriptionAttr : "¿En qué te puedo ayudar hoy?";
  var BUBBLE_ICON = scriptTag.getAttribute("data-bubble-icon") || "logo";
  var QR_TITLE = scriptTag.getAttribute("data-qr-title") || "Preguntas frecuentes";
  var DEMO_LABEL = scriptTag.getAttribute("data-demo-label") || "Agendar demo";
  var DEMO_REPLY = scriptTag.getAttribute("data-demo-reply") || DEMO_LABEL;
  var DEMO_ICON = scriptTag.getAttribute("data-demo-icon") || "calendar";
  // Same null-vs-empty distinction as DESCRIPTION above — "" deliberately
  // disables the greet bubble rather than falling back to the default text.
  var greetBubbleAttr = scriptTag.getAttribute("data-greet-bubble");
  var GREET_BUBBLE = greetBubbleAttr !== null ? greetBubbleAttr : "¿En qué podemos ayudarte?";
  // Mobile collapses into this generic pill instead of the demo one — see
  // collapseQuickReplies — since tapping it opens the quick-replies sheet
  // rather than sending DEMO_REPLY straight away.
  var QR_MOBILE_LABEL = "Acciones rápidas";
  var HIDE_FIRST_REPLY = scriptTag.getAttribute("data-hide-first-reply") === "true";
  var VOICE_AGENT_ID = scriptTag.getAttribute("data-voice-agent-id");
  var VOICE_NAME = scriptTag.getAttribute("data-voice-name") || "Catalina";
  var VOICE_CTA = scriptTag.getAttribute("data-voice-cta") || "¿Tenés dudas? Hablá con " + VOICE_NAME;
  var PAGE_MODE = scriptTag.getAttribute("data-mode") === "page";
  var WA_THEME = scriptTag.getAttribute("data-theme") === "whatsapp";
  var AVATAR_URL = scriptTag.getAttribute("data-avatar");
  var GREETING_IMAGE = scriptTag.getAttribute("data-greeting-image");
  var MESSAGE_AVATAR = WA_THEME && scriptTag.getAttribute("data-message-avatar") === "true";
  var HIDE_TEAM = scriptTag.getAttribute("data-hide-team") === "true";
  var AGENT_REPLIES = scriptTag.getAttribute("data-agent-replies") === "true";
  var AGENT_TITLE = scriptTag.getAttribute("data-agent-title") || "Equipo";
  // Pinned (not @latest) so an SDK release can't change call behavior under
  // a live site without a widget deploy. IIFE build exposes
  // window.ElevenLabsClient — no module loader needed in this plain script.
  var ELEVENLABS_SDK_URL = "https://cdn.jsdelivr.net/npm/@elevenlabs/client@1.29.0/dist/lib.iife.min.js";
  // The voice card takes the greet bubble's place above the launcher — two
  // floating callouts stacked on top of each other would just be noise.
  if (VOICE_AGENT_ID) GREET_BUBBLE = "";

  // Umeia "U" mark (from umeia-projects/umeia-client-insights public/umeia-icon.png),
  // inlined so the widget stays a single dependency-free file.
  var LOGO_SRC = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAGoAaYDASIAAhEBAxEB/8QAHgAAAgICAwEBAAAAAAAAAAAAAAMBAgQJBQgKBwb/xABdEAACAQIDBQMHBQkKCAwHAAAAAQIDEQQhMQUGBxJBCFFhCRMiMnGBs3aRsbLwFBU1OFJydHXBFiMzNkJic4Kh0zdDU1dkZZWiGBkkJSY0R2ODlMLRVFZmhLTS4f/EABwBAAICAwEBAAAAAAAAAAAAAAIDAAEEBQYHCP/EAC0RAQEAAgEDBAEEAQMFAAAAAAABAhEDBCExBRIyQTMTFCJRBmFxsRUjQqHh/9oADAMBAAIRAxEAPwDYgAA+7vdrpXIgSb0Py/ETifurwm3frbc3s23hNh7No/47FT5eaXdFayfgkz4V2v8Atybs9mfZtTZWCjS2/v5Xpc1DZVOo/N4a+lSu1ou6KzlnZqzZp54vcat8eOW9NXbm+G2q+1MXJtUqd1GhhoN383SgvRjFeGuV29RmOHuVXerjt5W7GVauJ2Zwq2DChQScFtrbceapJ/lU6KlZeHPfxidIuI3aF4kcWsTOtvVvjtXayln5l13ToJdypQSivckfOkknkBmY8WM70Fuw0pNyb5m3e4JJAA6YyKAAASAAAiAAAiAAAiAAAuRPAAlK4coXtTaCUrhykpWJpNhRJtYACkQAAFxAAAFpABKVyVF9Ce1EkpXSDlfUm1kMk/tEcpKVgJSuXqfSBK5PKCVmXjoXpEWS1JVu65IJN6ByImydsiyiu6wKLsWUS0gjFdxblXcEYluUKCVUE+hdWtaxblfQOVl6MSqcbZxJ81B9Cyi+VF4xdsy5j/oud1cOpYWrGrRnOjVi7xnTk4teKaafzH27hP2zeL/CCvQhsre7FbT2bTkr7O21fF0ZLuvJ8y/qteOiPi0YX6XGRp+FgcuLDL5YmTFtW4B+VC3N38r0Nkb/AOCW5e1qnoLHxn57Ayf51uan01ulfOR3VwG0sLtfB0sZgsTSxeFrRU6dehUU6c4tZNSWT9zZ51XRu9E7fOvE+7dmvth77dm7adDD4HE1Nt7pyl/ynYOLqPzbi3nKlJ/wc89UmnZXTyNZzdDr+WFDcG7wD5/wU46bqcfdzqG8O6uPjiKTtHE4WdlWwlW2dOpHVPLJ3adnZvM+gNNamosyxuqVrVAAAKx77Pp16pae86r9ujtkYXs2box2RsKpRxO/m1qclgqMs/uGnZr7oqLvX8ldXrkmfcuM/FbZHBPhptzfLbc0sHs2g5xpJ2lXqNWhTj/OlKyXjmaBeLHE3bfGPiBtje7eHEPEbS2lWdWVvVhHSEI/zYxSivBDMMPdUcJvBt7aW9W2cZtfa+Nr7R2njKjrYjFYmfPUqTercurOPSsgSsBsMcdaLtAAAxQAAIgAAC0gAALQABdaEUoBcC9K2oBcC9JsLQAAigAAXFwAABCAEpXJSsRSoFwWpek2rFXYxKwAHIgAALTQLQ1BK6RdKwci0gCVyUrNBohK4xRIWoxaEiQJWJtcErkpWYWhJUX0VyVF9YloFyx67Kxi+isW5XbMsWSui9DkRGOWlxkYvon7iYxyQ2krRGSC0qovrde0uovorllqXWoQoiMe9WJ5U1boW6l/N9Sa2ZI/d8DOOO83Z437w28+7VeTjFqOMwEpNUsZRv6VOdulm7S6PTPJ7s+DXF/d/jjuBs7ezdzEedweKjapRk15zDVUlzUppaSi/nTTWTuaEpU1OPK3k8nbWzOxXYb7SFfs9cVqGD2liuTc3b9WGH2jTnL0MNUvaniL9FFvPwbNZ1vTe+e/EvPHttuaArTqQq04ThJShKKcZLO8ejv1A527l0Q1b+Vr46z2lvPsbhds2u/uPZ1OO0tpqEr89ea/eoP82L5v/ENdyXKrWs1k/afsuM/EHE8VuK+9W92Kk3Pa20a2JhFu/JTc2qcF4Rgor3H402HFj7YCgAAyAgAAuIAAAkAABEBdaAtACiqAACBAABEAABaAAAuQWgAAFFpSuHKQXLVUJWJAlK6QUgREkErAWuAAAsQLpXItexdKwUndE2sRa7C12XUXbS4aBKxKV5IvGKtoSoroXIueUqJPKGnvLqK6hQWkcpeKsSootyroEORCVy3KTCKvmM5VfvLkF5UURijkDissrD+VF6HIiCshkVdIIxVi6iugwcgUS3KupKj4XLqPgFIKISS0LkKKuNUE+lw5BFpXditWiqkXHLLPPQyY013Eyhy3cVZks35Hrs29+T341VuLnATCYTaNeVfbm7dT714uc5XlUglejN+2Fo+2EgNfnY17R9Ls3b7bexe0KU8Tsjauz1SnQi9a8KkXTl7oyqr+sBy/UdJ/3bpi2d3ULqnnnnnqWBJpWas1k/aAWM7MWgAAZFAAAJAAEpXJECVyUrAlYkJVAABAgAAiAAAuLgAACEAAlK5EQTEGrFi9KoeiALXC1mg5ApSukSlYALXASlcErkpWLncQ5Q5SVqXDkRCVi9rpFUrjFEJFUrDIxt7yUrEkiC1yyVg6F4dAzZB5vqXUQSuW095ehhKxaCvcFEYlYKRc8iMS0YXZMU3oWjCTaChgcLNDIwuTyNMuou2YS5Al07i6iCg2shsKbsHIJCiXULlo03mWUGhsiRRQsNUcgUXcaoNoh0iFHJF1EsoNJXL8oetQTidq0Lxh6Mp56RA5DE2got6aAYfLxbz2VlO75va2XdkQS9WiDQxraAABkUAAC0BaILQkKKoAAIEAAEQAAEQAAFxcAAAQgXWiKF1oi4gAstAGRSq1LABaaSlcnlJWgJXL0sRiXtYLWBK4yRATEErE9SIlK4xK0UEY8q9pJciQExIJiFBxZal1qUWpdahDi8Sy1KxJvYuCNhqMs3oLjLIdTd7jIOeBCLuMUXzZhHUYtSzIFFl1F9SY6jOgyRaIxdshsU0swjoi8dA5BQRLJNvJXBal46k8jk+0KLvoOhF9UHVDYaDMYMKL6IlRfVDAD0KFuj5zIB0NQAyndMvL5RLV+1kB9v7QOUjSgAAZEAAXWhcRC0JAAlUAAECAAC0Vetla7yzy/tOx+yvJ29oXbuy8HtHBcP61XB4qjCvRqfd+GjzwlFSjKzqLVNHW+eckrXT1PTtwvglw23VSVv8AmvDfCia/m5cscuxuM7NEkfJr9o7/ADeVF7do4X+9B+TW7Rv+byo/ZtHC/wB6egJKwPxZj/r5/wBi08/v/Frdo3/N3V/2jhf70mPk1+0d04eVV7do4T+9PQBZAl3E/Xz/ALV7Y0BR8ml2j3/2eVP9pYX+9PwnGPsj8WOAO72G23v3uw9ibMxWIWFpV/uqhWvUabtaE5PRM9HDV9czX35aFqPZ03YSWu8MPg1C5zZ2+U003RbaV1bLT7e4kpHoNibvG3LGbL13QtSz1IauXSsOkWqlcvawJXJ5QtIhalibWJ5LWyuRIhK8kMtYFHwsWcdApBItcslYOV9BiiuVBDkY9XmlOnCC5pTlyqP5T0SOx+E8nR2isZhqVenw/qTp1YqpGX3fhlzJ53/hDrryr7vwn9LD6yPTrsCK+8mz/wBHp/VRquq58uLKSKaGl5N/tG/5vqn+0MN/eg/Jwdo1a8Pqn/n8N/em/TlXcHKu4w/3fItoM/4uLtGL/s+qf+fwv7apdeTi7RrWXD+a9u0ML/em/DlXcFrE/eciNCUfJvdo5LLcCX+0cJ/en4ni52TuLfAXdyht/fndd7F2TXxEcJDEvFUKv75JNpcsKjeaiz0SHQvyyFl2Z9hp9d46Hwawzj6vkyykHLtqAw0ueCdre+/2ysZVP1V7TGw0VyIy6cc0dNh/dPhkehcOXQvGKHLiY6DIaAorlLxirFw2Ran1LrUrCOY6EfT0uMg0R1G9AUctLF1HLS4cgomPqokvGK5VeJKivyS9Gwmo7RAdyJvSwFZeUnh8g6gSyDkcfEaAABKVxkRBdaFUrNFgg0AAFxIAAAhAAAiqXU9aPtR6eOGH+Dfdb9V4b4UTzC1lc9PfDNW4d7s/q3D/AA4mp6n8hk8P0wABirgAAIsGvfy0bt2ed1vlBD4FQ2EGvby0n4ve6vyih/8Aj1S55iNN8Y5IalYpD1I+wYlc6Lj8E3ytHQkLWLLQfFhaA9CYq+QxK2RcSKwjzJeBcCY6hwSVoBKVy6iEOQKBZKyDlLxjmiDY8/8AruG/pY/SenTd78BbO/RqX1UeYyrH/leG/pY/SenLdx/8w7O/RqX1UaHrfnA1yQABrVAAAiA6FeWRv/watgfKSh8Csd9ToV5ZH8Wvd75S0PgVx3D84LHy1C0IJU4ez9pmQjoIw38HEzIU72OzwnZkxPInqN5EiPN5jErobPJ0gUVbIZCOQQjkMjC+gzQoIwTYyMEpXREYNPMZGF5IOQS3LfPvLqK6goWkNUL2GSDkCirKxKgnqWVMlQsXIKFVaasrAWrwvBe0ANCnh8der9r+kgHq/t1A4+eXPAlakErUZEWAACDQAAXFwABKVwkQWirgolrWTC0q0irH0l7T09cNlbh9u1+rcP8ADieYar09p6e+HP8Ag/3a/VuH+HE1HUzXIZPD9EAAYgoAACLBr48tH+Lzut8oYfAqmwc18eWj/F33X+UMPgVC55iNN8VdIbBWF09Pt3j7XSOk4/BdStCUm3pcLWLx0H/SolJJaWLR1ItcslYKCTa6JjHUhK5eKtcIU8jlGRiAWuyDTyvoW5X1LJWJtdByCkYtVWxOG/pY/SenHd38A7N/Rqf1UeZGurYnDf0sfpPTbu5+Adnfo1L6iOf675wNckAAawIAAIgOhXlkHbs27vfKWh8Cud9ToV5Y/wDFu3d+UtD4Fcdw/kg8fLUbho/vUTMpx0MXDK9GJm0Y+idtjO0ZeK/KXjHNZXISsxvRDZ3NEIvlyVhsYu2ZEdBi0GyL+hCL6K42MXdZEQ0GxV2g4OJ5XcuorILWLrQZBTumMX0J5WXj6qJLMkVpwbqe5gRU0QAJJ2fFHq/t1AmXrMg42Oc+0rUsVWpYZFfYAALggAExDndSC4AHIrYWpYqtSxaiqvrw/OR6eeHX8QN2/wBXYf4cTzDVPXh+cenjhz/EDdz9XYf4cTTdV8zp4fowADDUAACC+ga+vLQ/i7bsfKCHwahsFNffloPxdt2PlDT+DUCx+UU03w0QxOxSl/Bx9g6KudNh4D9rRj1GRXXvKpWLroOiw9Cy0JtdFoxyWVwvC5N9gtC5MVbpYta/S4Wtma12RBXkhiVrBGKuroaoq+SsFrsKKFn6oxRIcctCaMjDxP8A1nD/ANLH6Uemvdv8AbO/Rqf1UeZbFq2JwuVv32P0npq3c/AOzv0en9VHP9f84Tm5ErIsVkasEWAAIlB0L8sZ+Ldu98pKHwK530OhvliVfs37vfKSh8CuP4PyQzHy1IYVXhH2GdTVooxMPHKHsRnKOR2+E7MyDoMWhEY+FxqjksrD4KJirpF0rBGOQ2EctLjIbrc0imrjoxzQQj4DErdLByCnbsLWGrQXFXkh/KFoyLR9VEkqOSLqOXeHrsbCpaAXnHwsBSnwt5NrxBK4P1n7SYnFSd3M37TawAAcVAAFmr2CEGrglYErEjJFUAAWuWqBalitrNFi10qr60faenjhx/g/3a/VuH+HE8w1fJJnp44bZ8Pd2X/q3DfDiaXqfkZPD9IAAYagAAQUBr78tAr9nXdn5QQ+BUNghr88s8r9nXdn5Q0vg1A8PlFtOFJWSHQ1F0YXhH2IyIq/Wx0+Jc8hK4xRBR8bl1HMyIOBRXUYoroCjkXirFwyQKORaEV1JirjFEJIIxV8iyir5kxhdrOxfks9blmyDlViVFXLcuhbkvbOxehsHFQTxGFt/lY/WR6Zd3vwFs/9Hp/VR5nMZHlr4XO/77H6yPTHu7+Adnfo9P6qOe9Q+UY/I5ErIsVkakuLAAESg6HeWJduzhu98pKHwKx3xOh3lifxcN3flLQ+BXH8P5IPDy1L0Irkhfu/azMjFcpi4f8Ag4mbGPMkrneYeIz8fCYxVkM5VbIiMLZXuOUchujIIRyG0o+iQoXis7DIR5VrcZIORZKxamlKVmEIc/Ww2NKzWdw5FzyuqSVhsaa6Jv2EQ9aw6MbX8Rkh0iFTXVMZGmiY0/RLxhZBaHCK1Ncqt3gPlG7QFaW6+t3b9pMSH0+3UstDiMfLlwSlcgFqg0S1YsADJFUAAFhFrhazRMSSLgACy6FwRGIzSR6d+G2XD3dlf6tw3w4nmJrq8orxPTvw4VuH+7a/1bh/hxNN1PyFH6MAAwkAABBQGv3yz34um7PyhpfBqGwI1++We/Fy3b+UNP4NUPD5RbTpQV6cfYjJjF2yEUvUX26mTTV0dVx+FfaVF3VxnKRFWsMSTHGSBRLqIKLGWsgoOCMS8YvOwWb0LQTTdyDiYxdy6i7hFX6F1HP1Q53XpZRdsw5cy6i7KyBRfc/cFpcYGNg3Ww1v8rH6T0wbu3+8Wz7/APw9P6qPNHjIt1sMmmv32OvtPS7u+rbD2ev9Hp/VRzvqU1nCOXy5ArIsVkacqLAAESg6G+WHz7OO7q795aHwK53yOh3lhfxdd2/lLQ+BXH8H5Ibh8mpyjC0IGdTjkYtBXpwyuZlOLysrHe4TtGfJ2WURqi7FOVj1FXyMiQyJjF2VxipuXcVUXfJXH0IvlzQyQcFKla97e4yIU1fMIR8Byj4DJDZByJMvGnze4Ixz0HKOWgyQcgUXZWzDll3DFHJZWLcoWjJCeRt5gOs1NW7mANitOuv8okqtft3sscLi5T7TEs9EViWGxVAAASgWWgLQCJrYJWpMSy1LnkX+iHqSlcsAzS2NiI+lH2np54fK24m7v6uw/wAKJ5ia3rw/OX0o9O3D/wDiLu9+r8P8OJpOrn84KP0AABgIAACCgNf/AJZ38XLdv5Q0/gVTYAa//LOfi47t/KKl8GqHh8otp1oeovt1Muj6yE0PURlQOtwnZetJiXXQErtDFHMaZiEr2LqJCjkNUckHrsMRVkWiTGIyCtcrQ5ELVDFqEfWQy12hsgpAMSvFAol0rNF02Rx20PRr4V/97H6T0sbAd9h7Pf8Ao9P6qPNXtL18N/Sx+lHpT3e/AWz/ANHp/VRzfqU1nGHzTVciAAaYiAAAiUHQ7ywn4u27fyko/ArnfE6H+WD/ABd92/lJR+BXMjp/y4m8fyjVHh1eEPYjMgrNCcKr04+wzIRyPQcJ2jZSdkLUYldEpWH0xsMkTBWjEbDUmCu0PpxXLmhuMHIrT1HwV5oKcVd2HKI+QyIirIalcIxGqOSC0ORTl0Lxjky3LkXjHLNXL0ZjCJqwDasclkBa9Oty6fbqTEhftf0kxOBwcfVgAi1xqRJZaEWs0SQQLRVwtdIErMuIlKzLkR0JSuNkQBa6JSs0SRCK6tUh7V9KPTtw/wD4i7vfq+h8OJ5icTrH2r6UenXh9/EPd39XYf4cTRdX84KP0AABgoAACCgOgPlmVfs47t/KKj8Gqd/joF5Zj8XLdz5RUvg1Q8PlBRp4w0V5uPsM2EV0MWh/Bw9iMymrnX8fgSyiWS0yuChdjo0x0HpChZLIuo+FiUMVPJMKQyKxihkIrMtGmWjCwWhwRir5DFFXzCMLtdByp56hQ2RCgmtC6gktLFlCyWdy3JdBaXHG7TSVXDW/ysfpPSfu9+Atn/o9P6qPNjtWPLUw39LH6T0nbvfgLZ/6PT+qjmvU5rOMPn8uRAANIxoAACLoOiPlgkn2d927/wDzLQ+BXO9x0R8sB+Lzu18pKPwK5k9N+XEzi+caqsNFeaiZ1OMeQxsOrwj7EZ0IJqzPQ8J2jaRWME7ZXH06a7iFTVlboPpR5mkPk7nYr06cbrIdCmraBTp+ja9hsY8uV7jpBiEEtFYbGKurhFXGxjnrYZIOTQSSY5U1ZZXIVKzWY5U8tbjZBxVU13F1BL+SXjCyJ5S9GyEVYqysrAMqwukBVitOsbVn7y0SErsslY8+xcfU2uFrNAtSwxUAWuBZdC4upUS9rER0C12NkVEpXL2sQlYlK5IJBdQsEYXL9C7EjDxKtOHtX0o9OnD7+Iu736vw/wAOJ5jcd60faenLh/8AxH3f/QKHw4mj6z5DfoAADXqAABBfQOgXllfxct3flFS+DVO/p0D8sqr9nTdz5Q0vg1RnH84mPlp8wyvCn+ajOhF9DDoRfLC3cjPpRd1c7DCdjkqL6jIxd8ghHPS43ld8lYdIZByNobCm7EKLtoNjF2WQZkiqg0XhBtkxi88hkI+BZsgjTfMNUGmEY5rIvGLvkhki4nkbsWVN6llF5dS6i+qsMkHHFbYg+fD361Y/Seknd1W2Fs/9Hp/VR5u9rRfnMHb/AC8PpR6Q93E1sHZ36NS+ojlfVfySMLqPLkgADRsMAAEQHRTyvqv2ed2/lJR+BXO9Z0W8r2k+zzu5lf8A6SUfgVzJ6b8uJ3F841W4WL81C3cZ9JNIxMJF+bjl0OQpQbtdHpGHiNvisqchtOi43uCg1oh6g3qh8hmloK6Q2ESIQtbIbTi7ZIbIbImMG9BsKb50FGLu8hyi76DZBKqm7j1SbiVUXzLIeo98Q5DJFVF5XGxhdERjnoOUXbJBydzZ4Y9ankgG1YNpXADKd6vTqza0veS9QXT7dSx57j4cV9qrUutQjqW7g53Sh6lo6BHQkbIqItdl0rAtAJBAvGFkmTGNveXjqGkQo9SyiT0ItcmjIxMYrOHtPTluD/Efd/8AQKHw4nmO2grKHtPTjuD/ABH3f/QKHw4mi6z5RK58AA1ygAARegdBPLK/i57uv/6ho/Bqnfs6EeWSjzdm/d/5R0fg1RvF84vGd2n3CrmhTfgjPgrGHhvUh7EZ0VdHZYTsyIvHoNWouEc0ZCVkOg53HRDY6E9RkdEHIdIqtBkehMdC8dQtCiI+shtrsFqMirsZIOBKw1K8UEVZFkrhCcZtVWrYX+np/WR6Pt3PwDs79Hp/VR5x9pxvLCL/AL+H1kejnd5W2Fs9f6PT+qjlvVvyRhdT5ciAAaBggAAiA6L+V5jzdnjd7w3kofArHeg6L+V3mv8Ag97u0+s946FvdQrGV035sT+L5Rq1wqvTh7P2s5GirRiYmGg+WnfVR/azkKeR6Vxz+MbnSyHIiCuOUcjJkMkTT0Q2l6pNNWRkU/VGyGxWmOgryREVdjoqzQ3GCRFWsOirsIq7GRiMMkRyl4qyLpWii8VdBSdzZ4Y1ZXivaBl8uQA+1bqWun26jIq5SCv9vEulY85xcNUqJe1iI6Ba7GxILXZdKwJWAuCSk3oWUe8IwskxkVbPvDSCKaZZdASuSo5l6EmyepaMV0VyYxRZKxZkjB2hH0I5W9Kx6Z+Glf7q4d7s1fy9m4eXz04nma2jHmpa2aPSV2fdoffbgZw/xt7vEbBwNX56EDR9dP5RVfQAADVqgAAItDOjHlgcKq3ZgwNZq/md4MK/VvrCojvQdN/Kv7LltDsf7aqxhzvCbRwVa3/i8n/rG8Xzi55aVcLBKEFa1kl8xnQjlpcw8EvOUoS8NTPgrna8fg+LRjmsh8YruuVpwvJGRyWY7R88JcV3FlFcocuQ2ME0rjIKIjHLMvCPgTyJF4xQejIFHTIaorusQorVDIxWrLGIxdhqirK4cqtkMUVy5jJDI4/G0lVxWApr+Xiaa/3kejXYkfN7JwcPyaMI/wC6jzxbvbN+/G/e6uz4q7xe1sLRt+dWgv2nojwMFTwtKOnLCMbexHI+r/kjA6ryyAADQteCsixWRVXEs6FeV9rRXBPc6j/KnvFBr2KhVv8ASjvq/oNeXlgcb/0H4dYJP0qm1K1a3eo0bP65m9HN82MZHD841zYaFqVPK6tl7DkKUE7XRj4eCdKCta2i8NP2GbSglmj07jx1I3GM7LKCTyVh0IJvNXIhBNXY+NNdDIkPndZQStlYbCPcrkwpJrMbSorlGSG67CMV0Q2ELyWRKgmMhBJ5DpByCEElmhiiuiCKsx8aUWsg5BphSSSyLqknpEmMXZXHwjkHJ3HGPOnyx0tmA6rH0V7QK0LTqBH7fOMXQpFXS9/0jUrHmeDhPsWuy6VgWhKTeg+LQXUbW8QUe8ZFNMtII6lkroLNrIvGDaDkEqo5jIxzRMYNdLjIRd80GZIjkuWjC1y9mnkT5t9VcvQ5GDj4N0JWtez1f26XPQh2HNvR3j7JvC/GKam47EoYeTT601yP+2J5+cRSbpSss/abqfJM72R2/wBkjZez3UU62yNo4rCSin6sXPzsf7KhpOvx7SgyjuiBBJpgQAAEED4l20dxZcRuzDxE2JCm6taeyquIowWrqUl52H9sF859tMfHYaljcLVw9enGrRqxcJwlpJNZoLG+2yo8y+zZc1COvjfW9/t85yMVc/cdofhXieCPHbfHc7EU3Cjg8fOeElbKeGn6dGXvhKJ+JjFcisdp0+XvwlZkZFOGV+4bFXKUo+ih8YrK5mQyLKF0MULRIjF2GKLsNkHBGF0MhCxMIuwyEWHo2IULl1CxZRfQuou4cgoFC6LRjda2RbleRaVox0v3p9S/9zNaj6R2Ut0pb79qjhts2EHUhS2pDG1cr2hRTqv6hvipqy6e41Y+Sc4U1dt8Qt5+I2LoP7k2ZhvvXgqk9JVqlpVGvZFJf1zadC13Y4f1TknJz9vpqeou8lwADUsQEPVEgRZcnZXbsjWX5XjaqxG9XDXZSlbzdDFYqUe5OVOK+hmzSeVr29jNRHlOt5f3Q9p3C7KhJyhsfZNCjJN3SnNyqu3ulE2npmPv6mMzpsd57dYaNPlSTVrZf2JGdCi7KzsIp0rRVkZtGm+XNWPS8ZpuZjtMabjq7jIQuyYxcnkr2MiFNrVDpj9n4zSadPNDoQtEhK60sNpxy0uNkMgjEaoN6OxCi8rD6cX1Vx0glY0nfW5kRpuSSZXlzWVjIgrZ2uNkFjBD0WkPjHUIUeZp2sN5GtBsO12Y9aF0gHVISccu8BdncenTanovt1GxKQ6+1/SMWh5jg8/Ta5aMckyIajBqRMVbPvJegLoXCgkRTeg2imo5kx6DI6jJB4wJXLqOaCKuXSs0EZIErMZ0BajY6E1syETipQd/sjZB5F/iCsNtHiFuLXq8sqkaG1cNSk7WavTqW+eBrkdM+5dhPicuEHax3M2lWq+a2ftOt96MW28uSuuSLfsm4P3GF1fH7+OhzjfzF3JWrK0pqpFSTTT6plupy3gj7SAAWsFZdCwERrx8q92Y6++W6GA4p7u4R19rbAprD7UpUo3lUwV7qql183LVfkzl3Gq3B1VWoxldN2zt0ft6+3/2PSrtHAUNpYWphcVShiMNWjKnVo1I80Jxas011T8cjTp26ewZtTgftnHb8bi4GptDcLETdbFYSjF1KmypSd3dayoXeUv5OaeVjd9B1Uw/hmfx5fTqJS1Q9GDhsVTr001lLqm7296yM6jp4nU4ZSzcZMPYyPqoWMj6qGw+GwV0MSsLjoNhoMgoI+shq1Jhqhjajm9CGyId+W6HbJ2FtTfTeDZu7WwMHPHba2nXhhsPQpes5yaSfsXX59EY+Cp43ePa2E2LsPBV9p7XxtRUcPhcNTc6k5vRJL9uX0rbB2F+xBS4E7NjvdvdSp4vfzH0rRppKUdmU5Z+ahL/ACmnNPTJJdW9Z1vW48GNmN7l83L7I+79mfgngeAXCHYW6OFlGtXwtPzmMxMVbz+IlnUn7L3S8Ej6silJcqa+gucNllcr7r9tLll7rtJWRYrIoMWIZIEXSKrShJu1rZ30NFfaI3zXErtJb/bfpyU8PPadXD0ZLR06X71D/dgn7zcX2lOJdHhFwR3u3nqzUKuEwNRYdXzlXkuWnFe2TiaMdhUak8M61WTnVrS55Sbzk3m5e9tnUeh8Pu5Ln/TZdHh2tcpCORkwVo2Ip0rRMmnTsrne4TbbyLUKfUf4EU9RqprMyJDcUxp3Q2FMmnTatfQfGn8wyQaI0xlOn6aJjTH06V7DcYuRCpjqdO+ReNHMcqVkOkMkRGFlYZGF0SqfojYU8hkh08EzhaPvAZWhaHvACzuueHS3r7xiV7ZFEryQ5RPLcfDz/wCwo+Fi6ViYxLRgm0NkWGrjlHwuQoK4xJsOQyQKJdRJUV1LxiugRkTBWvlYsldhGJdRIOTuFFXzGKIRiuo3lVsg53GiCs7mNjo1KXJiKMnCtSkpwlHVSWlvHqvYZ0YJxKzpqcZRnfls16Lz+1kyZYe6WJrbfr2PeNmH499n/dfeeNeFXaP3OsJtGEZXcMTT9Gd/blL+sfbErGmXyW3aQp8IuLOJ4fbcxLo7ub1TSwlSb9DDY5ZQ91RLl/O5DczBrpb3HH8/H+lyWMTKaqwABjhgAAIJFriMZhaWMoSoVqUK1GonCdOpHmjJPVNdV4GQQyf7I6D9pbyWO7HEPG4veDhxi6W5m3Kt6k9nyjfAVpvrZelTb/m5Z6Gu7in2aOK3AzF1KW9e52PjgqeS2lg6bxGFmvylVhkl4PPwR6CcnkKq4anWi4TipwatKMkmn7rGw4Ou5OHsbOSx5saO2aE5NOa5k7NO+XzmZT2jh2/XRvy3z7LPCTf+dSrt7h5u/tDEVLuVeWAhCq76+nFJny3avkz+AG1JTtudUwV3e2E2hWhb2ekzbYer4yfyh052mf74YfL00ifvrh4586du43B0PJZ8AqU5S+8O1Kl3pPa9f9kj9bsHyfHATd2cJ09wMFjJwaaePqVMRd/15WY3/rGM/wDEf68aVdm4rE7bx1PB7JwWJ2njJtRjh8LRlVnJvujFNnZXg55Ozi/xdxFHE7Zwn7g9gzalLEbUV8RJd0aKfNf8/lWfU287ocL90tw6EaW7m7Wy9hU0rcuBwkKXz8qVz9RGCirJWRgcvqvJnNYTQMuov0+D9nLsdcP+zbgefYeAeP2/UjyV9uY608TNvVRekF/Nil07j7xBZPoW0QI0uWeWd3lWNllcrupAABCAACIClTp9Jc/LcTN/NlcMdyNsb0barxw+zdmYeWIqyerssorxbsl7S5LldRcm7p0H8qzxkWJlu1wt2dW5qlacdq7UhF+rFXVGD8eZSn7joxg8P5qnBJWSSt7DP34372lxj4l7e342zzfde1cVKtGm3dUqekKcf5sYqMV7LkQou6ysj0v0zpf2/DN+a6Dg4/ZgtSpu+auNjCyWVgjF3Hxg2szf4zsy5BGPhcfCF3oFOnkZNOmOkHEQp5rKw6FPImNN9B9KDUdLj8YP6Up03nZXHRpu6ysMpxfVWGqF7DpB4xSPrJMfGDRKpXsMUchkhki0I5aDFC/SwQiPpwTirjZDYVCEU8wGzproAFndc8Oj0YWl7x8I6lIq7v4joxedjyjF59rumELy1sMhTtZ3vYKUXzZjYxHQcgtcvygojFHQI3QUckXUSErF4q6IKJirF4q5KiXjBt5ByDEY5jeXLWwcjTGKLsHpc8hQulmXhT8bllF8qGU4u2auM+jdMLE0qtCrRxeFqTo4qhNVac6eUlJO6s+maT9xut8n52uML2j+F1HZ21sTD93ewaccPtOjKXpYmC9GGJj3qVs/51zTD5u7XonOcN+I+8nAzf8A2fvruhjJYLaWCndpq9OtBtc1OpH+VGWjXseqTWs63pf1sfdj5L5OP3PRlFl0fDOyz2qt1u09uNDa2yK0MJtrDRUdp7GqTvWwdS2a/nRbu1Lrpqmj7jDJy7zlssbjdVgWXG6XAAAQAAEXsAAEWAACIAACIAACIAACIAACICGSJq1YRabaSzu27IiK1asYLmk1GMVdtvL3mqXygfajXGXe+PDvdbFc+6exK99oYqk7RxmKV1ZPrTp5x8ZN9x9I7c/bm888dwz4a49Srz5qG2du4eafm42tKhRf5bz5pdErdTojsjZscFSjGK5pWu5PVvx+30nVekenZZ2cvJ4bXpeCz+WR+CwypUoxUXBJJWtbw06PL6DkKcciKNLK9rMyYU11PQMMZO0bmT6VtZIdThaPeX82rIdTpq2RkyLxgpxy0sOjEtTpq2auOVNd1huMN12EFZIfSV4F4Uk4rK4zkUelrjpByIjHJDIwu9bE06bd7jVCw7HH7WhQs9bjYxyIUG2rGV5pvUdIKIjC6RdQt1sXjBtKw2MGtQ5O8OxjHnSyWdwMirC8V7QByncyeHRiKSQ6KuKgrZfbUyKeh5Jg87TCL6K42MXdXViafrL2DF6qGaMgtYuAJXCWEryQ6lH0fVCKshi0D12NiYx/mjErSWVghqM6hyCnkJXelxqjl6pWOo6OgR0iVHJZDIR1COgxaDJFoUS0IJvNXXVEwV7jYK0kHoUchuFvxvRwf3wwu9m5e1a2x9r4V3UqUvQqRurwqReUovqnf2dVtn7J/lGt0OOdLCbA3snQ3P33aUPuevLzeExku+jOWjf5Es81a5qOir+ww8ZsiniZKUU4zTumtfb/AP013U9Dhzzc8l58My7vSNTkpxTjmi2uhpM4A+UD4qcBI4XZm06/7t91qNoLBbSqPz9KHdSrO7t4NWyRsR4I+UT4QcYaeHwtTbX7kttztF7O261R9L+bV9SXz30OY5uj5eC94wsuK4u0aVgSzZjYLGUcdQhXw9eniaNSKlCpSkpRku9Na/OZKMLX9k2a7JAAIoAAEQAAEQAAEQEElZyUVduxFpbsV5rH5rfXiNuzw72ZU2hvNt3AbDwcE26uOrxpLLor6vwR0u41+VR3Z2J57ZnDTZNfevaWcI7SxkZYfBQfek7Tn7kvbmP4uDk5u2MNx4ss72d2N9t99g8PtgYnbe8W1cLsfZmGi5VMViqijGK7u9vwWb7jWL2qPKB7b4v/AHXunw3eJ2HutUbpYra8k6eJxseqj1p02l09J30WZ114mcVt+uO+2qe1N+tvVtoqL56WAg/N4ah+ZTWnTN5u2bZxOF2dDD04xgkklbom/cdf0Ho0muTn8tvwdLMO+XlhbJ2PR2fQjyRzf9v2+2pzFGjy9My9GlYyFT0Oz4+KYSTGNpjhIrCnmsrD4U1d3JjTMinTyMqQelFTWVjIhCyIpwszIjEbjDJEQhfpcyIUr9CadK2Y210PkGErdLFopN5l4wui0YWY6RPC0Yq2RenC8tLkpWGUfXQ2Rcm0xp+Fh1rpIlR5mOhTGyGyJpU+W3iP5G9GEaeSY6Kv7hshkjEr03yK/eBk4lWor85ftAv2mzw6I01a/tY6KuLjFde9j4xXRHjeDzzS0VZjV6qKqPhYvGPhcaJMVdjYxyBRWV1YYooZIPXYRjkhkVYhRVhsIqwcgoIajI+sghFXGwgnPS5ZmMCV2OUVZXIjBLpYbyqwyQyI5VbIvCORKiuUZGKtkNkEIxyLwVmTTis7l4xV9LlyCkC1GpXIUVfuLpJaDpFreb5lomvExa+x6OIu2rS1v9kzkFoT5tdSXGXyP278v0vD3jJxO4SVadTdHfXauy6NN3WG886tG3jSldP5js1uH5VziluzGjQ3r3a2RvTRVlKvR58HXa73ZSjf+qjqJCnrYuqTbz+gwuT0/h5e9xVeDGtnO5/lbeGe1o04bw7v7wbu19JuNKGKprxvFqVv6qPse7vb/wCAu8cIOlxBwOClL/F4+nUoSXt5o/tNMn3JTk7Sgn7rCauwsJWu5UkzAy9Ewy743ROXS43w3v7I7SHCzbvL9wcQd3MRzery7SpXfzyP01DiNupioKVHeXZNWMtHHHUnf/ePPr+5nCvSlYh7qYZ6QsY19Dy+qV+0ehJ787urXb2zF/8AeU//ANjj8dxY3K2dFyxW9uxcPFK7c9oUl/6jz/x3Tw/5Ni8d0cJGXqKXtKnoWf8Aa/2d/tvQ212ruD276f3dxH3dpNK7Sx8Jv5ots+bb0+Uk4E7uqfmN6a22qsP8VszBVal/fKMV/aahKe7GEis6KZmUNiYWmvRoRv4oycPQZflkZj0f9thG+PlcdgU1UpbobhbV2lUV+SvtTERw9N/1Yqbf9h1+4g+UR448QFVw+zcXs/czA1Mmtl4dSrJPp5yo5te1WPgkMHCmrRikvBWMmnQSSsrGz4fR+Dj8zbLw6XDFx+3Pv1vptF7Q3m23tDbeOk23VxuInWefROTdvcZWD2ZRwkFGnTSt3nIU6SWo5QUll0N3xdNx8U/jGZjxzHwVChdXy9xkQpZLwLwjksrj4Qv0M7HEzSlOFzIhTJULdLDY0+Ve0fMTIhU9DIp0whC8dLjows9B0xFEKmZFOlexMKOWlhsY5odMddxwKJeMSeXNZDYR8Bsx+xURiMUG9Cyj4WGUo+iNkX9IpU3ncfCnmFOOpkQhdofIKRMKeQyMeUmMXFjvNqyyuNkNkRCnkh8aeRNOCSVlYeo5aXGyGYwiUMgGVoXhpbMAdGTxHQalFW9uZlRVkJpK0UjJgm9DxnF55Vox5hkads+4iKa1GwTbyHyLkQldDuXMjkbG+bYY4lQvEvGnlrYmMGkrjIwb0LNkVhTz1uNjC0iYQaGRg20MkXEqOdxnLkHm3cbGDSzGyGSIUfRReMckSoN2sNVN2LkXIrCF752GRp563CEGrjVFjZBIilKVmNVBX1tYiNF3THxTWoyTRkiFCyydx0Y5aXJjCyQ6nBuKtb3jJjscVhBvRF403cbGDWtvcMULjZjocKUGpZjeUsoWaGqIWjJCuS41U/RReNHJjPNWiMkXpSFK60LeZd8kNp08h0Y8vvLmJkhMYN5ND4U7ZWGwpq6uN82r5DpgmilTy0G06emQyNMeqV4objiL6KgvR0sNpwveyuNhHIZCFxkxHJpSEErZWGxj6ReMLNF4wvMdIJCjkzJhBPXuLRhYfGPoobjBSKQprlVh9Kmsy0Y5DYRH4wyRVJ9RkYXLQiMUG2rDJiOeEKFi6hcuqbuOhTfUdIrSsYWii6hcbBZoZCKtmOkHIrQpJvMyoxXNkVpxzyGpNSuxkhmuy6jky8KfMWinLTqOp0ms2Og5EwgnqOVNWyZMKbeaHKm7ZjZDZCXT9H3gP82mrWv1AG9hztGvmgrqKWiyXuM2mrGbvjuritxt9Nubu42LjitlY2tg6qlrzU6koP6tzEir2PFOO7xledYrpX6XGRi7qyJgrF16yMiGJUXfQbyu2hD0G9QjMYIRdtBtOPo5qxaHqjFoMkMVjHwuMhF8ysghqNj0GSCghF2zVhsI+BCVxiVg53HEqLtkhsYuyyK/yUOpq6GSLk2rCDd/RHQpu6ui0IjIxzuMkHMUU4WtkO8z1sTGN2mMGyC0lRtFZWGwjkTGFojoxyQ2QWlIR1yuNUL9CUrDKKvIOQyKqmMjCzGKOaGKI3XYyRWMfC4yML9LExiOUQpBqUqa5c1caqayysWpR9FDo0+YbIuRFKnG+YxQgmWhSsxipu+Q2RaFBNDoq6RCpqw2NPQbIZBGFxsKfhctShaI+EU73v7hkxMkLhTXNpYdTpLJ9xelSTnlf3mQqKsh0xXopQTeRkwprlVghSSvYbGFhshkiqhYdTjqSo5DacLodjFqxg3ohkKb51kWp0/SHwp2afcMmIoFTd81YaqeQJXH2sx0xHIrGmrK4yNNdC8VeIyMctLjpiuK04WuNjC/QmnC7eVh8IWaGSCndWMEtVYyIxdswUc0PjHIZIdIiEXbJDUmlmrExj6Jdx9EZjNeRyMWtPzdpe4Dldi7lbX392jLZ2xoc+JpUnXn4QTjH6ZIDT8/WcfDn7LSeTqJx5e18u8ppwaq7h8dYb3YTDuGyN6qSquovSUcXTtCpF911yS/rHUam1KzWaeatovA3i9rLgPQ7QvBra27kVTp7Yor7s2XiKiyp4iCfKn3KV3F+Er9DSJtHZ2K2JtLE7O2hh6mD2hhKsqGIw9aNqlOpF8soy8Vaz7ndHi3Qcvvx9l+nAYeFqeiGwV8hMGmlYfBXaNzDoulZWHLQjl0yuMUctBshn0mPQZBXuTCKyurjIRVskMkHE01ZDUr2IhHwsNjFXVw53NiIqzGhyrmVsx0YrO8RkghTV0h1NWiiIxVlkPpRXLoMkFE0+pdahGK7rDKUE5Zq47GDRFXkh6RMKa7hsaa6IboUiYwaSsXUe8mOtrWHU6ScbtXDkNkRSjqM5S0YrusMpxVxshkisY5oalmTCCdrK43zfgNxilVCw2MfRLRp5aDI089BmhSKwg2sh9KDTzLUoWjpYbyjJBxXlzLxhctGKurq41QTeQzXYyREafs94yNPNae4soWQ6nHQOYiRCm+g6nBotTj6Olx9OCd8h+MHIWou6uPjC9iVCzyGRjmhkxMkHJZjYRzBRzQ+EfC7HSLUtZjKavcZCCcVdZjoQS6DsYvSlKPpD1HIiMLvQZCn6WgydxSBK1jJ83lcjkirWVhijlmOkMkRFXSGKJeME0srjYQS6DMYmlaSsx0FeaCEE75DYQSkrIMcgjHQdGJEI5aWGJJDZDYmCsXulKLaulmyFa2Wpy+6O6ON3+3owGwdnX89iZpVa1rrD0k1z1H7Ff3tIXz82HBx5cufieUyznHLll9OxHY/wBzZYLYm1t6MXRTltGp9zYVz60abd5L86V1/UA+9bA2JhN29jYPZeBpqlhcJSjRpwWiSX29931A+eeu9Uy6nqc+X+7/AOvpwHP1WXLyXKM992duqTzt9vpOg/lC+x1U3rjieKG5eCdXa9OPNtrZ2HhniYJW8/Tj+XFKzXVX7jvwQ4qTSfXLp3fbw1uarj5Lw5S4sSXV288MUlFct7dbu+Zl0VexsV7Yvk+ntyvj99uF+ChDaFS9bHbvUoqEKz1lUodE9f3vq9M8nrtrYavszF18JjKFXC4ujN06tCvDlqQktVJPNPw/bdLrum6jDnxmvLKxy2YnceknqIi29VYfS9ZLvNhDoaorlVhlNWRSOqQymrobDYZTipPMaqa50VpR1HU4+khkgomFNDvNqyJ5cxiVhkhkWjTXKh0KasVirpDaUG45DZDIIUk3bP3D4U1Bq1/eFODV7jFEbByJ5btMYlmEY5jI0c7jZByLQpK92NjFcqsRGIxRDkMkEIJjoRUmRTiNSsMkSCMElkXUciYq7GqOg2QyQWsx0Kaau+oQo5DVHJLuGyL8iMVHQZBJrMIxGxhcOQcghFcyHQigjC2ZeMLtMdIJdQTQ2NNZBCnkPhSukOkMkFGmuUdCCWgKOReERsgtLRir5jYxXMisY5jVC8kNi9J5VcdTgmyFCw2EckMhki8YWiXhFZ3JjEZGFx0i55TSgnIYoJaEUoWkNhHMbIZpKgmsxvm0Ry5jYRCiLQgkshtOCccyFEZTVojYZIFBLRjYKzIiXim7JK7DHIkvFJrMrFKMrT9FnIbD2HtTeva1LZex8FVx2Pqf4imsku+T/kr+c8l8wGfJjxY3PO6kXdYzeTEoUMRjsfQweDoTxOLrzUKNKnG8pyeSS73np7e47q8COD1LhjsCVfGxhV29jor7rq+sqaztTj4Lv/8AYxuCvATA8NKUdo7QlDaO8NRO9drmhQT1hB9fFvN2Xcj63a3f3Znjv+R/5B++v7fp7rj/AOf/AI5L1Hr/ANbfFx3t/wAh3bbfV9foAAOBc+AACIh6Px79D4f2gOx/uD2g6M8TtTBvZO8Kjy09t7PUY113c69WostJZ62auwAucmXHfdje65dVrw4v9gfinwqrYjEYDZ37stiwk3HGbHi6lZR750H6a/qprJ56HXerGpgsRLD4mE6Fem+WdOpHllF9U080/CyADrej6jPkxnu7svDK3tTouyv3mTSaaADdS9tsqeGTBJ6W942Ec1mkADMct0eOzr36oZG3emAGRvUPng5Wys0vYNptKKu7gAzG7XPJ0JLvsNjJXVmAD4YYmnLMfGafWwAM12NxWjJX1GwkuVZr3gAWPcZ1OSz9Je4upL8oAHSIbCSvqveOUl3oAG4xbIUl3r57F00+qfsYAMhkXha+qXtHwt0swAOTuYdDXT+wvdrRP3IAH4xemQou6dn7xsZLua9wAPxkFD6TTjlf3oZH2X9iABsxgpTKXraP5h8emT+YAGTGClNWuj+YdBpap+9WABkxHPJqadrKwynowAdIbIdStzZjYpPQACnervabNtZF1qAD5jL5L99/o6IxNK1wALWrIfhffdLXutG0ZmydlY/eDGRwey8HiMfinpRwlKVSdu+y/aAGv63qMun48s8J4XzZXixtxfbdweynvBtypSxO82Jp7EwGU/ueg1PEzXjrGHtvJ/zTsvuTw/2Dw92b9x7E2fDCU5Zzqa1Kj75yectX87ADwz1L1frPUOTLHnz7T6naOH6vrObmyuOV7P0NrLvfeAAc+1oAAIj/2Q==";

  // Real team headshots (root of the umeia-widget project folder), resized
  // to 80x80 and re-encoded at moderate JPEG quality so the widget stays a
  // single self-contained file without bloating it.
  var TEAM_AVATAR_1 = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5Ojf/2wBDAQoKCg0MDRoPDxo3JR8lNzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzf/wAARCABQAFADASIAAhEBAxEB/8QAGwAAAQUBAQAAAAAAAAAAAAAABAABAgUGAwf/xAAyEAABBAECAwYFAgcAAAAAAAABAAIDEQQhMQUScQYTIkFRYQcUIzKBJJFCUqGxweHw/8QAGAEAAwEBAAAAAAAAAAAAAAAAAAECBAP/xAAcEQEBAQADAQEBAAAAAAAAAAAAARECAxIhUUH/2gAMAwEAAhEDEQA/APY0kydBHSTJpRcUg1HhO2+yA8n7c/ELiMXEn4/Z6YtxoTymZsYIe4b6nyCE4R8TeOxuac4Y+TEAA5piLX9bFWtLwE8OhxoeG88RyI4+eWJzfFZ1cdRrqn4lwXg3E8XJlx3Qukijc890dQQLv+mqzXsv42Tp443ODlxZ2HDlY7w+KZge0g3uEQsh8LsZ2P2VY9xeWzzySsDj/CaH+Fr1ol2MlmXCSSSTJzCSZOgHCciwR6ikwToDCfPcNx+NOJAM8ej3tZq32JV1h4+JFjSyQRxkZN/ab570VN2kjdjcZkdh48eQ0VI9jZeRzXncG9CDVozs7HPky99LGzGx4nlwZG6wD12vpoFl831jdecvDWowsf5bFZDYJaNaFD/vJEKDJGvFg/hTWmTJjFbbdpJJJJk5J1FK0BK63Q8mQTYj0HqV0mP0n9EJpy9QmGS+Ulyu0Wc9z9Ji0fsP9rT4sfLBHEAAyPSgNDqh4sP9fLkWKe0AD0Pn/YKwaANBsFPHjlt/V8+WySfxKN1O90Yx1hV4cO/az8oyF2pHuqsQ7pJJJBwSTJIBpT9J3RBXTQPZF5B+g/ogWG2ghOFUmHX3XQbdVxZ9x6Ih2nKqogcnlzmO9Y6H7o2B1uKrswlksDga8RafyEVjOt46JULIbJ1Fh09lJSYW09qNpWgIZD+WF3nYpV2I4uhI/leQn7SuLeBZpaSCI7sbjUKt7MzSTcOe+aUvd3pALt6oInOb5V4vn0tmbnoipR9Ox5INh8Rs+SMBuL8KqiAM0tc6Np2LgiMUODiT7gGkDlOAkaCNiqGKTu+PZMmPlZBBkIHNKTp6VtSns7Jwn116+q9lyN/DYjAO4U0NgGR2M18pBc4kihVBEo3fqLMuP//Z";
  var TEAM_AVATAR_2 = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5Ojf/2wBDAQoKCg0MDRoPDxo3JR8lNzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzf/wAARCABQAFADASIAAhEBAxEB/8QAHAAAAgIDAQEAAAAAAAAAAAAAAwcBBAIFBggA/8QAMhAAAQMDAgQDBgYDAAAAAAAAAQACAwQFESExBgcSURRBcRMiYYGRwSQyM1KhsUJE0f/EABkBAAMBAQEAAAAAAAAAAAAAAAIDBAUBAP/EACIRAAICAgIBBQEAAAAAAAAAAAABAgMRIQQSMSIyYXGBQf/aAAwDAQACEQMRAD8AZZCxLUYhYkK9MnK7moMpawZcQB3KtkLXXV3TE84zhpOO+iOKTZxvAprzxXxPxDcJ4+F45YqKJ/S18LB1PAO7nHbPZW+FuI+I4b3T2rieI9NVkRTPYA4OxkDLdDnC3XCtPUW2z22lhpmlj25lJaeoEnJ8xjGexWuvcs092gnETWQ01bGQcEu0eAdc/bZY8uTNWp/zJpx4ydbe8nZyBAk3VqYYJVV+605LBEDJUZUlYoTh3JCxIRCFiQiQAFwWtrmh5cDsQj3q6UVoo3VVxqWQQt06nnc9gNyfgEpuJ+axke+Lh+lwNvEVI1Poz/v0TFKMdsFpvwMRjsU/s2HPRIQ7G7R3+K08ULqqulie4uj8Q2QEtwSAMk+mgC57gvjKju7WU1xqfB3TOA92PZz57Z0B+B+S6GKspbVeJWXKqDH1PSyKR7QxhOp6c7An47rIahK2MJaWTVhZJVtrejcTDdU5NFdlVGXdas0QIEVCkqEB470oUzulpI3RiqVXKI43SPIDGAuJPkBqiissS2Izmhd33HiCoiL8w0h9jGM6Aj8x+Z/pcA/dba7zGoqZ5XHJfI55+Zz91qu65ZtnKvGQT1nVV9ZVRsjqaqeZjPytkkLgPTKxePNBO6mkslEWNLlHeq2qFZbaqd8sMETZIes5LNcEA9tRp5Lv5dSlTyefi/VjP3Uh/h7U1ZDqnQfoR5+QRUL4lRkd0Rw7uR2NFrbrSx1tvqaacvEcsZa4sdg49VecclVa04ppSP2FMWkIxliqunLGN+X0l0czTQTxZH1BH9JW1EXh6maLqD/ZPc3qbs4g4yvQXEVwbQ26plJwIoXP+gXnlri9xe47nqcs/jWzsk+z8FvJqhWl1QOTTTsgHdWHDPqUB+hTpCYjB5R22o8fUXTMfhxE6Ejq94uJBGnbQpkyuwuE5aVIgpaaAf7MUrj6sfp/BK7WZ6GqfaP6xlker/EDkegmU5USOQjlHlnEhkkqvWH8O/0RigVX6LlTL2slj7kLTmbLI211ePdBYRodwUnv8Md04OZ/SLNUuDjqz7hJ0HDVlcLXb7NHmbcfognVBcclFeekY8zuglVSZNEYHBEnQbGR5vqIz8wSmBK5K7hCciOgc0/oVw6h8HafdMeSQg4U9DwpL5ZTYs9X8EucM6lYF4Qy7KjKdkXhH//Z";
  var TEAM_AVATAR_3 = "data:image/jpeg;base64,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";

  // Quick-reply shortcuts shown above the conversation — each just sends its
  // own label as if the visitor typed it, so it rides the same intent
  // classification as everything else (no separate code path to keep in sync).
  var DEFAULT_QUICK_REPLIES = [
    { icon: "chat", label: "¿Qué es Umeia?" },
    { icon: "calendar", label: "Quiero agendar una reunión" },
    { icon: "price", label: "¿Cuánto cuesta?" }
  ];
  var QUICK_REPLIES = DEFAULT_QUICK_REPLIES;
  var quickRepliesAttr = scriptTag.getAttribute("data-quick-replies");
  if (quickRepliesAttr) {
    try {
      var parsedQuickReplies = JSON.parse(quickRepliesAttr);
      if (Array.isArray(parsedQuickReplies) && parsedQuickReplies.length) {
        QUICK_REPLIES = parsedQuickReplies;
      }
    } catch (e) {
      console.error("[umeia-widget] Invalid data-quick-replies JSON, using default.", e);
    }
  }

  // Height of the floating "Agendar demo" pill (.umeia-qr-collapsed), which
  // is positioned to straddle the header/messages seam exactly half-and-half
  // — see positionQrCollapsedPill and the CSS comment on .umeia-qr-collapsed.
  var QR_PILL_HEIGHT = 52;

  var QR_ICONS = {
    chat: '<path d="M4 4h16a1 1 0 011 1v11a1 1 0 01-1 1H8l-4 4V6a2 2 0 012-2z"/>',
    calendar: '<path d="M7 2v2H5a2 2 0 00-2 2v13a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2h-2V2h-2v2H9V2H7zm-2 6h14v11H5V8z"/>',
    price: '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm1 15.5v1h-2v-1.1c-1.4-.3-2.5-1.2-2.6-2.7h1.7c.1.8.7 1.4 1.9 1.4 1.3 0 2-.6 2-1.4 0-.8-.6-1.2-2.1-1.6-2-.5-3.3-1.2-3.3-2.9 0-1.4 1.1-2.4 2.5-2.7V6.5h2v1c1.3.3 2.2 1.2 2.3 2.5h-1.7c-.1-.7-.6-1.3-1.7-1.3-1.2 0-1.8.5-1.8 1.2 0 .7.6 1 2 1.4 2.1.5 3.4 1.3 3.4 3.1 0 1.5-1.2 2.5-2.6 2.8z"/>',
    pencil: '<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>',
    check: '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm-1.5 14.5l-4-4 1.41-1.41L10.5 13.67l5.59-5.59L17.5 9.5l-7 7z"/>',
    info: '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>'
  };

  // Faint "nucleus" rings behind the header, concentrated on the right
  // side (matching the reference) instead of spread across the whole
  // banner — decorative only.
  var HEADER_PATTERN_SVG =
    '<svg viewBox="0 0 400 220" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">' +
    '<g fill="none" stroke="#ffffff">' +
    '<circle cx="330" cy="70" r="18" opacity="0.12"/>' +
    '<circle cx="330" cy="70" r="42" opacity="0.09"/>' +
    '<circle cx="330" cy="70" r="68" opacity="0.06"/>' +
    '<circle cx="330" cy="70" r="94" opacity="0.04"/>' +
    '<line x1="330" y1="70" x2="380" y2="30" opacity="0.15"/>' +
    '<line x1="330" y1="70" x2="365" y2="130" opacity="0.15"/>' +
    "</g>" +
    '<g fill="#ffffff">' +
    '<circle cx="330" cy="70" r="3" opacity="0.4"/>' +
    '<circle cx="380" cy="30" r="2" opacity="0.35"/>' +
    '<circle cx="365" cy="130" r="2" opacity="0.35"/>' +
    "</g>" +
    "</svg>";

  var STORAGE_PREFIX = "umeia_widget_" + TENANT_ID + "_";
  var CONVERSATION_KEY = STORAGE_PREFIX + "conversation_id";
  var TRANSCRIPT_KEY = STORAGE_PREFIX + "transcript";
  // Only used when data-hide-first-reply is on — marks "already sent the
  // silent hola" for that mode, since that exchange is deliberately kept
  // out of `transcript` (see maybeGreet) and so can't use transcript.length
  // as the "already greeted" check the way the normal path does.
  var GREETED_KEY = STORAGE_PREFIX + "greeted";

  function getConversationId() {
    var id = localStorage.getItem(CONVERSATION_KEY);
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
      localStorage.setItem(CONVERSATION_KEY, id);
    }
    return id;
  }

  function loadTranscript() {
    try {
      var raw = localStorage.getItem(TRANSCRIPT_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveTranscript(transcript) {
    try {
      // Keep it bounded — this is just for reload continuity, not an archive.
      localStorage.setItem(TRANSCRIPT_KEY, JSON.stringify(transcript.slice(-50)));
    } catch (e) {
      /* localStorage full or unavailable — degrade silently */
    }
  }

  function formatTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      return "";
    }
  }

  var css = [
    ":host, .umeia-root { all: initial; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }",
    ".umeia-root * { box-sizing: border-box; }",

    // Floating button — the outer glow is a blurred, pulsing halo sitting
    // behind the button (negative z-index), plus a small "online" dot on
    // the button itself so the closed state still reads as active.
    ".umeia-bubble-wrap { position: fixed; bottom: 20px; " + POSITION + ": 20px; z-index: 2147483000; width: 60px; height: 60px; }",
    ".umeia-bubble-glow {",
    "  position: absolute; inset: -18px; border-radius: 50%; z-index: 0;",
    "  background: radial-gradient(circle, color-mix(in srgb, " + ACCENT_COLOR + " 70%, transparent) 0%, transparent 72%);",
    "  filter: blur(10px); animation: umeia-pulse 2.6s ease-in-out infinite;",
    "}",
    "@keyframes umeia-pulse { 0%, 100% { opacity: .65; transform: scale(1); } 50% { opacity: 1; transform: scale(1.16); } }",
    ".umeia-bubble {",
    "  position: absolute; inset: 0; z-index: 1; border-radius: 50%; border: none; cursor: pointer; padding: 0; overflow: hidden;",
    "  background: " + ACCENT_COLOR + "; box-shadow: 0 4px 16px rgba(0,0,0,0.3); transition: transform .15s ease;",
    "  display: flex; align-items: center; justify-content: center;",
    "}",
    ".umeia-bubble:hover { transform: scale(1.06); }",
    ".umeia-bubble img { width: 100%; height: 100%; object-fit: cover; }",
    ".umeia-bubble-svg { width: 52%; height: 52%; fill: #fff; }",
    ".umeia-bubble-dot {",
    "  position: absolute; right: 1px; bottom: 1px; width: 15px; height: 15px; z-index: 2;",
    "  border-radius: 50%; background: #2ecc71; border: 3px solid #fff;",
    "}",

    // First-visit nudge that floats above the closed launcher button — see
    // GREET_BUBBLE/greetBubble below for when it's shown/hidden. Lives
    // inside .umeia-bubble-wrap (not the document root) so the existing
    // ".umeia-panel-open .umeia-bubble-wrap { display: none; }" rule above
    // hides it for free whenever the panel is open, with no extra JS.
    ".umeia-greet-bubble {",
    "  position: absolute; bottom: 74px; " + POSITION + ": 0; z-index: 3; max-width: 200px;",
    "  background: #fff; color: #201f26; font-size: 13.5px; font-weight: 600; line-height: 1.35;",
    "  padding: 10px 10px 10px 14px; border-radius: 14px; box-shadow: 0 8px 24px rgba(20,10,50,.18);",
    "  cursor: pointer; display: flex; align-items: center; gap: 6px;",
    "  opacity: 0; transform: translateY(8px) scale(.96); pointer-events: none;",
    "  transition: opacity .25s ease, transform .25s ease;",
    "}",
    ".umeia-greet-bubble.umeia-visible { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; }",
    // Speech-bubble tail pointing down at the launcher button.
    ".umeia-greet-bubble::after {",
    "  content: ''; position: absolute; bottom: -5px; " + POSITION + ": 24px;",
    "  width: 11px; height: 11px; background: #fff; transform: rotate(45deg); border-radius: 0 0 3px;",
    "}",
    ".umeia-greet-bubble-close {",
    "  background: rgba(32,31,38,.08); border: none; border-radius: 50%; width: 18px; height: 18px;",
    "  flex-shrink: 0; color: #6b6478; font-size: 13px; line-height: 1; cursor: pointer; padding: 0;",
    "  display: flex; align-items: center; justify-content: center;",
    "}",
    ".umeia-greet-bubble-close:hover { background: rgba(32,31,38,.16); }",

    ".umeia-panel {",
    "  position: fixed; bottom: 92px; " + POSITION + ": 20px; z-index: 2147483000;",
    "  width: 380px; max-width: calc(100vw - 40px); height: 640px; max-height: calc(100vh - 100px);",
    "  background: #fff; border-radius: 20px; box-shadow: 0 12px 40px rgba(20,10,50,0.25);",
    "  display: none; flex-direction: column; overflow: hidden;",
    "  transform-origin: bottom " + POSITION + ";",
    "}",
    // Keyframes (not a transition) so the reveal plays even though display
    // just flipped from none to flex in the same frame — transitions can't
    // animate out of display:none, animations can.
    "@keyframes umeia-panel-in {",
    "  from { opacity: 0; transform: translateY(18px) scale(.94); }",
    "  to { opacity: 1; transform: translateY(0) scale(1); }",
    "}",
    ".umeia-panel.umeia-open {",
    "  display: flex; animation: umeia-panel-in .32s cubic-bezier(0.16, 1, 0.3, 1) both;",
    "}",
    "@media (prefers-reduced-motion: reduce) {",
    "  .umeia-panel.umeia-open { animation: none; }",
    "}",

    // On phones the floating card doesn't work — mount as a fullscreen
    // sheet instead, like every mobile chat widget does, and hide the
    // bubble underneath it so there's no floating leftover behind the sheet.
    "@media (max-width: 480px) {",
    "  @keyframes umeia-panel-in-mobile {",
    "    from { opacity: 0; transform: translateY(28px) scale(1); }",
    "    to { opacity: 1; transform: translateY(0) scale(1); }",
    "  }",
    "  .umeia-panel.umeia-open { animation: umeia-panel-in-mobile .32s cubic-bezier(0.16, 1, 0.3, 1) both; }",
    "  .umeia-panel {",
    "    inset: 0; bottom: 0; right: 0; left: 0; top: 0;",
    "    width: 100%; max-width: 100%;",
    // dvh tracks the browser's dynamic toolbar; JS (syncMobileViewportHeight)
    // additionally pins this to visualViewport.height so the on-screen
    // keyboard doesn't leave the input row hidden below the fold.
    "    height: 100vh; max-height: 100vh;",
    "    height: 100dvh; max-height: 100dvh;",
    "    border-radius: 0;",
    "  }",
    "  .umeia-root.umeia-panel-open .umeia-bubble-wrap { display: none; }",
    // Toggled by JS (setKeyboardOpen, driven by syncMobileViewportHeight's
    // keyboard-shrink detection) once the on-screen keyboard is up: the
    // greeting line is dead space the visitor can't see anyway with the
    // input focused, and the floating quick-replies pill is one more thing
    // competing for the little room that's left above the keyboard — both
    // go away so the header reads as a single compact line and the message
    // list gets the space back.
    "  .umeia-kb-open .umeia-greeting { display: none; }",
    "  .umeia-kb-open .umeia-header { padding-bottom: 14px; }",
    "  .umeia-kb-open .umeia-qr-collapsed,",
    "  .umeia-kb-open .umeia-qr-collapsed-backdrop { display: none; }",
    "}",

    // Header — dark gradient, holds identity row + a persistent greeting.
    ".umeia-header {",
    // Explicit z-index (not just position:relative) so this whole header —
    // including the kebab dropdown menu inside it — paints above
    // .umeia-quickreplies, which has its own z-index:1 and a negative
    // top-margin that pulls it up into the header's box. Without this, the
    // header defaulted to the stacking-context equivalent of z-index:0 and
    // the quickreplies card silently intercepted clicks on the lower half
    // of the kebab menu (it was visible, just not the actual click target).
    "  position: relative; z-index: 2; overflow: hidden;",
    "  background: linear-gradient(155deg, #140b28 0%, color-mix(in srgb, " + ACCENT_COLOR + " 55%, #140b28 45%) 130%);",
    // Bottom padding must clear QR_PILL_HEIGHT/2 (26px, how far the collapsed
    // pill overlaps upward into the header — see positionQrCollapsedPill)
    // *plus* QR_BACKDROP_SHADOW_MARGIN_TOP (24px, how much further up its
    // backdrop reaches to hide the pill's own box-shadow) — 50px total. At
    // 46px this was 4px short, so the opaque backdrop clipped into the
    // bottom of the greeting's last line instead of landing on blank
    // padding, chopping off descenders right where the pill/backdrop sits.
    "  color: #fff; padding: 14px 16px 50px; flex-shrink: 0;",
    "}",
    ".umeia-header-pattern { position: absolute; inset: 0; z-index: 0; pointer-events: none; }",
    ".umeia-header-pattern svg { width: 100%; height: 100%; display: block; }",
    ".umeia-header-top { position: relative; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px; }",
    ".umeia-header-left { display: flex; align-items: center; gap: 10px; min-width: 0; }",
    ".umeia-header-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }",
    ".umeia-avatar-wrap { position: relative; width: 36px; height: 36px; flex-shrink: 0; }",
    ".umeia-avatar-wrap img { width: 36px; height: 36px; border-radius: 50%; object-fit: cover; display: block; }",
    ".umeia-header-name { font-weight: 700; font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".umeia-header-subtitle { font-size: 12px; color: rgba(255,255,255,.75); margin-top: 1px; display: flex; align-items: center; gap: 5px; }",
    ".umeia-header-subtitle::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: #2ecc71; display: inline-block; }",
    // Decorative "team is online" cluster — no real teammates behind this
    // single-bot setup, so it's just three tinted circles, matching the
    // reference's look without pretending there are staff accounts.
    ".umeia-team-cluster { display: flex; align-items: center; }",
    ".umeia-team-avatar {",
    "  width: 26px; height: 26px; border-radius: 50%; margin-left: -10px;",
    "  border: 2px solid color-mix(in srgb, " + ACCENT_COLOR + " 55%, #140b28 45%);",
    "  background-size: cover; background-position: center;",
    "}",
    ".umeia-team-avatar:first-child { margin-left: 0; }",
    ".umeia-kebab-wrap { position: relative; flex-shrink: 0; }",
    ".umeia-kebab {",
    // 22px was too small a tap target for what's the only way to reach
    // "reset conversation" — bumped to 32px (in line with .umeia-close's
    // 28px) without changing how big the ⋮ glyph itself reads.
    "  background: transparent; border: none; color: rgba(255,255,255,.85); font-size: 18px; cursor: pointer;",
    "  line-height: 1; width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0; letter-spacing: 1px;",
    "}",
    ".umeia-kebab:hover { background: rgba(255,255,255,.15); }",
    ".umeia-kebab-menu {",
    "  display: none; position: absolute; top: 28px; " + POSITION + ": 0; z-index: 5;",
    "  background: #fff; border-radius: 12px; box-shadow: 0 8px 28px rgba(20,10,50,.22); padding: 6px; min-width: 190px;",
    "}",
    ".umeia-kebab-menu.umeia-open { display: block; }",
    ".umeia-kebab-menu button {",
    "  display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 10px; border: none; background: none;",
    "  border-radius: 8px; font-size: 13px; color: #2a2440; cursor: pointer; text-align: left; font-family: inherit;",
    "}",
    ".umeia-kebab-menu button:hover { background: #f4f2fa; }",
    ".umeia-close {",
    "  background: rgba(255,255,255,.12); border: none; color: #fff; font-size: 18px; cursor: pointer;",
    "  line-height: 1; width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0;",
    "}",
    ".umeia-close:hover { background: rgba(255,255,255,.22); }",
    ".umeia-greeting { position: relative; z-index: 1; margin-top: 14px; }",
    ".umeia-greeting-title { font-size: 18px; font-weight: 700; }",
    ".umeia-greeting-sub { font-size: 13px; color: rgba(255,255,255,.8); margin-top: 3px; }",

    ".umeia-messages { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 12px; background: #f7f6fb; }",

    // Quick-reply (FAQ) card — pulled up by QR_PILL_HEIGHT/2 so its top edge
    // starts exactly where the collapsed "Agendar demo" pill's top edge ends
    // up (see .umeia-qr-collapsed below): both float half onto the header,
    // half onto the white messages list, so the card reads as already being
    // "in place" for where it collapses into. z-index 3 (above the header's
    // 2) so that top half actually paints over the header instead of being
    // hidden behind it. Its height is driven frame-by-frame from messages
    // scrollTop (see updateQrCollapse), not a CSS transition, so it scrubs
    // with the drag instead of animating on a delay. Collapses away to 0
    // (see QR_COLLAPSED_HEIGHT) since the pill lives outside this card
    // entirely once collapsed.
    ".umeia-quickreplies {",
    "  background: #fff; border-radius: 18px; box-shadow: 0 10px 30px rgba(20,10,50,0.18);",
    "  flex-shrink: 0; position: relative; z-index: 3; margin: -" + (QR_PILL_HEIGHT / 2) + "px 14px 0; overflow: hidden;",
    "}",
    ".umeia-qr-full { padding: 12px; }",
    // Deliberately its own element (sibling of .umeia-quickreplies, not a
    // child) so it can sit in its own stacking context above .umeia-header
    // (header is z-index 2; this is 3): the design calls for this pill to
    // float exactly astride the header/messages seam, half over the navy
    // header and half over the white messages list. `top` is set from JS
    // (positionQrCollapsedPill) to `headerHeight - QR_PILL_HEIGHT/2` since
    // header height varies with GREETING/DESCRIPTION length. It used to live
    // inside the quickreplies card and inherit that card's z-index (1, below
    // the header) — which meant its top half was always painted over by the
    // opaque header, regardless of how its own position/height were tuned.
    // Edge-to-edge (no side inset, unlike the pill's 14px) and shadow-less so
    // it fully occludes the pill's own box-shadow halo and rounded corners —
    // those alone leave slivers of whatever message row is scrolled up
    // underneath faintly visible. Sized/positioned in JS (positionQrCollapsedPill)
    // to cover the pill's box plus its shadow's reach on every edge. Opacity
    // is kept in lockstep with the pill's own (see updateQrCollapse/
    // collapseQuickReplies) so it's invisible whenever the pill is.
    ".umeia-qr-collapsed-backdrop {",
    "  position: absolute; left: 0; right: 0; z-index: 3; background: #f7f6fb;",
    "  opacity: 0; pointer-events: none;",
    "}",
    ".umeia-qr-collapsed {",
    "  position: absolute; left: 14px; right: 14px; height: " + QR_PILL_HEIGHT + "px; z-index: 3;",
    "  background: #fff; border-radius: 18px; box-shadow: 0 10px 30px rgba(20,10,50,0.18);",
    "  display: flex; align-items: center; gap: 10px; padding: 0 14px;",
    "  opacity: 0; cursor: pointer;",
    "}",
    ".umeia-qr-collapsed-icon {",
    "  width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0;",
    "  background: color-mix(in srgb, " + ACCENT_COLOR + " 14%, white); display: flex; align-items: center; justify-content: center;",
    "}",
    ".umeia-qr-collapsed-icon svg { width: 13px; height: 13px; fill: " + ACCENT_COLOR + "; }",
    ".umeia-qr-collapsed-label { flex: 1; font-size: 13px; font-weight: 600; color: #201f26; }",
    ".umeia-qr-title { font-size: 12px; font-weight: 700; color: #9a98a5; padding: 4px 6px 10px; }",
    ".umeia-qr-item {",
    "  width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px; border: none;",
    "  background: #f4f2fa; border-radius: 12px; cursor: pointer; text-align: left; font-family: inherit;",
    "  margin-bottom: 8px; transition: background .15s ease;",
    "}",
    ".umeia-qr-item:last-child { margin-bottom: 0; }",
    ".umeia-qr-item:hover { background: color-mix(in srgb, " + ACCENT_COLOR + " 10%, #f4f2fa); }",
    ".umeia-qr-icon {",
    "  width: 30px; height: 30px; border-radius: 50%; flex-shrink: 0;",
    "  background: #fff; display: flex; align-items: center; justify-content: center;",
    "}",
    ".umeia-qr-icon svg { width: 15px; height: 15px; fill: " + ACCENT_COLOR + "; }",
    ".umeia-qr-label { flex: 1; font-size: 13px; color: #201f26; }",
    ".umeia-qr-chevron { color: #c3c1cc; font-size: 16px; }",

    // Mobile-only bottom sheet listing every quick reply — opened by tapping
    // the collapsed "Acciones rápidas" pill instead of the scroll-driven
    // collapse desktop uses (see collapseQuickReplies/qrCollapsed's click
    // handler). Fixed-position siblings of .umeia-panel, not nested inside
    // it, so they cover the whole viewport regardless of the panel's own
    // overflow:hidden.
    ".umeia-qr-sheet-backdrop {",
    "  position: fixed; inset: 0; z-index: 2147483001; background: rgba(20,10,50,.45);",
    "  opacity: 0; pointer-events: none; transition: opacity .25s ease;",
    "}",
    ".umeia-qr-sheet-backdrop.umeia-open { opacity: 1; pointer-events: auto; }",
    ".umeia-qr-sheet {",
    "  position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483002;",
    "  background: #fff; border-radius: 20px 20px 0 0; padding: 10px 14px calc(env(safe-area-inset-bottom) + 14px);",
    "  max-height: 70vh; overflow-y: auto; transform: translateY(100%);",
    "  transition: transform .3s cubic-bezier(0.16, 1, 0.3, 1);",
    "}",
    ".umeia-qr-sheet.umeia-open { transform: translateY(0); }",
    ".umeia-qr-sheet-handle { width: 36px; height: 4px; border-radius: 2px; background: #e3e1eb; margin: 2px auto 12px; }",

    ".umeia-date-divider { text-align: center; font-size: 11.5px; color: #a9a7b3; flex-shrink: 0; }",

    ".umeia-row { display: flex; gap: 8px; align-items: flex-end; }",
    ".umeia-row-user { justify-content: flex-end; }",
    ".umeia-row-avatar { width: 24px; height: 24px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }",
    ".umeia-msg-col { display: flex; flex-direction: column; max-width: 78%; }",
    ".umeia-row-user .umeia-msg-col { align-items: flex-end; }",
    ".umeia-msg { padding: 9px 13px; border-radius: 16px; font-size: 14px; line-height: 1.45; white-space: pre-wrap; word-wrap: break-word; }",
    ".umeia-msg.umeia-bot { background: #fff; color: #201f26; border-bottom-left-radius: 4px; box-shadow: 0 1px 3px rgba(20,10,50,0.08); }",
    ".umeia-msg.umeia-user { background: " + ACCENT_COLOR + "; color: #fff; border-bottom-right-radius: 4px; }",
    ".umeia-caption { font-size: 11px; color: #a09eab; margin-top: 4px; padding: 0 4px; display: flex; align-items: center; gap: 3px; }",
    ".umeia-check { color: " + ACCENT_COLOR + "; }",
    ".umeia-error-row { align-self: center; }",
    ".umeia-msg.umeia-error { background: #fde8e8; color: #a41c1c; border-radius: 12px; }",
    ".umeia-typing { align-self: flex-start; font-size: 13px; color: #9a98a5; padding: 2px 8px 2px 32px; }",

    ".umeia-inputrow { display: flex; align-items: flex-end; gap: 8px; padding: 10px 12px; background: #fff; border-top: 1px solid #efedf5; flex-shrink: 0; }",
    ".umeia-pill {",
    "  flex: 1; display: flex; flex-direction: column; background: #f4f2fa; border-radius: 18px;",
    "  padding: 8px 14px; border: 1px solid transparent; transition: border-color .15s ease; min-width: 0;",
    "}",
    ".umeia-pill:focus-within { border-color: " + ACCENT_COLOR + "; }",
    ".umeia-pill input {",
    "  border: none; background: transparent; padding: 2px 0; font-size: 14px; outline: none; width: 100%;",
    "}",
    // iOS Safari (and some other mobile browsers) auto-zooms the page on
    // focusing any input with a computed font-size under 16px, as an
    // accessibility measure for legibility — visible as a small, jarring
    // zoom-in the instant you tap the message field. 16px sidesteps that
    // entirely; mobile-only so desktop's 14px is untouched. Placed after
    // the base rule above (same specificity) — a media query alone doesn't
    // win a specificity tie, only source order does, so this has to come
    // later in the stylesheet or it's silently overridden by the base rule.
    "@media (max-width: 480px) {",
    "  .umeia-pill input { font-size: 16px; }",
    "}",
    ".umeia-pill-icons { display: flex; align-items: center; gap: 12px; margin-top: 4px; position: relative; }",
    ".umeia-icon-btn {",
    "  background: transparent; border: none; padding: 0; cursor: pointer; color: #9a98a5;",
    "  display: flex; align-items: center; justify-content: center; width: 18px; height: 18px;",
    "}",
    ".umeia-icon-btn:hover { color: " + ACCENT_COLOR + "; }",
    ".umeia-icon-btn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }",
    // Emoji popover — anchored above the icon row since the input sits at
    // the bottom of the panel.
    ".umeia-emoji-picker {",
    "  position: absolute; bottom: 100%; left: -6px; margin-bottom: 8px; width: 300px; height: 320px;",
    "  background: #fff; border-radius: 14px; box-shadow: 0 8px 26px rgba(20,10,50,0.22);",
    "  display: none; flex-direction: column; overflow: hidden; z-index: 5;",
    "}",
    ".umeia-emoji-picker.umeia-open { display: flex; }",
    ".umeia-emoji-tabs { display: flex; justify-content: space-between; padding: 6px 6px 0; border-bottom: 1px solid #efedf5; flex-shrink: 0; }",
    ".umeia-emoji-tabs button {",
    "  background: transparent; border: none; border-bottom: 3px solid transparent; cursor: pointer;",
    "  font-size: 17px; line-height: 1; padding: 4px 2px 7px; flex: 1; filter: grayscale(1); opacity: 0.6;",
    "}",
    ".umeia-emoji-tabs button.umeia-active { filter: none; opacity: 1; border-bottom-color: " + ACCENT_COLOR + "; }",
    ".umeia-emoji-picker input.umeia-emoji-search {",
    "  margin: 8px 10px 4px; padding: 7px 12px; border: none; border-radius: 8px; background: #f0f2f5;",
    "  font: inherit; font-size: 14px; outline: none; flex-shrink: 0; width: auto;",
    "}",
    "@media (max-width: 480px) {",
    "  .umeia-emoji-picker input.umeia-emoji-search { font-size: 16px; }",
    "}",
    ".umeia-emoji-scroll { flex: 1; overflow-y: auto; padding: 0 8px 8px; overscroll-behavior: contain; }",
    ".umeia-emoji-section-title { font-size: 12px; color: #667781; padding: 10px 4px 4px; }",
    ".umeia-emoji-grid { display: grid; grid-template-columns: repeat(8, 1fr); }",
    ".umeia-emoji-grid button {",
    "  background: transparent; border: none; cursor: pointer; font-size: 24px; line-height: 1;",
    "  padding: 5px 0; border-radius: 8px;",
    "}",
    ".umeia-emoji-grid button:hover { background: #f0f2f5; }",
    ".umeia-emoji-empty { font-size: 13px; color: #667781; padding: 20px 4px; text-align: center; }",
    ".umeia-attach-chip {",
    "  display: none; align-items: center; gap: 6px; font-size: 12px; color: #6c6a76;",
    "  background: #f4f2fa; border-radius: 999px; padding: 4px 8px 4px 10px; margin-top: 4px; max-width: 100%;",
    "}",
    ".umeia-attach-chip.umeia-open { display: inline-flex; }",
    ".umeia-attach-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 160px; }",
    ".umeia-attach-chip button {",
    "  background: transparent; border: none; cursor: pointer; color: #9a98a5; font-size: 14px; line-height: 1; padding: 0;",
    "}",
    ".umeia-send {",
    "  width: 38px; height: 38px; border-radius: 50%; border: none; cursor: pointer; flex-shrink: 0;",
    "  background: " + ACCENT_COLOR + "; display: flex; align-items: center; justify-content: center;",
    "  transition: transform .1s ease, opacity .15s ease;",
    "}",
    ".umeia-send:hover:not(:disabled) { transform: scale(1.05); }",
    ".umeia-send:disabled { opacity: 0.5; cursor: default; }",
    ".umeia-send svg { width: 15px; height: 15px; fill: #fff; margin-left: -1px; }",

    ".umeia-footer { text-align: center; font-size: 11px; color: #b3b1bd; padding: 6px 0 10px; background: #fff; flex-shrink: 0; }",
    ".umeia-footer a { color: #b3b1bd; }",

    // Voice card (data-voice-agent-id) — takes the launcher's place: while
    // it's showing (.umeia-voice-card-on on root) the round "U" button is
    // hidden, so there's only ever one floating thing. Its × minimizes it
    // back to the plain launcher (calls are still one tap away from the
    // panel header's phone button). Lives inside .umeia-bubble-wrap so the
    // mobile ".umeia-panel-open .umeia-bubble-wrap" rule hides it with the
    // rest; desktop needs its own rule since the panel opens over that spot.
    ".umeia-voice-card {",
    "  position: absolute; bottom: 0; " + POSITION + ": 0; z-index: 3; width: 300px; max-width: calc(100vw - 40px);",
    "  background: linear-gradient(155deg, #140b28 0%, #0d0a18 100%); color: #fff; border-radius: 22px;",
    "  padding: 14px; box-shadow: 0 12px 34px rgba(20,10,50,.35); border: 1px solid rgba(255,255,255,.06);",
    "  display: none; animation: umeia-panel-in .32s cubic-bezier(0.16, 1, 0.3, 1) both;",
    "}",
    ".umeia-root.umeia-voice-card-on .umeia-voice-card { display: block; }",
    ".umeia-root.umeia-voice-card-on .umeia-bubble,",
    ".umeia-root.umeia-voice-card-on .umeia-bubble-glow,",
    ".umeia-root.umeia-voice-card-on .umeia-bubble-dot { display: none; }",
    ".umeia-root.umeia-panel-open .umeia-voice-card { display: none; }",
    ".umeia-voice-close {",
    "  position: absolute; top: 8px; " + (POSITION === "right" ? "right" : "left") + ": 8px; width: 20px; height: 20px; border-radius: 50%;",
    "  border: none; background: rgba(255,255,255,.08); color: rgba(255,255,255,.6); font-size: 13px; line-height: 1;",
    "  cursor: pointer; padding: 0; display: flex; align-items: center; justify-content: center;",
    "}",
    ".umeia-voice-close:hover { background: rgba(255,255,255,.16); color: #fff; }",
    ".umeia-voice-top { display: flex; align-items: center; gap: 12px; padding-right: 18px; }",
    // Swirling orb — shared by the card and the in-panel call bar, where it
    // also pulses with the call's audio volume (see voiceVolumeLoop).
    ".umeia-voice-orb {",
    "  width: 46px; height: 46px; border-radius: 50%; position: relative; overflow: hidden; flex-shrink: 0;",
    "  background: conic-gradient(from 0deg, #2a1170, " + ACCENT_COLOR + ", #f0c8ff, " + ACCENT_COLOR + ", #3d1a9e, #c86bff, #2a1170);",
    "  animation: umeia-orb-spin 7s linear infinite; transition: transform .08s linear;",
    "  box-shadow: 0 0 18px color-mix(in srgb, " + ACCENT_COLOR + " 55%, transparent);",
    "}",
    ".umeia-voice-orb::after {",
    "  content: ''; position: absolute; inset: 0; border-radius: 50%;",
    "  background: radial-gradient(circle at 35% 30%, rgba(255,255,255,.55) 0%, rgba(255,255,255,0) 45%);",
    "}",
    "@keyframes umeia-orb-spin { to { rotate: 360deg; } }",
    "@media (prefers-reduced-motion: reduce) { .umeia-voice-orb { animation: none; } }",
    ".umeia-voice-title { font-size: 15px; font-weight: 600; line-height: 1.3; }",
    ".umeia-voice-actions { display: flex; align-items: center; gap: 10px; margin-top: 12px; }",
    ".umeia-voice-call {",
    "  flex: 1; height: 46px; border: none; border-radius: 999px; cursor: pointer; font-family: inherit;",
    "  background: " + ACCENT_COLOR + "; color: #fff; font-size: 15px; font-weight: 600;",
    "  display: flex; align-items: center; justify-content: center; gap: 8px; transition: filter .15s ease;",
    "}",
    ".umeia-voice-call:hover { filter: brightness(1.1); }",
    ".umeia-voice-call svg { width: 18px; height: 18px; fill: #fff; }",
    ".umeia-voice-chat {",
    "  width: 46px; height: 46px; border-radius: 50%; flex-shrink: 0; cursor: pointer; padding: 0;",
    "  background: transparent; border: 1px solid rgba(255,255,255,.18); display: flex; align-items: center; justify-content: center;",
    "}",
    ".umeia-voice-chat:hover { background: rgba(255,255,255,.08); }",
    ".umeia-voice-chat svg { width: 20px; height: 20px; fill: #fff; }",

    // Phone button in the panel header (next to the kebab).
    ".umeia-call-btn {",
    "  width: 28px; height: 28px; border-radius: 50%; border: none; cursor: pointer; padding: 0; flex-shrink: 0;",
    "  background: rgba(255,255,255,.12); display: flex; align-items: center; justify-content: center;",
    "}",
    ".umeia-call-btn:hover { background: rgba(255,255,255,.22); }",
    ".umeia-call-btn svg { width: 14px; height: 14px; fill: #fff; }",
    ".umeia-in-call .umeia-call-btn { display: none; }",

    // In-panel call bar — replaces the input row for the call's duration.
    ".umeia-callbar {",
    "  display: none; align-items: center; gap: 12px; padding: 12px 14px; flex-shrink: 0;",
    "  background: linear-gradient(155deg, #140b28 0%, #0d0a18 100%); color: #fff;",
    "}",
    ".umeia-in-call .umeia-inputrow { display: none; }",
    ".umeia-in-call .umeia-callbar { display: flex; }",
    ".umeia-callbar .umeia-voice-orb { width: 40px; height: 40px; animation-duration: 2.2s; }",
    ".umeia-callbar-text { flex: 1; min-width: 0; }",
    ".umeia-callbar-name { font-size: 14px; font-weight: 600; }",
    ".umeia-callbar-status { font-size: 12.5px; color: rgba(255,255,255,.7); margin-top: 2px; }",
    ".umeia-callbar-hangup {",
    "  width: 44px; height: 44px; border-radius: 50%; border: none; cursor: pointer; padding: 0; flex-shrink: 0;",
    "  background: #e5484d; display: flex; align-items: center; justify-content: center;",
    "}",
    ".umeia-callbar-hangup:hover { filter: brightness(1.1); }",
    ".umeia-callbar-hangup svg { width: 18px; height: 18px; fill: #fff; transform: rotate(135deg); }",
    ".umeia-call-divider { text-align: center; font-size: 11.5px; color: #a9a7b3; flex-shrink: 0; }",

    // data-theme="whatsapp" — familiar messaging-app look.
    ".umeia-wa .umeia-header { background: #008069; padding: 10px 16px; overflow: visible; }",
    ".umeia-wa .umeia-header-pattern, .umeia-wa .umeia-greeting { display: none; }",
    ".umeia-wa .umeia-avatar-wrap, .umeia-wa .umeia-avatar-wrap img { width: 40px; height: 40px; }",
    ".umeia-wa .umeia-header-name { font-size: 16px; font-weight: 600; }",
    ".umeia-wa .umeia-header-subtitle { font-size: 13px; color: rgba(255,255,255,.82); }",
    ".umeia-wa .umeia-header-subtitle::before { display: none; }",
    ".umeia-wa .umeia-messages { background: #efeae2 url(\"data:image/svg+xml;utf8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22200%22 viewBox=%220 0 200 200%22%3E%3Cg fill=%22none%22 stroke=%22%23ddd5c9%22 stroke-width=%221.1%22 stroke-linecap=%22round%22 stroke-linejoin=%22round%22%3E%3Cg transform=%22translate%2814.2 12.5%29 rotate%28-30%29 scale%280.62%29%22%3E%3Ccircle r=%2210%22/%3E%3Cpath d=%22M0-4l3.8 2.8-1.5 4.4h-4.6l-1.5-4.4z%22/%3E%3Cpath d=%22M0-4V-10M3.8-1.2l6-1.8M2.3 3.2l3.7 5M-2.3 3.2l-3.7 5M-3.8-1.2l-6-1.8%22/%3E%3C/g%3E%3Cg transform=%22translate%2814.2 212.5%29 rotate%28-30%29 scale%280.62%29%22%3E%3Ccircle r=%2210%22/%3E%3Cpath d=%22M0-4l3.8 2.8-1.5 4.4h-4.6l-1.5-4.4z%22/%3E%3Cpath d=%22M0-4V-10M3.8-1.2l6-1.8M2.3 3.2l3.7 5M-2.3 3.2l-3.7 5M-3.8-1.2l-6-1.8%22/%3E%3C/g%3E%3Cg transform=%22translate%28214.2 12.5%29 rotate%28-30%29 scale%280.62%29%22%3E%3Ccircle r=%2210%22/%3E%3Cpath d=%22M0-4l3.8 2.8-1.5 4.4h-4.6l-1.5-4.4z%22/%3E%3Cpath d=%22M0-4V-10M3.8-1.2l6-1.8M2.3 3.2l3.7 5M-2.3 3.2l-3.7 5M-3.8-1.2l-6-1.8%22/%3E%3C/g%3E%3Cg transform=%22translate%28214.2 212.5%29 rotate%28-30%29 scale%280.62%29%22%3E%3Ccircle r=%2210%22/%3E%3Cpath d=%22M0-4l3.8 2.8-1.5 4.4h-4.6l-1.5-4.4z%22/%3E%3Cpath d=%22M0-4V-10M3.8-1.2l6-1.8M2.3 3.2l3.7 5M-2.3 3.2l-3.7 5M-3.8-1.2l-6-1.8%22/%3E%3C/g%3E%3Cg transform=%22translate%2854.5 11.8%29 rotate%28-30%29 scale%280.78%29%22%3E%3Ccircle cx=%22-4%22 cy=%222%22 r=%226%22/%3E%3Cpath d=%22M-1-4h13v6H2%22/%3E%3Cpath d=%22M12-4v-3%22/%3E%3C/g%3E%3Cg transform=%22translate%2854.5 211.8%29 rotate%28-30%29 scale%280.78%29%22%3E%3Ccircle cx=%22-4%22 cy=%222%22 r=%226%22/%3E%3Cpath d=%22M-1-4h13v6H2%22/%3E%3Cpath d=%22M12-4v-3%22/%3E%3C/g%3E%3Cg transform=%22translate%2879.3 11.7%29 rotate%28-30%29 scale%280.62%29%22%3E%3Cpath d=%22M-7-9h14v6q0 7-7 7t-7-7z%22/%3E%3Cpath d=%22M-7-6h-4q0 6 5 6M7-6h4q0 6-5 6M0 4v5M-5 9h10%22/%3E%3C/g%3E%3Cg transform=%22translate%2879.3 211.7%29 rotate%28-30%29 scale%280.62%29%22%3E%3Cpath d=%22M-7-9h14v6q0 7-7 7t-7-7z%22/%3E%3Cpath d=%22M-7-6h-4q0 6 5 6M7-6h4q0 6-5 6M0 4v5M-5 9h10%22/%3E%3C/g%3E%3Cg transform=%22translate%28110.9 15.8%29 rotate%28-30%29 scale%280.62%29%22%3E%3Cpath d=%22M-13 7V-7h26V7%22/%3E%3Cpath d=%22M-13-1h26M-6-7V7M1-7V7M7-7V7%22/%3E%3C/g%3E%3Cg transform=%22translate%28151.8 17.7%29 rotate%2810%29 scale%280.78%29%22%3E%3Cpath d=%22M-10 6l6-12 5 8 4-5 5 9z%22/%3E%3C/g%3E%3Cg transform=%22translate%28181.9 22.4%29 rotate%2810%29 scale%280.62%29%22%3E%3Cpath d=%22M0 8s-9-5-9-11a5 5 0 0 1 9-2 5 5 0 0 1 9 2c0 6-9 11-9 11z%22/%3E%3C/g%3E%3Cg transform=%22translate%2830.4 45.7%29 rotate%2810%29 scale%280.7%29%22%3E%3Ccircle r=%228%22/%3E%3Cpath d=%22M0-8v16M-8 0h16%22/%3E%3C/g%3E%3Cg transform=%22translate%2867.5 52.2%29 rotate%2810%29 scale%280.78%29%22%3E%3Cpath d=%22M-8 9V-6l8-4 8 4v15%22/%3E%3Cpath d=%22M-3 9V2h6v7%22/%3E%3C/g%3E%3Cg transform=%22translate%28101.9 48.5%29 rotate%2822%29 scale%280.62%29%22%3E%3Cpath d=%22M-9-2h18M-9 3h18M-4-7v15M4-7v15%22/%3E%3C/g%3E%3Cg transform=%22translate%28134.2 51.4%29 rotate%2822%29 scale%280.78%29%22%3E%3Cpath d=%22M-13-2L0-8l13 6L0 4z%22/%3E%3Cpath d=%22M-7 1v6q7 4 14 0V1%22/%3E%3Cpath d=%22M13-2v8%22/%3E%3C/g%3E%3Cg transform=%22translate%28165.7 47.8%29 rotate%280%29 scale%280.7%29%22%3E%3Cpath d=%22M0-9l2.6 5.6 6 .7-4.5 4.1 1.2 6L0 4.4-5.3 7.4l1.2-6-4.5-4.1 6-.7z%22/%3E%3C/g%3E%3Cg transform=%22translate%28197.2 53.5%29 rotate%2835%29 scale%280.62%29%22%3E%3Cpath d=%22M-11-8h22v12H-2l-6 5v-5h-3z%22/%3E%3C/g%3E%3Cg transform=%22translate%28-2.8 53.5%29 rotate%2835%29 scale%280.62%29%22%3E%3Cpath d=%22M-11-8h22v12H-2l-6 5v-5h-3z%22/%3E%3C/g%3E%3Cg transform=%22translate%2810.8 80.9%29 rotate%28-8%29 scale%280.78%29%22%3E%3Crect x=%22-7%22 y=%22-10%22 width=%2214%22 height=%2220%22 rx=%222%22/%3E%3Cpath d=%22M-3 7h6%22/%3E%3C/g%3E%3Cg transform=%22translate%28210.8 80.9%29 rotate%28-8%29 scale%280.78%29%22%3E%3Crect x=%22-7%22 y=%22-10%22 width=%2214%22 height=%2220%22 rx=%222%22/%3E%3Cpath d=%22M-3 7h6%22/%3E%3C/g%3E%3Cg transform=%22translate%2849.3 84.6%29 rotate%28-30%29 scale%280.78%29%22%3E%3Cpath d=%22M0 8s-9-5-9-11a5 5 0 0 1 9-2 5 5 0 0 1 9 2c0 6-9 11-9 11z%22/%3E%3C/g%3E%3Cg transform=%22translate%2882.2 86.4%29 rotate%280%29 scale%280.7%29%22%3E%3Ccircle r=%228%22/%3E%3Cpath d=%22M0-8v16M-8 0h16%22/%3E%3C/g%3E%3Cg transform=%22translate%28110.2 85.4%29 rotate%2810%29 scale%280.7%29%22%3E%3Cpath d=%22M-8 9V-6l8-4 8 4v15%22/%3E%3Cpath d=%22M-3 9V2h6v7%22/%3E%3C/g%3E%3Cg transform=%22translate%28147.8 81.5%29 rotate%2810%29 scale%280.7%29%22%3E%3Cpath d=%22M-12-7q6-3 12 0v15q-6-3-12 0z%22/%3E%3Cpath d=%22M12-7q-6-3-12 0v15q6-3 12 0z%22/%3E%3C/g%3E%3Cg transform=%22translate%28177.3 78.5%29 rotate%280%29 scale%280.78%29%22%3E%3Ccircle cx=%22-4%22 cy=%222%22 r=%226%22/%3E%3Cpath d=%22M-1-4h13v6H2%22/%3E%3Cpath d=%22M12-4v-3%22/%3E%3C/g%3E%3Cg transform=%22translate%2835.6 111.4%29 rotate%28-8%29 scale%280.78%29%22%3E%3Cpath d=%22M-12-3h20l5 3-5 3h-20z%22/%3E%3Cpath d=%22M-8-3v6%22/%3E%3C/g%3E%3Cg transform=%22translate%2867.8 118.8%29 rotate%28-8%29 scale%280.78%29%22%3E%3Cpath d=%22M-13 7V-7h26V7%22/%3E%3Cpath d=%22M-13-1h26M-6-7V7M1-7V7M7-7V7%22/%3E%3C/g%3E%3Cg transform=%22translate%2898.4 118.7%29 rotate%280%29 scale%280.7%29%22%3E%3Crect x=%22-7%22 y=%22-10%22 width=%2214%22 height=%2220%22 rx=%222%22/%3E%3Cpath d=%22M-3 7h6%22/%3E%3C/g%3E%3Cg transform=%22translate%28128.7 112.1%29 rotate%28-18%29 scale%280.7%29%22%3E%3Cpath d=%22M-10 6l6-12 5 8 4-5 5 9z%22/%3E%3C/g%3E%3Cg transform=%22translate%28161.5 113.6%29 rotate%2835%29 scale%280.7%29%22%3E%3Cpath d=%22M0 8s-9-5-9-11a5 5 0 0 1 9-2 5 5 0 0 1 9 2c0 6-9 11-9 11z%22/%3E%3C/g%3E%3Cg transform=%22translate%28194.1 116.1%29 rotate%28-8%29 scale%280.62%29%22%3E%3Cpath d=%22M-8 9V-6l8-4 8 4v15%22/%3E%3Cpath d=%22M-3 9V2h6v7%22/%3E%3C/g%3E%3Cg transform=%22translate%28-5.9 116.1%29 rotate%28-8%29 scale%280.62%29%22%3E%3Cpath d=%22M-8 9V-6l8-4 8 4v15%22/%3E%3Cpath d=%22M-3 9V2h6v7%22/%3E%3C/g%3E%3Cg transform=%22translate%2821.1 154.4%29 rotate%2822%29 scale%280.7%29%22%3E%3Cpath d=%22M-12-7q6-3 12 0v15q-6-3-12 0z%22/%3E%3Cpath d=%22M12-7q-6-3-12 0v15q6-3 12 0z%22/%3E%3C/g%3E%3Cg transform=%22translate%2856.8 152.2%29 rotate%28-18%29 scale%280.62%29%22%3E%3Ccircle cx=%22-4%22 cy=%222%22 r=%226%22/%3E%3Cpath d=%22M-1-4h13v6H2%22/%3E%3Cpath d=%22M12-4v-3%22/%3E%3C/g%3E%3Cg transform=%22translate%2877.5 145.8%29 rotate%28-18%29 scale%280.62%29%22%3E%3Cpath d=%22M-12-3h20l5 3-5 3h-20z%22/%3E%3Cpath d=%22M-8-3v6%22/%3E%3C/g%3E%3Cg transform=%22translate%28116.5 151.1%29 rotate%28-8%29 scale%280.62%29%22%3E%3Cpath d=%22M-13 7V-7h26V7%22/%3E%3Cpath d=%22M-13-1h26M-6-7V7M1-7V7M7-7V7%22/%3E%3C/g%3E%3Cg transform=%22translate%28145.0 150.4%29 rotate%2810%29 scale%280.7%29%22%3E%3Crect x=%22-7%22 y=%22-10%22 width=%2214%22 height=%2220%22 rx=%222%22/%3E%3Cpath d=%22M-3 7h6%22/%3E%3C/g%3E%3Cg transform=%22translate%28189.7 152.3%29 rotate%2810%29 scale%280.78%29%22%3E%3Ccircle r=%228%22/%3E%3Cpath d=%22M0-8v16M-8 0h16%22/%3E%3C/g%3E%3Cg transform=%22translate%28-10.3 152.3%29 rotate%2810%29 scale%280.78%29%22%3E%3Ccircle r=%228%22/%3E%3Cpath d=%22M0-8v16M-8 0h16%22/%3E%3C/g%3E%3Cg transform=%22translate%2835.8 178.0%29 rotate%2835%29 scale%280.78%29%22%3E%3Ccircle r=%2210%22/%3E%3Cpath d=%22M0-4l3.8 2.8-1.5 4.4h-4.6l-1.5-4.4z%22/%3E%3Cpath d=%22M0-4V-10M3.8-1.2l6-1.8M2.3 3.2l3.7 5M-2.3 3.2l-3.7 5M-3.8-1.2l-6-1.8%22/%3E%3C/g%3E%3Cg transform=%22translate%2865.2 182.1%29 rotate%280%29 scale%280.78%29%22%3E%3Ccircle cx=%22-4%22 cy=%222%22 r=%226%22/%3E%3Cpath d=%22M-1-4h13v6H2%22/%3E%3Cpath d=%22M12-4v-3%22/%3E%3C/g%3E%3Cg transform=%22translate%2898.6 179.6%29 rotate%280%29 scale%280.62%29%22%3E%3Cpath d=%22M0-9l2.6 5.6 6 .7-4.5 4.1 1.2 6L0 4.4-5.3 7.4l1.2-6-4.5-4.1 6-.7z%22/%3E%3C/g%3E%3Cg transform=%22translate%28127.9 184.5%29 rotate%28-30%29 scale%280.78%29%22%3E%3Cpath d=%22M-12-3h20l5 3-5 3h-20z%22/%3E%3Cpath d=%22M-8-3v6%22/%3E%3C/g%3E%3Cg transform=%22translate%28161.8 178.6%29 rotate%2810%29 scale%280.62%29%22%3E%3Cpath d=%22M-7-9h14v6q0 7-7 7t-7-7z%22/%3E%3Cpath d=%22M-7-6h-4q0 6 5 6M7-6h4q0 6-5 6M0 4v5M-5 9h10%22/%3E%3C/g%3E%3Cg transform=%22translate%28194.0 179.8%29 rotate%28-18%29 scale%280.78%29%22%3E%3Cpath d=%22M-13 7V-7h26V7%22/%3E%3Cpath d=%22M-13-1h26M-6-7V7M1-7V7M7-7V7%22/%3E%3C/g%3E%3Cg transform=%22translate%28-6.0 179.8%29 rotate%28-18%29 scale%280.78%29%22%3E%3Cpath d=%22M-13 7V-7h26V7%22/%3E%3Cpath d=%22M-13-1h26M-6-7V7M1-7V7M7-7V7%22/%3E%3C/g%3E%3Ccircle cx=%2250.5%22 cy=%2269.5%22 r=%221.1%22/%3E%3Ccircle cx=%2272.8%22 cy=%2224.6%22 r=%221.1%22/%3E%3Ccircle cx=%22169.8%22 cy=%22198.6%22 r=%221.1%22/%3E%3Ccircle cx=%2293.2%22 cy=%2296.8%22 r=%221.1%22/%3E%3Ccircle cx=%2217.2%22 cy=%2220.4%22 r=%221.1%22/%3E%3Ccircle cx=%2268.5%22 cy=%2253.0%22 r=%221.1%22/%3E%3Ccircle cx=%22165.8%22 cy=%2232.3%22 r=%221.1%22/%3E%3Ccircle cx=%224.6%22 cy=%22190.2%22 r=%221.1%22/%3E%3Ccircle cx=%22105.7%22 cy=%2229.3%22 r=%221.1%22/%3E%3Ccircle cx=%22108.6%22 cy=%225.4%22 r=%221.1%22/%3E%3Ccircle cx=%22105.6%22 cy=%22195.7%22 r=%221.1%22/%3E%3Ccircle cx=%22172.7%22 cy=%22139.2%22 r=%221.1%22/%3E%3Ccircle cx=%2252.2%22 cy=%2273.3%22 r=%221.1%22/%3E%3Ccircle cx=%2233.4%22 cy=%22154.4%22 r=%221.1%22/%3E%3C/g%3E%3C/svg%3E\") repeat; padding: 12px 5%; gap: 6px; }",
    ".umeia-wa .umeia-row-avatar { display: none; }",
    // data-message-avatar: avatar once per run of bot messages; options and typing align with the bubbles.
    ".umeia-wa-avatars .umeia-row { gap: 12px; }",
    ".umeia-wa.umeia-wa-avatars .umeia-row-avatar { display: block; width: 32px; height: 32px; align-self: flex-start; background: #fff; }",
    ".umeia-wa-avatars .umeia-row-agent .umeia-row-avatar, .umeia-wa-avatars .umeia-row-bot + .umeia-row-bot .umeia-row-avatar { visibility: hidden; }",
    ".umeia-wa.umeia-wa-avatars .umeia-options { margin-left: 44px; width: min(calc(82% - 44px), 380px); }",
    ".umeia-wa.umeia-wa-avatars .umeia-typing { margin-left: 44px; }",
    ".umeia-msg.umeia-msg-has-image { width: 320px; max-width: 100%; box-sizing: border-box; padding-top: 3px; }",
    ".umeia-msg-image { display: block; width: calc(100% + 6px); margin: 0 -3px 6px -6px; border-radius: 6px; aspect-ratio: 800 / 599; object-fit: cover; background: #eef3f8; }",
    ".umeia-wa .umeia-msg-col { max-width: 82%; }",
    ".umeia-wa .umeia-msg {",
    "  position: relative; color: #111b21; font-size: 14.5px; line-height: 1.4; border-radius: 8px;",
    "  padding: 6px 8px 8px 9px; box-shadow: 0 1px .5px rgba(11,20,26,.13);",
    "}",
    ".umeia-wa .umeia-msg.umeia-bot { background: #fff; border-top-left-radius: 0; }",
    ".umeia-wa .umeia-msg.umeia-user { background: #d9fdd3; color: #111b21; border-top-right-radius: 0; border-bottom-right-radius: 8px; }",
    ".umeia-wa .umeia-msg.umeia-bot::before, .umeia-wa .umeia-msg.umeia-user::before {",
    "  content: ''; position: absolute; top: 0; width: 8px; height: 13px;",
    "}",
    ".umeia-wa .umeia-msg.umeia-bot::before { left: -8px; background: linear-gradient(to bottom left, #fff 50%, transparent 50%); }",
    ".umeia-wa .umeia-msg.umeia-user::before { right: -8px; background: linear-gradient(to bottom right, #d9fdd3 50%, transparent 50%); }",
    ".umeia-wa .umeia-caption { display: none; }",
    ".umeia-wa-meta { float: right; margin: 8px 0 -4px 12px; font-size: 11px; color: #667781; white-space: nowrap; line-height: 1; }",
    ".umeia-wa-ticks { color: #53bdeb; margin-left: 3px; letter-spacing: -3px; }",
    ".umeia-wa-author { display: block; font-size: 12.5px; font-weight: 600; color: #1f7aec; margin-bottom: 2px; }",
    ".umeia-msg a { color: #027eb5; text-decoration: underline; word-break: break-all; }",
    ".umeia-msg.umeia-user a { color: inherit; }",
    ".umeia-wa .umeia-msg.umeia-user a { color: #027eb5; }",
    ".umeia-wa .umeia-date-divider {",
    "  align-self: center; background: #fff; color: #54656f; font-size: 12.5px; padding: 5px 12px;",
    "  border-radius: 8px; box-shadow: 0 1px .5px rgba(11,20,26,.13); margin-bottom: 6px;",
    "}",
    ".umeia-wa .umeia-options { padding-left: 0; align-items: stretch; gap: 3px; width: min(82%, 380px); margin-top: -3px; }",
    ".umeia-wa .umeia-option {",
    "  background: #fff; border: none; border-radius: 8px; color: #027eb5; text-align: center; font-weight: 500;",
    "  font-size: 14.5px; padding: 10px 12px; box-shadow: 0 1px .5px rgba(11,20,26,.13);",
    "}",
    ".umeia-wa .umeia-option:hover { background: #f5f6f6; }",
    ".umeia-wa .umeia-typing {",
    "  display: flex; align-items: center; gap: 4px; align-self: flex-start; background: #fff; border-radius: 8px;",
    "  border-top-left-radius: 0; padding: 12px 14px; box-shadow: 0 1px .5px rgba(11,20,26,.13);",
    "}",
    ".umeia-dot { width: 7px; height: 7px; border-radius: 50%; background: #8696a0; animation: umeia-dot 1.2s ease-in-out infinite; }",
    ".umeia-dot:nth-child(2) { animation-delay: .15s; }",
    ".umeia-dot:nth-child(3) { animation-delay: .3s; }",
    "@keyframes umeia-dot { 0%, 60%, 100% { transform: translateY(0); opacity: .5; } 30% { transform: translateY(-4px); opacity: 1; } }",
    "@media (prefers-reduced-motion: reduce) { .umeia-dot { animation: none; } }",
    ".umeia-wa .umeia-inputrow { background: #f0f2f5; border-top: none; padding: 8px 12px; align-items: center; }",
    ".umeia-wa .umeia-pill { flex-direction: row; align-items: center; gap: 10px; background: #fff; border: none; border-radius: 24px; padding: 9px 14px; }",
    ".umeia-wa .umeia-pill:focus-within { border-color: transparent; }",
    ".umeia-wa .umeia-pill-icons { order: -1; margin-top: 0; gap: 10px; }",
    // Emoji panel spans the chat's width above the input bar, as in WhatsApp.
    ".umeia-wa .umeia-inputrow { position: relative; }",
    ".umeia-wa .umeia-pill-icons { position: static; }",
    ".umeia-wa .umeia-emoji-picker { left: 0; right: 0; width: auto; margin-bottom: 0; border-radius: 0; box-shadow: 0 -1px 3px rgba(11,20,26,0.12); }",
    ".umeia-wa .umeia-emoji-tabs button.umeia-active { border-bottom-color: #00a884; }",
    ".umeia-wa .umeia-icon-btn { color: #54656f; }",
    ".umeia-wa .umeia-send { background: #00a884; width: 44px; height: 44px; }",
    ".umeia-wa .umeia-footer { background: #f0f2f5; }",

    // Menu choices under the last bot message (data.options).
    ".umeia-options { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding-left: 32px; flex-shrink: 0; }",
    ".umeia-option {",
    "  font: inherit; font-size: 13.5px; font-weight: 600; text-align: left; cursor: pointer; max-width: 100%;",
    "  padding: 8px 14px; border-radius: 999px; background: #fff; color: " + ACCENT_COLOR + ";",
    "  border: 1.5px solid color-mix(in srgb, " + ACCENT_COLOR + " 35%, transparent); transition: background .15s ease, border-color .15s ease;",
    "}",
    ".umeia-option:hover { background: color-mix(in srgb, " + ACCENT_COLOR + " 8%, #fff); border-color: " + ACCENT_COLOR + "; }",

    // The whatsapp theme answers with the menu's own buttons, not the FAQ card.
    ".umeia-wa .umeia-quickreplies, .umeia-wa .umeia-qr-collapsed, .umeia-wa .umeia-qr-collapsed-backdrop { display: none !important; }",

    // data-mode="page": the chat is the page.
    ".umeia-page .umeia-bubble-wrap, .umeia-page .umeia-close, .umeia-page .umeia-quickreplies,",
    ".umeia-page .umeia-qr-collapsed, .umeia-page .umeia-qr-collapsed-backdrop, .umeia-page .umeia-voice-card { display: none !important; }",
    ".umeia-page .umeia-panel {",
    "  top: 0; bottom: 0; left: 0; right: 0; margin: 0 auto; width: 100%; max-width: 760px;",
    "  height: 100vh; max-height: 100vh; height: 100dvh; max-height: 100dvh; border-radius: 0; animation: none !important;",
    "}",
    "@media (min-width: 761px) { .umeia-page .umeia-panel { box-shadow: 0 0 0 1px rgba(20,10,50,.06), 0 12px 40px rgba(20,10,50,.12); } }"
  ].join("\n");

  var host = document.createElement("div");
  host.id = "umeia-widget-host";
  document.body.appendChild(host);
  var shadow = host.attachShadow({ mode: "open" });

  var style = document.createElement("style");
  style.textContent = css;
  shadow.appendChild(style);

  var root = document.createElement("div");
  root.className = "umeia-root" + (PAGE_MODE ? " umeia-page" : "") + (WA_THEME ? " umeia-wa" : "") + (MESSAGE_AVATAR ? " umeia-wa-avatars" : "");
  shadow.appendChild(root);

  // "logo" (default) keeps the current Umeia-mark photo, sized to fill the
  // circle via object-fit:cover. "chat" is a plain speech-bubble glyph for
  // tenants that don't want Umeia's own branding on a widget embedded on
  // their site — centered and sized down (see .umeia-bubble-svg) rather than
  // stretched edge-to-edge like the logo photo.
  function bubbleIconHtml() {
    if (BUBBLE_ICON === "chat") {
      return '<svg class="umeia-bubble-svg" viewBox="0 0 24 24">' + QR_ICONS.chat + "</svg>";
    }
    return '<img src="' + LOGO_SRC + '" alt="" />';
  }

  var bubbleWrap = document.createElement("div");
  bubbleWrap.className = "umeia-bubble-wrap";
  bubbleWrap.innerHTML =
    '<div class="umeia-bubble-glow"></div>' +
    '<button class="umeia-bubble" aria-label="Abrir chat">' + bubbleIconHtml() + "</button>" +
    '<span class="umeia-bubble-dot"></span>' +
    (GREET_BUBBLE
      ? '<div class="umeia-greet-bubble" role="button" tabindex="0">' +
        '  <span class="umeia-greet-bubble-text">' + GREET_BUBBLE + "</span>" +
        '  <button class="umeia-greet-bubble-close" type="button" aria-label="Cerrar mensaje">×</button>' +
        "</div>"
      : "");
  root.appendChild(bubbleWrap);
  var bubble = bubbleWrap.querySelector(".umeia-bubble");
  var greetBubble = bubbleWrap.querySelector(".umeia-greet-bubble");
  var greetBubbleClose = bubbleWrap.querySelector(".umeia-greet-bubble-close");

  var PHONE_ICON =
    '<svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1L6.6 10.8z"/></svg>';

  var voiceCard = null;
  if (VOICE_AGENT_ID) {
    voiceCard = document.createElement("div");
    voiceCard.className = "umeia-voice-card";
    voiceCard.innerHTML =
      '<button class="umeia-voice-close" type="button" aria-label="Cerrar">×</button>' +
      '<div class="umeia-voice-top">' +
      '  <div class="umeia-voice-orb"></div>' +
      '  <div class="umeia-voice-title">' + VOICE_CTA + "</div>" +
      "</div>" +
      '<div class="umeia-voice-actions">' +
      '  <button class="umeia-voice-call" type="button">' + PHONE_ICON + '<span>Hablar ahora</span></button>' +
      '  <button class="umeia-voice-chat" type="button" aria-label="Abrir chat"><svg viewBox="0 0 24 24">' + QR_ICONS.chat + "</svg></button>" +
      "</div>";
    bubbleWrap.appendChild(voiceCard);
  }

  function quickReplyHtml() {
    return QUICK_REPLIES.map(function (qr, idx) {
      return (
        '<button class="umeia-qr-item" data-qr-index="' + idx + '">' +
        '  <span class="umeia-qr-icon"><svg viewBox="0 0 24 24">' + (QR_ICONS[qr.icon] || QR_ICONS.chat) + "</svg></span>" +
        '  <span class="umeia-qr-label">' + qr.label + "</span>" +
        '  <span class="umeia-qr-chevron">›</span>' +
        "</button>"
      );
    }).join("");
  }

  // Full emoji set (Unicode ≤ 14, so older phones don't show empty boxes),
  // in WhatsApp's category order. Space-separated: emojis are multi-codepoint.
  var EMOJI_GROUPS = {
    smileys: "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 🫠 😉 😊 😇 🥰 😍 🤩 😘 😗 ☺️ 😚 😙 🥲 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🫢 🫣 🤫 🤔 🫡 🤐 🤨 😐️ 😑 😶 🫥 😶‍🌫️ 😏 😒 🙄 😬 😮‍💨 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 😵‍💫 🤯 🤠 🥳 🥸 😎 🤓 🧐 😕 🫤 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👺 👻 👽️ 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾 🙈 🙉 🙊 💌 💘 💝 💖 💗 💓 💞 💕 💟 ❣️ 💔 ❤️‍🔥 ❤️‍🩹 ❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 💋 💯 💢 💥 💫 💦 💨 🕳️ 💬 👁️‍🗨️ 🗨️ 🗯️ 💭 💤 👋 🤚 🖐️ ✋️ 🖖 🫱 🫲 🫳 🫴 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈️ 👉️ 👆️ 🖕 👇️ ☝️ 🫵 👍️ 👎️ ✊️ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🦿 🦵 🦶 👂️ 🦻 👃 🧠 🫀 🫁 🦷 🦴 👀 👁️ 👅 👄 🫦 👶 🧒 👦 👧 🧑 👱 👨 🧔 🧔‍♂️ 🧔‍♀️ 👨‍🦰 👨‍🦱 👨‍🦳 👨‍🦲 👩 👩‍🦰 🧑‍🦰 👩‍🦱 🧑‍🦱 👩‍🦳 🧑‍🦳 👩‍🦲 🧑‍🦲 👱‍♀️ 👱‍♂️ 🧓 👴 👵 🙍 🙍‍♂️ 🙍‍♀️ 🙎 🙎‍♂️ 🙎‍♀️ 🙅 🙅‍♂️ 🙅‍♀️ 🙆 🙆‍♂️ 🙆‍♀️ 💁 💁‍♂️ 💁‍♀️ 🙋 🙋‍♂️ 🙋‍♀️ 🧏 🧏‍♂️ 🧏‍♀️ 🙇 🙇‍♂️ 🙇‍♀️ 🤦 🤦‍♂️ 🤦‍♀️ 🤷 🤷‍♂️ 🤷‍♀️ 🧑‍⚕️ 👨‍⚕️ 👩‍⚕️ 🧑‍🎓 👨‍🎓 👩‍🎓 🧑‍🏫 👨‍🏫 👩‍🏫 🧑‍⚖️ 👨‍⚖️ 👩‍⚖️ 🧑‍🌾 👨‍🌾 👩‍🌾 🧑‍🍳 👨‍🍳 👩‍🍳 🧑‍🔧 👨‍🔧 👩‍🔧 🧑‍🏭 👨‍🏭 👩‍🏭 🧑‍💼 👨‍💼 👩‍💼 🧑‍🔬 👨‍🔬 👩‍🔬 🧑‍💻 👨‍💻 👩‍💻 🧑‍🎤 👨‍🎤 👩‍🎤 🧑‍🎨 👨‍🎨 👩‍🎨 🧑‍✈️ 👨‍✈️ 👩‍✈️ 🧑‍🚀 👨‍🚀 👩‍🚀 🧑‍🚒 👨‍🚒 👩‍🚒 👮 👮‍♂️ 👮‍♀️ 🕵️ 🕵️‍♂️ 🕵️‍♀️ 💂 💂‍♂️ 💂‍♀️ 🥷 👷 👷‍♂️ 👷‍♀️ 🫅 🤴 👸 👳 👳‍♂️ 👳‍♀️ 👲 🧕 🤵 🤵‍♂️ 🤵‍♀️ 👰 👰‍♂️ 👰‍♀️ 🤰 🫃 🫄 🤱 👩‍🍼 👨‍🍼 🧑‍🍼 👼 🎅 🤶 🧑‍🎄 🦸 🦸‍♂️ 🦸‍♀️ 🦹 🦹‍♂️ 🦹‍♀️ 🧙 🧙‍♂️ 🧙‍♀️ 🧚 🧚‍♂️ 🧚‍♀️ 🧛 🧛‍♂️ 🧛‍♀️ 🧜 🧜‍♂️ 🧜‍♀️ 🧝 🧝‍♂️ 🧝‍♀️ 🧞 🧞‍♂️ 🧞‍♀️ 🧟 🧟‍♂️ 🧟‍♀️ 🧌 💆 💆‍♂️ 💆‍♀️ 💇 💇‍♂️ 💇‍♀️ 🚶 🚶‍♂️ 🚶‍♀️ 🧍 🧍‍♂️ 🧍‍♀️ 🧎 🧎‍♂️ 🧎‍♀️ 🧑‍🦯 👨‍🦯 👩‍🦯 🧑‍🦼 👨‍🦼 👩‍🦼 🧑‍🦽 👨‍🦽 👩‍🦽 🏃 🏃‍♂️ 🏃‍♀️ 💃 🕺 🕴️ 👯 👯‍♂️ 👯‍♀️ 🧖 🧖‍♂️ 🧖‍♀️ 🧗 🧗‍♂️ 🧗‍♀️ 🤺 🏇 ⛷️ 🏂️ 🏌️ 🏌️‍♂️ 🏌️‍♀️ 🏄️ 🏄‍♂️ 🏄‍♀️ 🚣 🚣‍♂️ 🚣‍♀️ 🏊️ 🏊‍♂️ 🏊‍♀️ ⛹️ ⛹️‍♂️ ⛹️‍♀️ 🏋️ 🏋️‍♂️ 🏋️‍♀️ 🚴 🚴‍♂️ 🚴‍♀️ 🚵 🚵‍♂️ 🚵‍♀️ 🤸 🤸‍♂️ 🤸‍♀️ 🤼 🤼‍♂️ 🤼‍♀️ 🤽 🤽‍♂️ 🤽‍♀️ 🤾 🤾‍♂️ 🤾‍♀️ 🤹 🤹‍♂️ 🤹‍♀️ 🧘 🧘‍♂️ 🧘‍♀️ 🛀 🛌 🧑‍🤝‍🧑 👭 👫 👬 💏 👩‍❤️‍💋‍👨 👨‍❤️‍💋‍👨 👩‍❤️‍💋‍👩 💑 👩‍❤️‍👨 👨‍❤️‍👨 👩‍❤️‍👩 👨‍👩‍👦 👨‍👩‍👧 👨‍👩‍👧‍👦 👨‍👩‍👦‍👦 👨‍👩‍👧‍👧 👨‍👨‍👦 👨‍👨‍👧 👨‍👨‍👧‍👦 👨‍👨‍👦‍👦 👨‍👨‍👧‍👧 👩‍👩‍👦 👩‍👩‍👧 👩‍👩‍👧‍👦 👩‍👩‍👦‍👦 👩‍👩‍👧‍👧 👨‍👦 👨‍👦‍👦 👨‍👧 👨‍👧‍👦 👨‍👧‍👧 👩‍👦 👩‍👦‍👦 👩‍👧 👩‍👧‍👦 👩‍👧‍👧 🗣️ 👤 👥 🫂 👪️ 👣",
    animals: "🐵 🐒 🦍 🦧 🐶 🐕️ 🦮 🐕‍🦺 🐩 🐺 🦊 🦝 🐱 🐈️ 🐈‍⬛ 🦁 🐯 🐅 🐆 🐴 🐎 🦄 🦓 🦌 🦬 🐮 🐂 🐃 🐄 🐷 🐖 🐗 🐽 🐏 🐑 🐐 🐪 🐫 🦙 🦒 🐘 🦣 🦏 🦛 🐭 🐁 🐀 🐹 🐰 🐇 🐿️ 🦫 🦔 🦇 🐻 🐻‍❄️ 🐨 🐼 🦥 🦦 🦨 🦘 🦡 🐾 🦃 🐔 🐓 🐣 🐤 🐥 🐦️ 🐧 🕊️ 🦅 🦆 🦢 🦉 🦤 🪶 🦩 🦚 🦜 🐸 🐊 🐢 🦎 🐍 🐲 🐉 🦕 🦖 🐳 🐋 🐬 🦭 🐟️ 🐠 🐡 🦈 🐙 🐚 🪸 🐌 🦋 🐛 🐜 🐝 🪲 🐞 🦗 🪳 🕷️ 🕸️ 🦂 🦟 🪰 🪱 🦠 💐 🌸 💮 🪷 🏵️ 🌹 🥀 🌺 🌻 🌼 🌷 🌱 🪴 🌲 🌳 🌴 🌵 🌾 🌿 ☘️ 🍀 🍁 🍂 🍃 🪹 🪺 🍄",
    food: "🍇 🍈 🍉 🍊 🍋 🍌 🍍 🥭 🍎 🍏 🍐 🍑 🍒 🍓 🫐 🥝 🍅 🫒 🥥 🥑 🍆 🥔 🥕 🌽 🌶️ 🫑 🥒 🥬 🥦 🧄 🧅 🥜 🫘 🌰 🍞 🥐 🥖 🫓 🥨 🥯 🥞 🧇 🧀 🍖 🍗 🥩 🥓 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🫔 🥙 🧆 🥚 🍳 🥘 🍲 🫕 🥣 🥗 🍿 🧈 🧂 🥫 🍱 🍘 🍙 🍚 🍛 🍜 🍝 🍠 🍢 🍣 🍤 🍥 🥮 🍡 🥟 🥠 🥡 🦀 🦞 🦐 🦑 🦪 🍦 🍧 🍨 🍩 🍪 🎂 🍰 🧁 🥧 🍫 🍬 🍭 🍮 🍯 🍼 🥛 ☕️ 🫖 🍵 🍶 🍾 🍷 🍸️ 🍹 🍺 🍻 🥂 🥃 🫗 🥤 🧋 🧃 🧉 🧊 🥢 🍽️ 🍴 🥄 🔪 🫙 🏺",
    activity: "🎃 🎄 🎆 🎇 🧨 ✨️ 🎈 🎉 🎊 🎋 🎍 🎎 🎏 🎐 🎑 🧧 🎀 🎁 🎗️ 🎟️ 🎫 🎖️ 🏆️ 🏅 🥇 🥈 🥉 ⚽️ ⚾️ 🥎 🏀 🏐 🏈 🏉 🎾 🥏 🎳 🏏 🏑 🏒 🥍 🏓 🏸 🥊 🥋 🥅 ⛳️ ⛸️ 🎣 🤿 🎽 🎿 🛷 🥌 🎯 🪀 🪁 🔫 🎱 🔮 🪄 🎮️ 🕹️ 🎰 🎲 🧩 🧸 🪅 🪩 🪆 ♠️ ♥️ ♦️ ♣️ ♟️ 🃏 🀄️ 🎴 🎭️ 🖼️ 🎨 🧵 🪡 🧶 🪢",
    travel: "🌍️ 🌎️ 🌏️ 🌐 🗺️ 🗾 🧭 🏔️ ⛰️ 🌋 🗻 🏕️ 🏖️ 🏜️ 🏝️ 🏞️ 🏟️ 🏛️ 🏗️ 🧱 🪨 🪵 🛖 🏘️ 🏚️ 🏠️ 🏡 🏢 🏣 🏤 🏥 🏦 🏨 🏩 🏪 🏫 🏬 🏭️ 🏯 🏰 💒 🗼 🗽 ⛪️ 🕌 🛕 🕍 ⛩️ 🕋 ⛲️ ⛺️ 🌁 🌃 🏙️ 🌄 🌅 🌆 🌇 🌉 ♨️ 🎠 🛝 🎡 🎢 💈 🎪 🚂 🚃 🚄 🚅 🚆 🚇️ 🚈 🚉 🚊 🚝 🚞 🚋 🚌 🚍️ 🚎 🚐 🚑️ 🚒 🚓 🚔️ 🚕 🚖 🚗 🚘️ 🚙 🛻 🚚 🚛 🚜 🏎️ 🏍️ 🛵 🦽 🦼 🛺 🚲️ 🛴 🛹 🛼 🚏 🛣️ 🛤️ 🛢️ ⛽️ 🛞 🚨 🚥 🚦 🛑 🚧 ⚓️ 🛟 ⛵️ 🛶 🚤 🛳️ ⛴️ 🛥️ 🚢 ✈️ 🛩️ 🛫 🛬 🪂 💺 🚁 🚟 🚠 🚡 🛰️ 🚀 🛸 🛎️ 🧳 ⌛️ ⏳️ ⌚️ ⏰️ ⏱️ ⏲️ 🕰️ 🕛️ 🕧️ 🕐️ 🕜️ 🕑️ 🕝️ 🕒️ 🕞️ 🕓️ 🕟️ 🕔️ 🕠️ 🕕️ 🕡️ 🕖️ 🕢️ 🕗️ 🕣️ 🕘️ 🕤️ 🕙️ 🕥️ 🕚️ 🕦️ 🌑 🌒 🌓 🌔 🌕️ 🌖 🌗 🌘 🌙 🌚 🌛 🌜️ 🌡️ ☀️ 🌝 🌞 🪐 ⭐️ 🌟 🌠 🌌 ☁️ ⛅️ ⛈️ 🌤️ 🌥️ 🌦️ 🌧️ 🌨️ 🌩️ 🌪️ 🌫️ 🌬️ 🌀 🌈 🌂 ☂️ ☔️ ⛱️ ⚡️ ❄️ ☃️ ⛄️ ☄️ 🔥 💧 🌊",
    objects: "👓️ 🕶️ 🥽 🥼 🦺 👔 👕 👖 🧣 🧤 🧥 🧦 👗 👘 🥻 🩱 🩲 🩳 👙 👚 👛 👜 👝 🛍️ 🎒 🩴 👞 👟 🥾 🥿 👠 👡 🩰 👢 👑 👒 🎩 🎓️ 🧢 🪖 ⛑️ 📿 💄 💍 💎 🔇 🔈️ 🔉 🔊 📢 📣 📯 🔔 🔕 🎼 🎵 🎶 🎙️ 🎚️ 🎛️ 🎤 🎧️ 📻️ 🎷 🪗 🎸 🎹 🎺 🎻 🪕 🥁 🪘 📱 📲 ☎️ 📞 📟️ 📠 🔋 🪫 🔌 💻️ 🖥️ 🖨️ ⌨️ 🖱️ 🖲️ 💽 💾 💿️ 📀 🧮 🎥 🎞️ 📽️ 🎬️ 📺️ 📷️ 📸 📹️ 📼 🔍️ 🔎 🕯️ 💡 🔦 🏮 🪔 📔 📕 📖 📗 📘 📙 📚️ 📓 📒 📃 📜 📄 📰 🗞️ 📑 🔖 🏷️ 💰️ 🪙 💴 💵 💶 💷 💸 💳️ 🧾 💹 ✉️ 📧 📨 📩 📤️ 📥️ 📦️ 📫️ 📪️ 📬️ 📭️ 📮 🗳️ ✏️ ✒️ 🖋️ 🖊️ 🖌️ 🖍️ 📝 💼 📁 📂 🗂️ 📅 📆 🗒️ 🗓️ 📇 📈 📉 📊 📋️ 📌 📍 📎 🖇️ 📏 📐 ✂️ 🗃️ 🗄️ 🗑️ 🔒️ 🔓️ 🔏 🔐 🔑 🗝️ 🔨 🪓 ⛏️ ⚒️ 🛠️ 🗡️ ⚔️ 💣️ 🪃 🏹 🛡️ 🪚 🔧 🪛 🔩 ⚙️ 🗜️ ⚖️ 🦯 🔗 ⛓️ 🪝 🧰 🧲 🪜 ⚗️ 🧪 🧫 🧬 🔬 🔭 📡 💉 🩸 💊 🩹 🩼 🩺 🩻 🚪 🛗 🪞 🪟 🛏️ 🛋️ 🪑 🚽 🪠 🚿 🛁 🪤 🪒 🧴 🧷 🧹 🧺 🧻 🪣 🧼 🫧 🪥 🧽 🧯 🛒 🚬 ⚰️ 🪦 ⚱️ 🧿 🪬 🗿 🪧 🪪",
    symbols: "🏧 🚮 🚰 ♿️ 🚹️ 🚺️ 🚻 🚼️ 🚾 🛂 🛃 🛄 🛅 ⚠️ 🚸 ⛔️ 🚫 🚳 🚭️ 🚯 🚱 🚷 📵 🔞 ☢️ ☣️ ⬆️ ↗️ ➡️ ↘️ ⬇️ ↙️ ⬅️ ↖️ ↕️ ↔️ ↩️ ↪️ ⤴️ ⤵️ 🔃 🔄 🔙 🔚 🔛 🔜 🔝 🛐 ⚛️ 🕉️ ✡️ ☸️ ☯️ ✝️ ☦️ ☪️ ☮️ 🕎 🔯 ♈️ ♉️ ♊️ ♋️ ♌️ ♍️ ♎️ ♏️ ♐️ ♑️ ♒️ ♓️ ⛎️ 🔀 🔁 🔂 ▶️ ⏩️ ⏭️ ⏯️ ◀️ ⏪️ ⏮️ 🔼 ⏫️ 🔽 ⏬️ ⏸️ ⏹️ ⏺️ ⏏️ 🎦 🔅 🔆 📶 📳 📴 ♀️ ♂️ ⚧️ ✖️ ➕️ ➖️ ➗️ 🟰 ♾️ ‼️ ⁉️ ❓️ ❔️ ❕️ ❗️ 〰️ 💱 💲 ⚕️ ♻️ ⚜️ 🔱 📛 🔰 ⭕️ ✅️ ☑️ ✔️ ❌️ ❎️ ➰️ ➿️ 〽️ ✳️ ✴️ ❇️ ©️ ®️ ™️ #️⃣ *️⃣ 0️⃣ 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ 6️⃣ 7️⃣ 8️⃣ 9️⃣ 🔟 🔠 🔡 🔢 🔣 🔤 🅰️ 🆎 🅱️ 🆑 🆒 🆓 ℹ️ 🆔 Ⓜ️ 🆕 🆖 🅾️ 🆗 🅿️ 🆘 🆙 🆚 🈁 🈂️ 🈷️ 🈶 🈯️ 🉐 🈹 🈚️ 🈲 🉑 🈸 🈴 🈳 ㊗️ ㊙️ 🈺 🈵 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫️ ⚪️ 🟥 🟧 🟨 🟩 🟦 🟪 🟫 ⬛️ ⬜️ ◼️ ◻️ ◾️ ◽️ ▪️ ▫️ 🔶 🔷 🔸 🔹 🔺 🔻 💠 🔘 🔳 🔲",
    flags: "🏁 🚩 🎌 🏴 🏳️ 🏳️‍🌈 🏳️‍⚧️ 🏴‍☠️ 🇦🇨 🇦🇩 🇦🇪 🇦🇫 🇦🇬 🇦🇮 🇦🇱 🇦🇲 🇦🇴 🇦🇶 🇦🇷 🇦🇸 🇦🇹 🇦🇺 🇦🇼 🇦🇽 🇦🇿 🇧🇦 🇧🇧 🇧🇩 🇧🇪 🇧🇫 🇧🇬 🇧🇭 🇧🇮 🇧🇯 🇧🇱 🇧🇲 🇧🇳 🇧🇴 🇧🇶 🇧🇷 🇧🇸 🇧🇹 🇧🇻 🇧🇼 🇧🇾 🇧🇿 🇨🇦 🇨🇨 🇨🇩 🇨🇫 🇨🇬 🇨🇭 🇨🇮 🇨🇰 🇨🇱 🇨🇲 🇨🇳 🇨🇴 🇨🇵 🇨🇷 🇨🇺 🇨🇻 🇨🇼 🇨🇽 🇨🇾 🇨🇿 🇩🇪 🇩🇬 🇩🇯 🇩🇰 🇩🇲 🇩🇴 🇩🇿 🇪🇦 🇪🇨 🇪🇪 🇪🇬 🇪🇭 🇪🇷 🇪🇸 🇪🇹 🇪🇺 🇫🇮 🇫🇯 🇫🇰 🇫🇲 🇫🇴 🇫🇷 🇬🇦 🇬🇧 🇬🇩 🇬🇪 🇬🇫 🇬🇬 🇬🇭 🇬🇮 🇬🇱 🇬🇲 🇬🇳 🇬🇵 🇬🇶 🇬🇷 🇬🇸 🇬🇹 🇬🇺 🇬🇼 🇬🇾 🇭🇰 🇭🇲 🇭🇳 🇭🇷 🇭🇹 🇭🇺 🇮🇨 🇮🇩 🇮🇪 🇮🇱 🇮🇲 🇮🇳 🇮🇴 🇮🇶 🇮🇷 🇮🇸 🇮🇹 🇯🇪 🇯🇲 🇯🇴 🇯🇵 🇰🇪 🇰🇬 🇰🇭 🇰🇮 🇰🇲 🇰🇳 🇰🇵 🇰🇷 🇰🇼 🇰🇾 🇰🇿 🇱🇦 🇱🇧 🇱🇨 🇱🇮 🇱🇰 🇱🇷 🇱🇸 🇱🇹 🇱🇺 🇱🇻 🇱🇾 🇲🇦 🇲🇨 🇲🇩 🇲🇪 🇲🇫 🇲🇬 🇲🇭 🇲🇰 🇲🇱 🇲🇲 🇲🇳 🇲🇴 🇲🇵 🇲🇶 🇲🇷 🇲🇸 🇲🇹 🇲🇺 🇲🇻 🇲🇼 🇲🇽 🇲🇾 🇲🇿 🇳🇦 🇳🇨 🇳🇪 🇳🇫 🇳🇬 🇳🇮 🇳🇱 🇳🇴 🇳🇵 🇳🇷 🇳🇺 🇳🇿 🇴🇲 🇵🇦 🇵🇪 🇵🇫 🇵🇬 🇵🇭 🇵🇰 🇵🇱 🇵🇲 🇵🇳 🇵🇷 🇵🇸 🇵🇹 🇵🇼 🇵🇾 🇶🇦 🇷🇪 🇷🇴 🇷🇸 🇷🇺 🇷🇼 🇸🇦 🇸🇧 🇸🇨 🇸🇩 🇸🇪 🇸🇬 🇸🇭 🇸🇮 🇸🇯 🇸🇰 🇸🇱 🇸🇲 🇸🇳 🇸🇴 🇸🇷 🇸🇸 🇸🇹 🇸🇻 🇸🇽 🇸🇾 🇸🇿 🇹🇦 🇹🇨 🇹🇩 🇹🇫 🇹🇬 🇹🇭 🇹🇯 🇹🇰 🇹🇱 🇹🇲 🇹🇳 🇹🇴 🇹🇷 🇹🇹 🇹🇻 🇹🇼 🇹🇿 🇺🇦 🇺🇬 🇺🇲 🇺🇳 🇺🇸 🇺🇾 🇺🇿 🇻🇦 🇻🇨 🇻🇪 🇻🇬 🇻🇮 🇻🇳 🇻🇺 🇼🇫 🇼🇸 🇽🇰 🇾🇪 🇾🇹 🇿🇦 🇿🇲 🇿🇼 🏴󠁧󠁢󠁥󠁮󠁧󠁿 🏴󠁧󠁢󠁳󠁣󠁴󠁿 🏴󠁧󠁢󠁷󠁬󠁳󠁿"
  };
  var EMOJI_TABS = [
    { id: "recent", icon: "🕘", label: "Recientes" },
    { id: "smileys", icon: "😀", label: "Emoticonos y personas" },
    { id: "animals", icon: "🐻", label: "Animales y naturaleza" },
    { id: "food", icon: "🍔", label: "Comida y bebida" },
    { id: "activity", icon: "⚽", label: "Actividades" },
    { id: "travel", icon: "🚗", label: "Viajes y lugares" },
    { id: "objects", icon: "💡", label: "Objetos" },
    { id: "symbols", icon: "🔣", label: "Símbolos" },
    { id: "flags", icon: "🏳️", label: "Banderas" }
  ];
  var EMOJI_RECENT_KEY = "umeia_emoji_recent";
  // Spanish names for search, next to widget.js; fetched on first search.
  var EMOJI_INDEX_URL = (scriptTag.src || "").replace(/[^/]*$/, "") + "emoji-es.json";

  function emojiButtons(list) {
    return list.map(function (e) {
      return '<button type="button" data-emoji="' + e + '">' + e + "</button>";
    }).join("");
  }

  function emojiPickerHtml() {
    return (
      '<div class="umeia-emoji-tabs">' +
      EMOJI_TABS.map(function (t) {
        return '<button type="button" data-emoji-tab="' + t.id + '" title="' + t.label + '" aria-label="' + t.label + '">' + t.icon + "</button>";
      }).join("") +
      "</div>" +
      '<input type="text" class="umeia-emoji-search" placeholder="Buscar emoji" aria-label="Buscar emoji" />' +
      '<div class="umeia-emoji-scroll"></div>'
    );
  }

  var panel = document.createElement("div");
  panel.className = "umeia-panel";
  panel.innerHTML =
    '<div class="umeia-header">' +
    '  <div class="umeia-header-pattern">' + HEADER_PATTERN_SVG + "</div>" +
    '  <div class="umeia-header-top">' +
    '    <div class="umeia-header-left">' +
    '      <div class="umeia-avatar-wrap">' +
    '        <img src="' + (AVATAR_URL || LOGO_SRC) + '" alt="" />' +
    "      </div>" +
    '      <div class="umeia-header-text">' +
    '        <div class="umeia-header-name">' + TITLE + "</div>" +
    '        <div class="umeia-header-subtitle">' + SUBTITLE + "</div>" +
    "      </div>" +
    "    </div>" +
    '    <div class="umeia-header-right">' +
    (HIDE_TEAM
      ? ""
      : '      <div class="umeia-team-cluster">' +
        '        <span class="umeia-team-avatar" style="background-image:url(' + TEAM_AVATAR_1 + ')"></span>' +
        '        <span class="umeia-team-avatar" style="background-image:url(' + TEAM_AVATAR_2 + ')"></span>' +
        '        <span class="umeia-team-avatar" style="background-image:url(' + TEAM_AVATAR_3 + ')"></span>' +
        "      </div>") +
    (VOICE_AGENT_ID
      ? '      <button class="umeia-call-btn" type="button" aria-label="Hablar con ' + VOICE_NAME + '">' + PHONE_ICON + "</button>"
      : "") +
    '      <div class="umeia-kebab-wrap">' +
    '        <button class="umeia-kebab" aria-label="Opciones">⋮</button>' +
    '        <div class="umeia-kebab-menu">' +
    '          <button class="umeia-reset-btn" type="button">🔄 Reiniciar conversación</button>' +
    "        </div>" +
    "      </div>" +
    '      <button class="umeia-close" aria-label="Cerrar chat">×</button>' +
    "    </div>" +
    "  </div>" +
    '  <div class="umeia-greeting">' +
    '    <div class="umeia-greeting-title">' + GREETING + "</div>" +
    (DESCRIPTION ? '<div class="umeia-greeting-sub">' + DESCRIPTION + "</div>" : "") +
    "  </div>" +
    "</div>" +
    '<div class="umeia-quickreplies">' +
    '  <div class="umeia-qr-full">' +
    '    <div class="umeia-qr-title">' + QR_TITLE + "</div>" +
    quickReplyHtml() +
    "  </div>" +
    "</div>" +
    // Plain, edge-to-edge, shadow-less backdrop painted directly behind the
    // pill (see .umeia-qr-collapsed-backdrop CSS) so whatever message row
    // the visitor has scrolled up under the pill is fully hidden rather than
    // showing faintly through the pill's own rounded corners and box-shadow
    // halo — see positionQrCollapsedPill for its sizing.
    '<div class="umeia-qr-collapsed-backdrop"></div>' +
    // Sibling of .umeia-quickreplies (not nested inside it) so it can sit in
    // its own stacking context above .umeia-header — see the CSS comment on
    // .umeia-qr-collapsed for why. Its `top` is set from JS (see
    // positionQrCollapsedPill) since it depends on the header's actual
    // rendered height, which varies with GREETING/DESCRIPTION length.
    '<div class="umeia-qr-collapsed">' +
    '  <span class="umeia-qr-collapsed-icon"><svg viewBox="0 0 24 24">' + (QR_ICONS[DEMO_ICON] || QR_ICONS.calendar) + "</svg></span>" +
    '  <span class="umeia-qr-collapsed-label">' + DEMO_LABEL + "</span>" +
    '  <span class="umeia-qr-chevron">›</span>' +
    "</div>" +
    '<div class="umeia-messages">' +
    '  <div class="umeia-date-divider">Hoy</div>' +
    "</div>" +
    '<div class="umeia-inputrow">' +
    '  <div class="umeia-pill">' +
    '    <input type="text" placeholder="Escribí tu mensaje..." />' +
    '    <div class="umeia-attach-chip">' +
    "      <span></span>" +
    '      <button type="button" aria-label="Quitar archivo">×</button>' +
    "    </div>" +
    '    <div class="umeia-pill-icons">' +
    '      <button class="umeia-emoji-btn umeia-icon-btn" type="button" aria-label="Emojis">' +
    '        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8.5 10.5h.01M15.5 10.5h.01"/><path d="M8 14.5c1 1.2 2.4 1.8 4 1.8s3-.6 4-1.8"/></svg>' +
    "      </button>" +
    '      <div class="umeia-emoji-picker">' + emojiPickerHtml() + "</div>" +
    '      <button class="umeia-attach-btn umeia-icon-btn" type="button" aria-label="Adjuntar archivo">' +
    '        <svg viewBox="0 0 24 24"><path d="M16.5 6.5l-7.6 7.6a3 3 0 104.24 4.24l7.07-7.07a5 5 0 10-7.07-7.07L5.5 12.5a7 7 0 109.9 9.9"/></svg>' +
    "      </button>" +
    '      <input type="file" class="umeia-file-input" style="display:none" />' +
    "    </div>" +
    "  </div>" +
    '  <button class="umeia-send" aria-label="Enviar">' +
    '    <svg viewBox="0 0 24 24"><path d="M2 21l21-9L2 3v7l15 2-15 2z"/></svg>' +
    "  </button>" +
    "</div>" +
    // Takes the input row's place while a voice call is live (see
    // .umeia-in-call) — the transcript keeps filling the message list above.
    (VOICE_AGENT_ID
      ? '<div class="umeia-callbar">' +
        '  <div class="umeia-callbar-orb umeia-voice-orb"></div>' +
        '  <div class="umeia-callbar-text">' +
        '    <div class="umeia-callbar-name">' + VOICE_NAME + "</div>" +
        '    <div class="umeia-callbar-status" aria-live="polite">Conectando…</div>' +
        "  </div>" +
        '  <button class="umeia-callbar-hangup" type="button" aria-label="Colgar">' + PHONE_ICON + "</button>" +
        "</div>"
      : "") +
    '<div class="umeia-footer">Powered by <a href="https://umeia.io" target="_blank" rel="noopener">Umeia</a></div>';
  root.appendChild(panel);

  var qrSheetBackdrop = document.createElement("div");
  qrSheetBackdrop.className = "umeia-qr-sheet-backdrop";
  root.appendChild(qrSheetBackdrop);

  var qrSheet = document.createElement("div");
  qrSheet.className = "umeia-qr-sheet";
  qrSheet.innerHTML =
    '<div class="umeia-qr-sheet-handle"></div>' +
    '<div class="umeia-qr-title">' + QR_TITLE + "</div>" +
    quickReplyHtml();
  root.appendChild(qrSheet);

  function openQrSheet() {
    qrSheetBackdrop.classList.add("umeia-open");
    qrSheet.classList.add("umeia-open");
  }
  function closeQrSheet() {
    qrSheetBackdrop.classList.remove("umeia-open");
    qrSheet.classList.remove("umeia-open");
  }
  qrSheetBackdrop.addEventListener("click", closeQrSheet);

  var messagesEl = panel.querySelector(".umeia-messages");
  var inputEl = panel.querySelector("input");
  var sendBtn = panel.querySelector(".umeia-send");
  var closeBtn = panel.querySelector(".umeia-close");
  var header = panel.querySelector(".umeia-header");
  var qrCard = panel.querySelector(".umeia-quickreplies");
  var qrFull = panel.querySelector(".umeia-qr-full");
  var qrCollapsed = panel.querySelector(".umeia-qr-collapsed");
  var qrCollapsedBackdrop = panel.querySelector(".umeia-qr-collapsed-backdrop");
  var qrCollapsedIcon = panel.querySelector(".umeia-qr-collapsed-icon");
  var qrCollapsedLabel = panel.querySelector(".umeia-qr-collapsed-label");
  var emojiBtn = panel.querySelector(".umeia-emoji-btn");
  var emojiPicker = panel.querySelector(".umeia-emoji-picker");
  var attachBtn = panel.querySelector(".umeia-attach-btn");
  var fileInput = panel.querySelector(".umeia-file-input");
  var attachChip = panel.querySelector(".umeia-attach-chip");
  var kebabBtn = panel.querySelector(".umeia-kebab");
  var kebabMenu = panel.querySelector(".umeia-kebab-menu");
  var resetBtn = panel.querySelector(".umeia-reset-btn");

  var LINK_KEY = STORAGE_PREFIX + "link_token";
  var AGENT_AFTER_KEY = STORAGE_PREFIX + "agent_after";
  var linkToken = null;
  var openedFromLink = false;
  var campaign = null;
  try {
    linkToken = localStorage.getItem(LINK_KEY);
    var pageParams = new URLSearchParams(location.search);
    var urlToken = pageParams.get("t");
    if (urlToken) {
      openedFromLink = true;
      if (urlToken !== linkToken) {
        // A new personal link starts its own conversation.
        [CONVERSATION_KEY, TRANSCRIPT_KEY, GREETED_KEY, AGENT_AFTER_KEY].forEach(function (k) {
          localStorage.removeItem(k);
        });
        localStorage.setItem(LINK_KEY, urlToken);
        linkToken = urlToken;
      }
      pageParams.delete("t");
      var rest = pageParams.toString();
      history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    }
    pageParams.forEach(function (value, key) {
      if (key.indexOf("utm_") === 0 && value) {
        campaign = campaign || {};
        campaign[key] = value;
      }
    });
  } catch (e) { /* storage or URL API unavailable — plain anonymous session */ }

  var transcript = loadTranscript();
  var conversationId = getConversationId();
  var sending = false;
  var humanActive = false;

  // Collapses the FAQ card into a slim pill as the visitor scrolls the
  // conversation, so the suggestions don't keep eating vertical space once
  // there's an actual chat to read. Height/opacity are set directly from
  // scrollTop on every scroll event (no CSS transition) so the collapse
  // tracks the drag 1:1 instead of animating on a delay.
  var QR_COLLAPSE_RANGE = 70;
  // The FAQ card collapses all the way to 0 — the "Agendar demo" pill it
  // used to turn into is now a separate floating element (.umeia-qr-collapsed,
  // positioned by positionQrCollapsedPill) that doesn't need any space
  // reserved for it here.
  var QR_COLLAPSED_HEIGHT = 0;
  var qrNaturalHeight = 0;

  // Centers the floating "Agendar demo" pill exactly on the header/messages
  // seam (half over the navy header, half over the white messages list), per
  // design. Header height varies with GREETING/DESCRIPTION length, so this
  // is computed from the actual rendered header rather than hardcoded.
  //
  // The backdrop behind it (.umeia-qr-collapsed-backdrop) only needs to
  // swallow the pill's box-shadow reach *below* the seam (~40px) — that's
  // the part that would otherwise let a message row scrolled up underneath
  // show through faintly at the shadow's edge. Above the seam is the header
  // itself: solid navy already sits there natively, so there's nothing to
  // hide and the backdrop must not extend past header.offsetHeight, or it
  // paints its own (light) color flat across the header — cutting off the
  // greeting text and hiding the top half of the pill's intended overlap
  // instead of letting the header show around it as designed.
  var QR_BACKDROP_SHADOW_MARGIN_BOTTOM = 44;
  function positionQrCollapsedPill() {
    var headerHeight = header.offsetHeight;
    var pillTop = headerHeight - QR_PILL_HEIGHT / 2;
    qrCollapsed.style.top = pillTop + "px";
    qrCollapsedBackdrop.style.top = headerHeight + "px";
    qrCollapsedBackdrop.style.height =
      (pillTop + QR_PILL_HEIGHT + QR_BACKDROP_SHADOW_MARGIN_BOTTOM - headerHeight) + "px";
  }

  // The two layers fade on non-overlapping slices of the same scroll
  // progress (full: 0 -> QR_FADE_SPLIT, collapsed: QR_FADE_SPLIT -> 1)
  // instead of crossfading simultaneously, so the collapsed label doesn't
  // start appearing until the full list is almost entirely tucked away.
  var QR_FADE_SPLIT = 0.7;

  // qrCard sits above messagesEl in the flex column, so resizing it changes
  // messagesEl's own available height — which can clamp messagesEl's
  // scrollTop, firing another "scroll" event that recomputes this same
  // height again. With very little content (right after the very first
  // message, exactly where scrollHeight sits close to clientHeight) that
  // becomes a real feedback loop: a visible 1-2px up/down jitter. The
  // deadband below breaks it by skipping re-applications that wouldn't
  // move the needle anyway.
  var QR_HEIGHT_DEADBAND = 0.5;
  var lastAppliedQrHeight = null;

  // Real conversations here are typically short — greeting, one quick-reply
  // tap, one short answer — which almost never overflows messagesEl (its
  // scrollHeight stays <= clientHeight). Driving collapse purely from
  // messagesEl.scrollTop meant the tied-to-scroll behavior only ever worked
  // in a conversation long enough to actually need a scrollbar; in the
  // common short case there was nothing to drag, so the card could only
  // ever reach its collapsed state via collapseQuickReplies' jump and never
  // respond to scroll at all. qrVirtualScroll is a synthetic scroll depth
  // (px, clamped to the same [0, QR_COLLAPSE_RANGE] the real scrollTop would
  // use) driven directly from wheel/touch deltas whenever there's no real
  // overflow to scroll — see the wheel/touchmove listeners below — so the
  // collapse still tracks the visitor's drag 1:1 even with nothing to
  // actually scroll. Once real overflow exists, messagesEl.scrollTop takes
  // over as the source of truth (see updateQrCollapse) same as before.
  var qrVirtualScroll = 0;

  // messagesEl.clientHeight shrinks by exactly however much qrCard is
  // currently occupying (same flex column, fixed-height ancestor) — so
  // comparing scrollHeight against the *live* clientHeight is self-
  // referential: while qrCard is still expanded (or mid-transition
  // collapsing), that alone can make scrollHeight exceed it even for a
  // short conversation that fits easily once qrCard is actually out of the
  // way. Treating that as "real" overflow was a feedback loop — sourcing
  // progress from a near-zero scrollTop kept recomputing height back toward
  // natural, which shrinks clientHeight further, which keeps "overflow"
  // true, permanently preventing the card from ever settling collapsed (and
  // the same self-reference made the wheel/touchmove listeners below ignore
  // further gestures once qrCard was expanded, since they used to run this
  // same check independently). Adding qrCard's own current height back to
  // clientHeight reconstructs the space messagesEl would have if qrCard
  // were fully collapsed — a value that stays constant through qrCard's
  // entire transition — so overflow only counts as real when the
  // conversation itself is long enough to need scrolling, independent of
  // qrCard's own current size. Shared by every caller (native scroll,
  // wheel, touchmove) so they all agree on the same answer.
  function hasRealMessagesOverflow() {
    var maxMessagesClientHeight = messagesEl.clientHeight + qrCard.offsetHeight;
    return messagesEl.scrollHeight > maxMessagesClientHeight;
  }

  function updateQrCollapse() {
    var hasRealOverflow = hasRealMessagesOverflow();
    var scrollDepth = hasRealOverflow ? messagesEl.scrollTop : qrVirtualScroll;
    var progress = Math.max(0, Math.min(1, scrollDepth / QR_COLLAPSE_RANGE));
    // Keep the virtual tracker in sync with whatever source just drove this
    // update, so that if overflow appears/disappears later (e.g. a typing
    // indicator briefly pushing messagesEl past its clientHeight and back)
    // the switch between real scrollTop and qrVirtualScroll doesn't snap
    // the card back to a stale progress.
    qrVirtualScroll = progress * QR_COLLAPSE_RANGE;
    var height = qrNaturalHeight + (QR_COLLAPSED_HEIGHT - qrNaturalHeight) * progress;
    if (lastAppliedQrHeight !== null && Math.abs(height - lastAppliedQrHeight) < QR_HEIGHT_DEADBAND) return;
    lastAppliedQrHeight = height;
    var fullOpacity = Math.max(0, Math.min(1, 1 - progress / QR_FADE_SPLIT));
    var collapsedOpacity = Math.max(0, Math.min(1, (progress - QR_FADE_SPLIT) / (1 - QR_FADE_SPLIT)));
    qrCard.style.height = height + "px";
    qrFull.style.opacity = String(fullOpacity);
    qrCollapsed.style.opacity = String(collapsedOpacity);
    qrCollapsedBackdrop.style.opacity = String(collapsedOpacity);
    qrCollapsed.style.pointerEvents = collapsedOpacity > 0.5 ? "auto" : "none";
  }

  // Drives qrVirtualScroll from a raw wheel/touch delta. Only meaningful
  // while there's no real overflow (otherwise native scrolling plus the
  // "scroll" listener below already do this from the authoritative
  // scrollTop) — callers check hasRealOverflow themselves so they can also
  // decide whether to preventDefault (block page-behind scroll chaining)
  // only when this synthetic path is actually the one driving the card.
  function nudgeQrVirtualScroll(deltaY) {
    qrVirtualScroll = Math.max(0, Math.min(QR_COLLAPSE_RANGE, qrVirtualScroll + deltaY));
    updateQrCollapse();
  }

  // Once the visitor has actually sent a message (typed, tapped a
  // quick-reply, or tapped the demo pill), the full FAQ list's buttons stop
  // matching whatever node the conversation is actually on — but the
  // collapsed pill is meant to persist as an always-available shortcut
  // (e.g. "Conocer propuesta"), the same way it would if the visitor had
  // scrolled it there themselves. Rather than wait for an actual scroll
  // (which may never happen — the reply can easily fit without scrolling,
  // especially on the taller fullscreen mobile sheet, leaving the full
  // ~230px list permanently in the way), this jumps straight to that same
  // collapsed end-state on engagement, with its own transition since there's
  // no scroll gesture here to scrub it into place frame-by-frame. It's just
  // that jump, though, not a lock — scrolling the transcript afterwards
  // still scrubs the card back open exactly as it did before any of this
  // (see updateQrCollapse), same as scrolling down from the un-engaged
  // state would collapse it without ever calling this function at all.
  var QR_COLLAPSE_TRANSITION = "height .32s cubic-bezier(0.16, 1, 0.3, 1), opacity .32s ease";
  function collapseQuickReplies() {
    var mobile = isMobileLayout();
    // Mobile swaps the demo pill for the generic "acciones rápidas" one
    // (opens the sheet instead of sending DEMO_REPLY — see qrCollapsed's
    // click handler) and skips the transition entirely, per design: no
    // scroll-tied animation on mobile, just an instant switch once the
    // visitor sends their first message.
    qrCollapsedLabel.textContent = mobile ? QR_MOBILE_LABEL : DEMO_LABEL;
    qrCollapsedIcon.innerHTML =
      '<svg viewBox="0 0 24 24">' + (mobile ? QR_ICONS.chat : (QR_ICONS[DEMO_ICON] || QR_ICONS.calendar)) + "</svg>";
    var heightTransition = mobile ? "none" : QR_COLLAPSE_TRANSITION;
    var opacityTransition = mobile ? "none" : "opacity .32s ease";
    qrCard.style.transition = heightTransition;
    qrFull.style.transition = opacityTransition;
    qrCollapsed.style.transition = opacityTransition;
    qrCollapsedBackdrop.style.transition = opacityTransition;
    qrCard.style.height = QR_COLLAPSED_HEIGHT + "px";
    qrFull.style.opacity = "0";
    qrCollapsed.style.opacity = "1";
    qrCollapsedBackdrop.style.opacity = "1";
    qrCollapsed.style.pointerEvents = "auto";
    lastAppliedQrHeight = QR_COLLAPSED_HEIGHT;
    qrVirtualScroll = QR_COLLAPSE_RANGE;
    if (mobile) return;
    // Scroll-driven updateQrCollapse calls (still live afterwards — the
    // visitor can keep scrolling the transcript) apply their own height/
    // opacity per frame with no transition, by design (see updateQrCollapse
    // above) — clear these once the one-off animation finishes so they go
    // back to scrubbing 1:1 with the drag instead of easing every frame.
    setTimeout(function () {
      qrCard.style.transition = "";
      qrFull.style.transition = "";
      qrCollapsed.style.transition = "";
    }, 340);
  }

  // Reverses collapseQuickReplies for the one path that legitimately starts
  // a new conversation (kebab menu → reset) — the full FAQ list is relevant
  // again once back at the root node.
  function showQuickReplies() {
    qrCard.style.display = "";
    qrCollapsed.style.display = "";
    qrNaturalHeight = qrFull.offsetHeight;
    positionQrCollapsedPill();
    lastAppliedQrHeight = null;
    qrVirtualScroll = 0;
    updateQrCollapse();
  }

  function scrollMessagesToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  // .umeia-qr-collapsed-backdrop is a solid layer purpose-built to hide any
  // message content scrolled up underneath the collapsed quick-replies
  // pill (see that CSS rule's comment) — once visible it sits pinned near
  // the top of .umeia-messages regardless of scroll position, covering the
  // pill's own box plus its shadow's reach. scrollRowIntoView needs to land
  // a row's top below this line, not behind it, or a row scrolled flush to
  // messagesEl's own top edge would have its first lines hidden under the
  // pill. Measured live (rather than derived from the pill's own layout
  // constants) so it stays correct regardless of header height, which
  // shifts the pill/backdrop's position (see positionQrCollapsedPill).
  function messagesTopOverlayHeight() {
    var opacity = parseFloat(getComputedStyle(qrCollapsedBackdrop).opacity) || 0;
    if (opacity <= 0) return 0;
    var overlayBottom = qrCollapsedBackdrop.getBoundingClientRect().bottom - messagesEl.getBoundingClientRect().top;
    return Math.max(0, overlayBottom);
  }

  // Aligns a newly-added row's top with the top of the visible area (just
  // below the collapsed quick-replies pill, if it's showing — see
  // messagesTopOverlayHeight) rather than always jumping to the very
  // bottom. For a short message this is a no-op in practice — the browser
  // clamps scrollTop to its max valid value, which is close to the same
  // "scrolled to bottom" position scrollMessagesToBottom produces — but for
  // a reply taller than the visible area, it keeps the reply's beginning in
  // view instead of scrolling straight past it, so the visitor doesn't have
  // to scroll back up to read it from the start.
  function scrollRowIntoView(row) {
    var rowTop = row.getBoundingClientRect().top - messagesEl.getBoundingClientRect().top + messagesEl.scrollTop;
    messagesEl.scrollTop = rowTop - messagesTopOverlayHeight();
  }

  // scrollRowIntoView's target can go negative when there isn't enough real
  // content above the row to scroll through — the pill/backdrop float at a
  // fixed spot in the panel regardless of scroll, so with nothing above the
  // row (e.g. reopening a saved conversation that's just a single short
  // greeting — see hasRealMessagesOverflow's comment on how common that is),
  // the browser silently clamps scrollTop to 0 and the row's top stays
  // trapped under the pill with no way to scroll further and reveal it.
  // This reserves exactly that much scrollable headroom as an invisible
  // spacer so the target is always reachable — scrolled straight past by
  // the scrollRowIntoView call that follows it, so it's never actually
  // seen. Only used from the "reopening a returning visitor's saved
  // conversation" path (see openPanel) — the live/already-open path never
  // hits this, real content is already accumulating there by the time
  // anything collapses. Idempotent: safe to call every reopen without
  // stacking spacers or leaving a stale one behind (px<=0 removes it).
  var TOP_SPACER_CLASS = "umeia-top-spacer";
  function ensureTopSpacer(px) {
    var spacer = messagesEl.querySelector("." + TOP_SPACER_CLASS);
    if (px <= 0) {
      if (spacer) spacer.remove();
      return;
    }
    if (!spacer) {
      spacer = document.createElement("div");
      spacer.className = TOP_SPACER_CLASS;
      spacer.style.cssText = "flex-shrink:0;width:1px;";
      messagesEl.insertBefore(spacer, messagesEl.firstChild);
    }
    spacer.style.height = px + "px";
  }

  // Scroll/wheel/touch-tied collapsing is desktop-only, per design — on
  // mobile the FAQ card stays fully expanded regardless of scrolling and
  // only collapses on the visitor's first message (see collapseQuickReplies,
  // called from pushMessage). isMobileLayout is defined further below but
  // hoisted, and these callbacks only ever run later, on an actual event.
  messagesEl.addEventListener(
    "scroll",
    function () {
      if (isMobileLayout()) return;
      updateQrCollapse();
    },
    { passive: true }
  );
  // Wheel (desktop trackpad/mouse) drives qrVirtualScroll directly whenever
  // messagesEl has nothing real to scroll, so the collapse still tracks the
  // gesture 1:1 (see qrVirtualScroll above) instead of sitting inert.
  // preventDefault only fires on that same no-overflow path, so it never
  // fights normal scrolling once a conversation is long enough to actually
  // need it — and it stops the gesture from chaining through to the host
  // page behind the widget, which is what silently ate the drag before.
  messagesEl.addEventListener(
    "wheel",
    function (e) {
      if (isMobileLayout() || hasRealMessagesOverflow()) return;
      e.preventDefault();
      nudgeQrVirtualScroll(e.deltaY);
    },
    { passive: false }
  );
  var qrTouchStartY = null;
  var qrTouchStartVirtual = 0;
  messagesEl.addEventListener(
    "touchstart",
    function (e) {
      qrTouchStartY = e.touches[0].clientY;
      qrTouchStartVirtual = qrVirtualScroll;
    },
    { passive: true }
  );
  messagesEl.addEventListener(
    "touchmove",
    function (e) {
      if (isMobileLayout() || hasRealMessagesOverflow()) return;
      if (qrTouchStartY === null) return;
      e.preventDefault();
      var deltaY = qrTouchStartY - e.touches[0].clientY;
      qrVirtualScroll = Math.max(0, Math.min(QR_COLLAPSE_RANGE, qrTouchStartVirtual + deltaY));
      updateQrCollapse();
    },
    { passive: false }
  );
  messagesEl.addEventListener(
    "touchend",
    function () {
      qrTouchStartY = null;
    },
    { passive: true }
  );
  // qrCard (the still-expanded-or-collapsing FAQ card) and qrCollapsed (the
  // floating pill) are separate flex/positioned regions above messagesEl,
  // not overlapping it — so a wheel gesture starting there (very likely
  // with a short conversation, where these still take up most of the
  // visible height) never reaches messagesEl's own wheel listener above and
  // silently does nothing, making the card look stuck instead of
  // re-expanding on scroll-up. Forwarding the same delta into messagesEl's
  // real scrollTop (there's no native scrolling to fall back on here, since
  // neither element is itself scrollable) or qrVirtualScroll — same choice
  // messagesEl's own listener makes — fixes that regardless of exactly
  // where over the panel the visitor's cursor happens to be. Wheel only:
  // touch is already fully disabled here on real mobile (isMobileLayout),
  // and a desktop device with a touchscreen is a negligible edge case.
  [qrCard, qrCollapsed].forEach(function (el) {
    el.addEventListener(
      "wheel",
      function (e) {
        if (isMobileLayout()) return;
        e.preventDefault();
        if (hasRealMessagesOverflow()) {
          messagesEl.scrollTop += e.deltaY;
        } else {
          nudgeQrVirtualScroll(e.deltaY);
        }
      },
      { passive: false }
    );
  });
  qrCollapsed.addEventListener("click", function () {
    if (isMobileLayout()) {
      openQrSheet();
      return;
    }
    pushMessage("user", DEMO_REPLY);
    sendToServer(DEMO_REPLY);
  });

  // `voice` marks a line transcribed from a voice call (see the voice
  // section below) — captioned with the voice agent's name and a mic
  // instead of the text bot's TITLE.
  function renderMessage(role, text, ts, voice) {
    if (role === "error") {
      var errRow = document.createElement("div");
      errRow.className = "umeia-row umeia-error-row";
      var errBubble = document.createElement("div");
      errBubble.className = "umeia-msg umeia-error";
      errBubble.textContent = text;
      errRow.appendChild(errBubble);
      messagesEl.appendChild(errRow);
      scrollMessagesToBottom();
      return errRow;
    }

    var row = document.createElement("div");
    var isAgent = role === "agent";
    row.className = "umeia-row" + (role === "user" ? " umeia-row-user" : isAgent ? " umeia-row-agent" : role === "bot" ? " umeia-row-bot" : "");
    if (isAgent) role = "bot";

    if (role === "bot") {
      var avatar = document.createElement("img");
      avatar.className = "umeia-row-avatar";
      avatar.src = AVATAR_URL || LOGO_SRC;
      avatar.alt = "";
      row.appendChild(avatar);
    }

    var col = document.createElement("div");
    col.className = "umeia-msg-col";

    var bubbleEl = document.createElement("div");
    bubbleEl.className = "umeia-msg umeia-" + role;
    if (WA_THEME && isAgent) {
      var author = document.createElement("span");
      author.className = "umeia-wa-author";
      author.textContent = AGENT_TITLE;
      bubbleEl.appendChild(author);
    }
    // Only the conversation's first bot message carries the greeting image.
    if (GREETING_IMAGE && role === "bot" && !isAgent && !messagesEl.querySelector(".umeia-row-bot")) {
      var greetImg = document.createElement("img");
      greetImg.className = "umeia-msg-image";
      greetImg.src = GREETING_IMAGE;
      greetImg.alt = "";
      greetImg.addEventListener("load", scrollMessagesToBottom);
      bubbleEl.classList.add("umeia-msg-has-image");
      bubbleEl.appendChild(greetImg);
    }
    appendLinkified(bubbleEl, text);
    if (WA_THEME) {
      var meta = document.createElement("span");
      meta.className = "umeia-wa-meta";
      meta.textContent = formatTime(ts || Date.now());
      if (role === "user") {
        var ticks = document.createElement("span");
        ticks.className = "umeia-wa-ticks";
        ticks.textContent = "✓✓";
        meta.appendChild(ticks);
      }
      bubbleEl.appendChild(meta);
    }
    col.appendChild(bubbleEl);

    var caption = document.createElement("div");
    caption.className = "umeia-caption";
    if (role === "bot") {
      caption.textContent = (isAgent ? AGENT_TITLE : voice ? "🎙 " + VOICE_NAME : TITLE) + " · " + formatTime(ts || Date.now());
    } else if (voice) {
      caption.textContent = "🎙 " + formatTime(ts || Date.now());
    } else {
      caption.innerHTML = formatTime(ts || Date.now()) + ' <span class="umeia-check">✓</span>';
    }
    col.appendChild(caption);

    row.appendChild(col);
    messagesEl.appendChild(row);
    scrollRowIntoView(row);
    return row;
  }

  // Text with http(s) links turned into anchors — built from text nodes, never HTML.
  var URL_RE = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)]/g;
  function appendLinkified(el, text) {
    var last = 0;
    String(text).replace(URL_RE, function (url, index) {
      if (index > last) el.appendChild(document.createTextNode(text.slice(last, index)));
      var a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = url;
      el.appendChild(a);
      last = index + url.length;
      return url;
    });
    if (last < text.length) el.appendChild(document.createTextNode(text.slice(last)));
  }

  function renderAll() {
    // The date divider is a permanent fixture, not part of the replayed
    // transcript — everything else gets rebuilt.
    var children = Array.prototype.slice.call(messagesEl.children);
    children.forEach(function (child) {
      if (!child.classList.contains("umeia-date-divider")) {
        child.remove();
      }
    });
    transcript.forEach(function (m) {
      renderMessage(m.role, m.text, m.ts, m.voice);
    });
    var last = transcript[transcript.length - 1];
    if (last && last.options) renderOptions(last.options);
  }

  function renderOptions(options) {
    var old = messagesEl.querySelector(".umeia-options");
    if (old) old.remove();
    if (!options || !options.length) return;
    var wrap = document.createElement("div");
    wrap.className = "umeia-options";
    options.forEach(function (label) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "umeia-option";
      btn.textContent = label;
      btn.addEventListener("click", function () {
        if (sending) return;
        pushMessage("user", label);
        sendToServer(label);
      });
      wrap.appendChild(btn);
    });
    messagesEl.appendChild(wrap);
    scrollRowIntoView(wrap);
  }

  // Attach the reply's options to the last bot message so a reload shows them again.
  function setOptions(options) {
    var last = transcript[transcript.length - 1];
    if (last && last.role !== "user") {
      if (options && options.length) last.options = options;
      else delete last.options;
      saveTranscript(transcript);
    }
    renderOptions(options);
  }

  // Synthesized two-tone "ding" (no external asset — keeps this file
  // dependency-free) played whenever a bot reply actually arrives live.
  // Deliberately NOT called from renderAll()'s replay of cached transcript
  // on page load/reset, only from pushMessage's "bot" branch below, so
  // reopening the widget doesn't make noise for old messages.
  var audioCtx = null;
  function playNotificationSound() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();
      var now = audioCtx.currentTime;
      [[880, now, 0.09], [1318.5, now + 0.09, 0.11]].forEach(function (tone) {
        var freq = tone[0], start = tone[1], dur = tone[2];
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.15, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      });
    } catch (e) { /* audio unavailable — never block the actual message */ }
  }

  function pushMessage(role, text, voice) {
    renderOptions(null);
    var ts = Date.now();
    var entry = { role: role, text: text, ts: ts };
    if (voice) entry.voice = true;
    transcript.push(entry);
    saveTranscript(transcript);
    renderMessage(role, text, ts, voice);
    // No ding over a live call — the visitor is already hearing the reply.
    if ((role === "bot" || role === "agent") && !voice) playNotificationSound();
    // Every send path (typed input, quick-reply click, demo pill click)
    // pushes a "user" message before calling sendToServer — see collapseQuickReplies.
    if (role === "user") collapseQuickReplies();
  }

  function setSending(value) {
    sending = value;
    sendBtn.disabled = value;
    inputEl.disabled = value;
  }

  // `onReply`, when passed, receives the raw reply text instead of it being
  // pushed to the message list as a bot bubble — used by maybeGreet's
  // data-first-reply-in-header path to route the first reply into the
  // header instead.
  // `silent`, when true, marks this as maybeGreet's automatic "hola" rather
  // than something the visitor actually did — see suppressFocusCollapse.
  // WhatsApp-style "escribiendo…": three bouncing dots in a bubble and the
  // header status swapped while the bot is answering.
  var subtitleEl = panel.querySelector(".umeia-header-subtitle");
  function showTyping() {
    var el = document.createElement("div");
    el.className = "umeia-typing";
    if (WA_THEME) {
      el.innerHTML = '<span class="umeia-dot"></span><span class="umeia-dot"></span><span class="umeia-dot"></span>';
      if (subtitleEl) subtitleEl.textContent = "escribiendo…";
    } else {
      el.textContent = "Escribiendo...";
    }
    messagesEl.appendChild(el);
    scrollMessagesToBottom();
    return {
      remove: function () {
        el.remove();
        if (WA_THEME && subtitleEl) subtitleEl.textContent = SUBTITLE;
      }
    };
  }
  // Long enough for the dots to read as someone typing, not a flicker.
  var MIN_TYPING_MS = 900;

  function sendToServer(text, attachmentUrl, onReply, silent) {
    setSending(true);
    // While an agent owns the conversation the bot stays quiet — no dots.
    var typingEl = humanActive ? { remove: function () {} } : showTyping();
    var startedAt = Date.now();

    var url = API_BASE + "/webhook/webchat/message?tenant_id=" + encodeURIComponent(TENANT_ID);
    var body = {
      tenant_id: TENANT_ID,
      conversation_id: conversationId,
      message: text
    };
    if (attachmentUrl) body.attachment_url = attachmentUrl;
    if (linkToken) body.link_token = linkToken;
    if (campaign) body.utm = campaign;

    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        var wait = WA_THEME && data.reply ? Math.max(0, startedAt + MIN_TYPING_MS - Date.now()) : 0;
        return new Promise(function (resolve) { setTimeout(function () { resolve(data); }, wait); });
      })
      .then(function (data) {
        typingEl.remove();
        if (data.conversation_id) {
          conversationId = data.conversation_id;
          localStorage.setItem(CONVERSATION_KEY, conversationId);
        }
        if (data.reply) {
          if (onReply) {
            onReply(data.reply);
          } else {
            pushMessage("bot", data.reply);
          }
        }
        setOptions(data.options || []);
        if (data.human_active && !humanActive) {
          humanActive = true;
          schedulePoll();
        }
      })
      .catch(function (err) {
        typingEl.remove();
        console.error("[umeia-widget] request failed:", err);
        renderMessage("error", "No pudimos enviar tu mensaje. Probá de nuevo en un momento.");
      })
      .finally(function () {
        setSending(false);
        // Desktop always refocuses the input after a send, silent or not —
        // unchanged from before. On mobile, refocusing after the automatic
        // "hola" greet would otherwise trip the focus-driven collapse below
        // before the visitor has done anything at all (see
        // suppressFocusCollapse), so that one case is flagged first.
        if (silent) suppressFocusCollapse = true;
        inputEl.focus();
      });
  }

  var pendingAttachmentFile = null;

  function updateAttachChip() {
    if (pendingAttachmentFile) {
      attachChip.querySelector("span").textContent = pendingAttachmentFile.name;
      attachChip.classList.add("umeia-open");
    } else {
      attachChip.classList.remove("umeia-open");
    }
  }

  // Uploads to umeiacore's webchat upload endpoint (multipart/form-data),
  // which stores the file in Supabase Storage and hands back a public URL —
  // that URL becomes `attachment_url` on the next /message call, the same
  // context key the collect_files menu nodes already read for WhatsApp
  // attachments (core/webhook/webchat.py + core/menu/navigator.py).
  // The server rejects bodies over ~1 MB, so photos are shrunk first, like
  // WhatsApp does: longest side ≤ 1600px, JPEG, lower quality until it fits.
  var UPLOAD_TARGET_BYTES = 900 * 1024;
  var UPLOAD_MAX_BYTES = 1000 * 1024;
  var COMPRESSIBLE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("decode")); };
      img.src = url;
    });
  }

  function compressImage(file) {
    if (file.size <= UPLOAD_TARGET_BYTES || COMPRESSIBLE_TYPES.indexOf(file.type) === -1) {
      return Promise.resolve(file);
    }
    return loadImage(file).then(function (img) {
      var maxSide = 1600;
      var attempt = 0;
      function encode(quality) {
        var scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        var ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; // transparent PNGs would turn black as JPEG
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return new Promise(function (resolve) {
          canvas.toBlob(resolve, "image/jpeg", quality);
        }).then(function (blob) {
          attempt += 1;
          if (blob && (blob.size <= UPLOAD_TARGET_BYTES || attempt >= 6)) {
            var name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
            return new File([blob], name, { type: "image/jpeg" });
          }
          if (quality > 0.5) return encode(quality - 0.15);
          maxSide = Math.round(maxSide * 0.75);
          return encode(0.8);
        });
      }
      return encode(0.82);
    }).catch(function () {
      return file; // can't decode here (e.g. HEIC outside Safari): send as is
    });
  }

  function uploadAttachment(file) {
    var url = API_BASE + "/webhook/webchat/upload";
    return compressImage(file).then(function (prepared) {
      if (prepared.size > UPLOAD_MAX_BYTES) {
        // Rejected by the server's proxy without CORS headers, so say it here.
        var tooBig = new Error("too large");
        tooBig.userMessage = "El archivo es muy pesado. Probá con uno más liviano (hasta 1 MB).";
        throw tooBig;
      }
      var form = new FormData();
      form.append("tenant_id", TENANT_ID);
      form.append("conversation_id", conversationId);
      form.append("file", prepared);
      return fetch(url, { method: "POST", body: form });
    }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          var err = new Error(body.detail || "HTTP " + res.status);
          err.userMessage = res.status === 413
            ? "El archivo es muy pesado. Probá con uno más liviano (hasta 1 MB)."
            : body.detail;
          throw err;
        });
      }
      return res.json();
    });
  }

  function handleSend() {
    var text = inputEl.value.trim();
    var file = pendingAttachmentFile;
    if (file) {
      text = (text ? text + " " : "") + "📎 " + file.name;
    }
    if (!text || sending) return;
    inputEl.value = "";
    pendingAttachmentFile = null;
    updateAttachChip();
    pushMessage("user", text);

    if (!file) {
      sendToServer(text);
      return;
    }

    setSending(true);
    uploadAttachment(file)
      .then(function (data) {
        sendToServer(text, data.attachment_url);
      })
      .catch(function (err) {
        console.error("[umeia-widget] attachment upload failed:", err);
        renderMessage("error", (err && err.userMessage) || "No pudimos subir el archivo. Probá de nuevo o seguí sin adjuntarlo.");
        setSending(false);
        inputEl.focus();
      });
  }

  sendBtn.addEventListener("click", handleSend);
  inputEl.addEventListener("keydown", function (e) {
    if (e.key === "Enter") handleSend();
  });
  // On mobile, focusing the input (not just sending) opens the on-screen
  // keyboard, which shrinks the fullscreen sheet's visible height
  // (syncMobileViewportHeight tracks visualViewport). If the quick-replies
  // card is still expanded at that point (visitor hasn't picked one), its
  // ~230px plus the header/inputrow/footer no longer fit the shrunk panel —
  // same overflow this already guards against elsewhere, just triggered by
  // the keyboard shrinking the panel instead of a tall header growing it —
  // and focusing then auto-scrolls the (now scrollable) panel, dragging the
  // header half out of frame. Collapsing right away on focus avoids that.
  //
  // On desktop there's no keyboard, no overflow risk, and no reason to
  // collapse before the visitor has actually done anything — clicking into
  // the input just to position the cursor shouldn't yank the full FAQ list
  // out of view before they've read it. Scrolling or actually sending (see
  // pushMessage) still collapse it there, same as before this whole
  // mobile-keyboard chain of fixes started.
  //
  // inputHasFocus itself is tracked regardless of platform (rather than
  // reading focus back off the DOM later) for syncMobileViewportHeight's
  // fallback check below — `root` there is a plain <div>, not the shadow
  // root, so it has no .activeElement to query, and re-deriving "is the
  // input focused" from the shadow root felt like more moving parts than
  // just remembering it.
  var inputHasFocus = false;
  // Set right before sendToServer's .finally() refocuses the input after
  // maybeGreet's automatic "hola" — that refocus isn't the visitor opening
  // the keyboard, so it shouldn't collapse the still-untouched FAQ list out
  // from under them on mobile. Consumed (reset) by the very next focus
  // event, which follows synchronously within the same inputEl.focus() call.
  var suppressFocusCollapse = false;
  inputEl.addEventListener("focus", function () {
    inputHasFocus = true;
    if (isMobileLayout() && !suppressFocusCollapse) collapseQuickReplies();
    suppressFocusCollapse = false;
  });
  inputEl.addEventListener("blur", function () {
    inputHasFocus = false;
    // Don't wait for the visualViewport resize event the keyboard closing
    // will eventually fire (there's often a noticeable lag) — blurring the
    // only thing that could have opened the keyboard means it's on its way
    // down regardless, so restore the header/pill right away. Calling the
    // full sync (not just setKeyboardOpen) matters here: it also re-pins
    // panel.style.height/top to the current visualViewport, which otherwise
    // stay stuck at the smaller keyboard-open values until that laggy
    // resize event finally arrives — leaving the now-taller header (greeting
    // back, pill back) rendered inside a panel still sized/positioned for
    // the keyboard being up, which is what clipped the header and cut the
    // messages list short. The still-in-flight resize/scroll events keep
    // correcting both in lockstep as the keyboard finishes animating down.
    syncMobileViewportHeight();
  });

  var emojiScroll = emojiPicker.querySelector(".umeia-emoji-scroll");
  var emojiSearch = emojiPicker.querySelector(".umeia-emoji-search");
  var emojiIndex = null;

  function recentEmojis() {
    try {
      var list = JSON.parse(localStorage.getItem(EMOJI_RECENT_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function rememberEmoji(emoji) {
    var list = recentEmojis().filter(function (e) { return e !== emoji; });
    list.unshift(emoji);
    try {
      localStorage.setItem(EMOJI_RECENT_KEY, JSON.stringify(list.slice(0, 32)));
    } catch (e) { /* storage unavailable */ }
  }

  function renderEmojiSections() {
    emojiScroll.innerHTML = EMOJI_TABS.map(function (t) {
      var list = t.id === "recent" ? recentEmojis() : EMOJI_GROUPS[t.id].split(" ");
      if (!list.length) return "";
      return (
        '<div class="umeia-emoji-section" data-emoji-section="' + t.id + '">' +
        '<div class="umeia-emoji-section-title">' + t.label + "</div>" +
        '<div class="umeia-emoji-grid">' + emojiButtons(list) + "</div></div>"
      );
    }).join("");
    emojiScroll.scrollTop = 0;
    markEmojiTab();
  }

  function markEmojiTab() {
    var sections = emojiScroll.querySelectorAll("[data-emoji-section]");
    var current = sections.length ? sections[0].getAttribute("data-emoji-section") : null;
    for (var i = 0; i < sections.length; i++) {
      if (sections[i].offsetTop - emojiScroll.offsetTop <= emojiScroll.scrollTop + 8) {
        current = sections[i].getAttribute("data-emoji-section");
      }
    }
    var tabs = emojiPicker.querySelectorAll("[data-emoji-tab]");
    for (var j = 0; j < tabs.length; j++) {
      tabs[j].classList.toggle("umeia-active", tabs[j].getAttribute("data-emoji-tab") === current);
    }
  }

  function normalizeSearch(text) {
    return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function renderEmojiSearch(query) {
    var q = normalizeSearch(query.trim());
    if (!q) {
      renderEmojiSections();
      return;
    }
    if (!emojiIndex) {
      emojiScroll.innerHTML = '<div class="umeia-emoji-empty">Buscando…</div>';
      fetch(EMOJI_INDEX_URL)
        .then(function (r) { return r.json(); })
        .then(function (rows) {
          emojiIndex = rows.map(function (row) { return [row[0], normalizeSearch(row[1])]; });
          if (emojiSearch.value.trim()) renderEmojiSearch(emojiSearch.value);
        })
        .catch(function () {
          emojiScroll.innerHTML = '<div class="umeia-emoji-empty">No se pudo cargar la búsqueda.</div>';
        });
      return;
    }
    var words = q.split(/\s+/);
    var found = emojiIndex.filter(function (row) {
      return words.every(function (w) { return row[1].indexOf(w) !== -1; });
    }).map(function (row) { return row[0]; });
    emojiScroll.innerHTML = found.length
      ? '<div class="umeia-emoji-grid">' + emojiButtons(found.slice(0, 160)) + "</div>"
      : '<div class="umeia-emoji-empty">No se encontraron emojis</div>';
  }

  emojiBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    var opening = !emojiPicker.classList.contains("umeia-open");
    emojiPicker.classList.toggle("umeia-open");
    if (opening) {
      emojiSearch.value = "";
      renderEmojiSections();
    }
  });
  emojiScroll.addEventListener("scroll", markEmojiTab);
  emojiSearch.addEventListener("input", function () {
    renderEmojiSearch(emojiSearch.value);
  });
  emojiPicker.addEventListener("click", function (e) {
    var tab = e.target.closest("button[data-emoji-tab]");
    if (tab) {
      if (emojiSearch.value) {
        emojiSearch.value = "";
        renderEmojiSections();
      }
      var section = emojiScroll.querySelector('[data-emoji-section="' + tab.getAttribute("data-emoji-tab") + '"]');
      if (section) emojiScroll.scrollTop = section.offsetTop - emojiScroll.offsetTop;
      markEmojiTab();
      return;
    }
    var btn = e.target.closest("button[data-emoji]");
    if (!btn) return;
    var emoji = btn.getAttribute("data-emoji");
    rememberEmoji(emoji);
    var start = inputEl.selectionStart != null ? inputEl.selectionStart : inputEl.value.length;
    var end = inputEl.selectionEnd != null ? inputEl.selectionEnd : inputEl.value.length;
    inputEl.value = inputEl.value.slice(0, start) + emoji + inputEl.value.slice(end);
    var newPos = start + emoji.length;
    inputEl.focus();
    inputEl.setSelectionRange(newPos, newPos);
  });
  document.addEventListener("click", function (e) {
    var path = e.composedPath ? e.composedPath() : [];
    if (path.indexOf(emojiPicker) === -1 && path.indexOf(emojiBtn) === -1) {
      emojiPicker.classList.remove("umeia-open");
    }
    if (path.indexOf(kebabMenu) === -1 && path.indexOf(kebabBtn) === -1) {
      kebabMenu.classList.remove("umeia-open");
    }
  });

  kebabBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    kebabMenu.classList.toggle("umeia-open");
  });

  // Starts a brand-new conversation_id server-side and wipes this browser's
  // cached transcript/id — the only way to escape a stuck menu-flow state
  // (e.g. mid-form) or a long history that was confusing the LLM classifier
  // on later messages, short of clearing localStorage by hand.
  resetBtn.addEventListener("click", function () {
    kebabMenu.classList.remove("umeia-open");
    try {
      localStorage.removeItem(CONVERSATION_KEY);
      localStorage.removeItem(TRANSCRIPT_KEY);
      localStorage.removeItem(GREETED_KEY);
      localStorage.removeItem(AGENT_AFTER_KEY);
      localStorage.removeItem(LINK_KEY);
    } catch (e) { /* localStorage unavailable — in-memory reset still helps */ }
    linkToken = null;
    humanActive = false;
    conversationId = getConversationId();
    transcript = [];
    messagesEl.scrollTop = 0;
    renderAll();
    showQuickReplies();
    maybeGreet();
  });

  attachBtn.addEventListener("click", function () {
    fileInput.click();
  });
  var ALLOWED_ATTACHMENT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];
  var MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

  fileInput.addEventListener("change", function () {
    var file = fileInput.files && fileInput.files[0];
    if (file) {
      if (ALLOWED_ATTACHMENT_TYPES.indexOf(file.type) === -1) {
        renderMessage("error", "Ese tipo de archivo no está permitido. Subí una foto o un PDF.");
      } else if (file.size > MAX_ATTACHMENT_BYTES) {
        renderMessage("error", "El archivo es demasiado grande (máximo 10 MB).");
      } else {
        pendingAttachmentFile = file;
        updateAttachChip();
      }
    }
    fileInput.value = "";
  });
  attachChip.querySelector("button").addEventListener("click", function () {
    pendingAttachmentFile = null;
    updateAttachChip();
  });

  // root (not panel) so this also covers the mobile sheet's own copies of
  // these buttons (qrSheet is a sibling of panel, not nested inside it).
  root.querySelectorAll(".umeia-qr-item").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var idx = Number(btn.getAttribute("data-qr-index"));
      var qr = QUICK_REPLIES[idx];
      if (!qr) return;
      pushMessage("user", qr.label);
      sendToServer(qr.label);
      closeQrSheet();
    });
  });

  // On phones, pin the panel to the actual visible area (visualViewport),
  // not just 100dvh — dvh doesn't reliably shrink for the on-screen
  // keyboard across browsers, and without this the input row ends up
  // hidden behind the keyboard.
  var MOBILE_MEDIA = window.matchMedia ? window.matchMedia("(max-width: 480px)") : null;

  function isMobileLayout() {
    return !!(MOBILE_MEDIA && MOBILE_MEDIA.matches);
  }

  // Baseline (no keyboard) visible height, captured the first time this
  // runs on mobile — see the keyboard-shrink check below.
  var initialViewportHeight = null;

  // Drives .umeia-kb-open (see the mobile CSS block above): hides the
  // greeting line and the floating quick-replies pill so the cramped space
  // left above the on-screen keyboard goes to the actual conversation
  // instead. positionQrCollapsedPill runs on every toggle since hiding/
  // showing the greeting changes header.offsetHeight, which is what the
  // pill's own position is computed from — otherwise it'd reappear
  // misplaced the moment the keyboard closes.
  var keyboardOpen = false;
  function setKeyboardOpen(open) {
    if (keyboardOpen === open) return;
    keyboardOpen = open;
    panel.classList.toggle("umeia-kb-open", open);
    positionQrCollapsedPill();
  }

  function syncMobileViewportHeight() {
    if (!isMobileLayout()) {
      panel.style.height = "";
      panel.style.top = "";
      setKeyboardOpen(false);
      return;
    }
    var vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    if (initialViewportHeight === null) {
      initialViewportHeight = vh;
    } else if (vh < initialViewportHeight - 100 && inputHasFocus) {
      // The visible area shrank meaningfully AND the message input is what's
      // currently focused — as opposed to just the mobile browser's address
      // bar collapsing on scroll or settling after load, which alone can
      // shift visualViewport.height by a similar amount with no keyboard
      // involved at all (and did — hiding the quick-replies on every fresh
      // open before the visitor had done anything). Requiring focus on the
      // input ties this specifically to the keyboard-opening case: the
      // quick-replies card (still expanded pre-first-message) plus
      // header/inputrow/footer can then no longer fit this smaller height,
      // and the focused input's native "scroll into view" drags the header
      // half off-screen (same overflow inputEl's "focus" listener already
      // guards against — this is a fallback in case that somehow didn't run
      // first).
      collapseQuickReplies();
      setKeyboardOpen(true);
    } else {
      setKeyboardOpen(false);
    }
    panel.style.height = vh + "px";
    // `position: fixed` tracks the *layout* viewport, not the *visual* one —
    // when the keyboard opens, the visual viewport (what's actually on
    // screen) can end up offset from the top of the layout viewport (iOS
    // Safari in particular does this while the page is scrolled with the
    // keyboard up). Without correcting for that offset here, the panel's
    // `top: 0` no longer lines up with the true top of the visible area,
    // leaving a gap at the bottom where the real page behind it shows
    // through before the (mispositioned) panel resumes below it. Tracking
    // offsetTop keeps the panel pinned to where the screen actually is.
    var top = window.visualViewport ? window.visualViewport.offsetTop : 0;
    panel.style.top = top + "px";
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncMobileViewportHeight);
    window.visualViewport.addEventListener("scroll", syncMobileViewportHeight);
  }
  window.addEventListener("resize", syncMobileViewportHeight);

  // Silently sends "hola" (no visible user bubble — sendToServer only
  // renders the reply) so the tenant's own configured greeting shows up as
  // a real first message, instead of only the static header text. Safe to
  // call any time transcript is empty (first-ever open, or right after a
  // reset) — a non-empty transcript means this already happened.
  //
  // data-hide-first-reply mode still needs this call to run (it's what
  // sets the tenant's menu state to "root" server-side), but discards the
  // reply entirely — the header stays on the static data-greeting, and
  // GREETED_KEY (not `transcript`, which never gets this exchange added
  // to it) remembers "already sent" across reopens/reloads.
  // `onReady`, when passed, fires once the tenant's menu state is actually
  // "root" server-side — immediately if this visitor was already greeted,
  // otherwise after the "hola" round-trip completes — so a caller can chain
  // a follow-up message (see the umeia_send auto-start below) without
  // racing the state that message needs to land in. Backward compatible:
  // every pre-existing call site passes no argument, so `onReady` is
  // undefined there and this behaves exactly as before.
  function maybeGreet(onReady) {
    if (HIDE_FIRST_REPLY) {
      if (localStorage.getItem(GREETED_KEY)) {
        if (onReady) onReady();
        return;
      }
      sendToServer("hola", null, function () {
        try {
          localStorage.setItem(GREETED_KEY, "1");
        } catch (e) { /* localStorage full or unavailable — degrade silently */ }
        if (onReady) onReady();
      }, true);
      return;
    }
    if (transcript.length === 0) {
      // A non-hidden tenant's "hola" reply is meant to render as a normal
      // bot bubble (see the sendToServer onReply contract) — passing
      // `onReady` straight through as onReply would swallow that bubble,
      // so render it here ourselves before continuing.
      sendToServer(
        "hola",
        null,
        onReady
          ? function (reply) {
              pushMessage("bot", reply);
              onReady();
            }
          : null,
        true
      );
      return;
    }
    if (onReady) onReady();
  }

  var opened = false;
  // `onGreeted`, when passed, threads straight through to maybeGreet — see
  // its doc comment. Existing call sites (the launcher button click) don't
  // pass one, so this doesn't change their behavior.
  // `skipGreet` (voice calls) opens the panel without the "hola" auto-greet.
  function openPanel(onGreeted, skipGreet) {
    panel.classList.add("umeia-open");
    root.classList.add("umeia-panel-open");
    opened = true;
    if (greetBubble) greetBubble.classList.remove("umeia-visible");
    if (!skipGreet) maybeGreet(onGreeted);
    // A returning visitor who already has a conversation going shouldn't see
    // the full FAQ list on reopen — it's just as stale then as it is
    // mid-conversation (see collapseQuickReplies), just encountered a turn
    // earlier — so jump straight to the collapsed pill state. `transcript`
    // correctly reflects that in data-hide-first-reply mode too: the silent
    // "hola" there deliberately never gets pushed to it (see maybeGreet), so
    // it only gains entries once the visitor actually engages — GREETED_KEY
    // is not a proxy for that, it only marks "we already sent the silent
    // hola" (to avoid resending it), which happens on the very first open
    // regardless of whether the visitor ever clicks anything; using it here
    // hid the buttons for good after that first open even for someone who
    // closed the panel without engaging.
    if (transcript.length > 0) {
      positionQrCollapsedPill();
      collapseQuickReplies();
    } else {
      // offsetHeight only resolves once the panel is actually laid out
      // (display:none ancestors report 0), so measure on open, not at init.
      qrNaturalHeight = qrFull.offsetHeight;
      positionQrCollapsedPill();
      lastAppliedQrHeight = null;
      updateQrCollapse();
    }
    // renderAll() at script load runs while the panel (and everything
    // inside it) is still display:none, so scrollRowIntoView's rect-based
    // math there sees all-zero layout and lands on 0 — same "resolves to 0
    // until actually laid out" issue as qrNaturalHeight above. Nothing
    // reruns it once the panel's real layout exists, so a returning
    // visitor reopening a saved conversation got stuck looking at scrollTop
    // 0 instead of their last message. Re-run it now that layout is real —
    // deferred past collapseQuickReplies' own .32s transition (same 340ms
    // margin it uses to clear its transition styles) when that ran just
    // above, since qrCard's height (and so messagesEl's own available
    // height) is still mid-animation otherwise, same as the height itself
    // would be measured wrong before the "offsetHeight" fix above.
    if (messagesEl.lastElementChild) {
      if (transcript.length > 0) {
        setTimeout(function () {
          if (!messagesEl.lastElementChild) return;
          // See ensureTopSpacer's doc comment: a short saved conversation
          // may not have enough content above the last row for
          // scrollRowIntoView to actually reach past the pill/backdrop.
          ensureTopSpacer(messagesTopOverlayHeight());
          scrollRowIntoView(messagesEl.lastElementChild);
        }, 340);
      } else {
        scrollRowIntoView(messagesEl.lastElementChild);
      }
    }
    syncMobileViewportHeight();
    if (isMobileLayout()) {
      // Stop the page behind the fullscreen sheet from scrolling once the
      // keyboard opens — otherwise the whole layout jumps around.
      document.body.style.overflow = "hidden";
    }
    // Deliberately not auto-focusing the input: on mobile that pops the
    // keyboard immediately, shrinking the chat before the visitor even
    // sees it. Let them tap in when they're ready to type.
  }

  function closePanel() {
    // The call bar lives in the panel — closing it is hanging up.
    if (voiceState !== "idle") endVoiceCall();
    panel.classList.remove("umeia-open");
    root.classList.remove("umeia-panel-open");
    opened = false;
    panel.style.height = "";
    document.body.style.overflow = "";
    closeQrSheet();
  }

  bubble.addEventListener("click", function () {
    if (opened) closePanel();
    else openPanel();
  });
  closeBtn.addEventListener("click", closePanel);

  if (greetBubble) {
    greetBubble.addEventListener("click", function () {
      if (!opened) openPanel();
    });
    // Own listener (not relying on bubble click delegation) so tapping ×
    // dismisses just the nudge without also opening the panel.
    greetBubbleClose.addEventListener("click", function (e) {
      e.stopPropagation();
      greetBubble.classList.remove("umeia-visible");
    });
    // Delayed so it doesn't fight the page's own load-in animations, and
    // re-checked at fire time (not just scheduled once for empty transcript)
    // because `transcript` only gains its first entry once the visitor's
    // first open actually round-trips a reply — see maybeGreet — so a
    // visitor who opens and closes within this window must still suppress
    // the nudge once transcript catches up.
    setTimeout(function () {
      if (!opened && transcript.length === 0) {
        greetBubble.classList.add("umeia-visible");
      }
    }, 1500);
  }

  // --- Voice (data-voice-agent-id) -----------------------------------------
  // A live call with an ElevenLabs agent straight from the browser (public
  // agent restricted by its own host allowlist + daily call cap on the
  // ElevenLabs side, so there's no umeiacore endpoint involved). The call
  // runs inside the chat panel: the call bar replaces the input row and both
  // sides of the conversation are transcribed into the message list as it
  // happens. The agent's `abrir_agenda` client tool hands the visitor over to
  // the text chat's scheduling flow instead of collecting details by voice.
  var voiceState = "idle"; // idle | connecting | connected
  var voiceConversation = null;
  var voiceSdkPromise = null;
  var voiceRaf = null;
  var VOICE_MINIMIZED_KEY = STORAGE_PREFIX + "voice_minimized";
  var callBtn = panel.querySelector(".umeia-call-btn");
  var callStatusEl = panel.querySelector(".umeia-callbar-status");
  var callOrb = panel.querySelector(".umeia-callbar .umeia-voice-orb");

  function loadVoiceSdk() {
    if (window.ElevenLabsClient) return Promise.resolve(window.ElevenLabsClient);
    if (!voiceSdkPromise) {
      voiceSdkPromise = new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = ELEVENLABS_SDK_URL;
        s.async = true;
        s.onload = function () {
          if (window.ElevenLabsClient) resolve(window.ElevenLabsClient);
          else reject(new Error("ElevenLabsClient global missing"));
        };
        s.onerror = function () {
          voiceSdkPromise = null; // allow a retry on the next click
          reject(new Error("SDK load failed"));
        };
        document.head.appendChild(s);
      });
    }
    return voiceSdkPromise;
  }

  function renderCallDivider(text) {
    var el = document.createElement("div");
    el.className = "umeia-call-divider";
    el.textContent = text;
    messagesEl.appendChild(el);
    scrollMessagesToBottom();
  }

  function setVoiceState(state) {
    voiceState = state;
    panel.classList.toggle("umeia-in-call", state !== "idle");
    if (state === "connecting") callStatusEl.textContent = "Conectando…";
    if (state === "idle") {
      if (voiceRaf) cancelAnimationFrame(voiceRaf);
      voiceRaf = null;
      callOrb.style.transform = "";
    }
  }

  // Pulses the orb with whoever is talking — the agent's output volume while
  // it speaks, the visitor's mic level while it listens.
  function voiceVolumeLoop(mode) {
    function tick() {
      if (!voiceConversation || voiceState !== "connected") return;
      var v = 0;
      try {
        v = mode.current === "speaking" ? voiceConversation.getOutputVolume() : voiceConversation.getInputVolume();
      } catch (e) { /* volume not available yet */ }
      callOrb.style.transform = "scale(" + (1 + Math.min(v, 1) * 0.35).toFixed(3) + ")";
      voiceRaf = requestAnimationFrame(tick);
    }
    voiceRaf = requestAnimationFrame(tick);
  }

  function endVoiceCall() {
    var conv = voiceConversation;
    var wasLive = voiceState !== "idle";
    voiceConversation = null;
    if (wasLive) {
      setVoiceState("idle");
      renderCallDivider("Llamada finalizada");
    }
    if (conv) {
      try { conv.endSession(); } catch (e) { /* already closed */ }
    }
  }

  // The agent decided the visitor wants to schedule — let it finish its
  // "te abro el chat" line, then hang up and continue in the text flow with
  // the same message the "Agendar demo" pill sends.
  function voiceHandoffToChat() {
    setTimeout(function () {
      endVoiceCall();
      maybeGreet(function () {
        pushMessage("user", DEMO_REPLY);
        sendToServer(DEMO_REPLY);
      });
    }, 1800);
    return "Chat abierto. Despedite en una frase corta.";
  }

  function voiceCallFailed(err) {
    console.error("[umeia-widget] voice call failed:", err);
    voiceConversation = null;
    setVoiceState("idle");
    var denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
    renderMessage(
      "error",
      denied
        ? "Necesitamos permiso para usar tu micrófono. Habilitalo en el navegador o escribinos por acá."
        : "No pudimos conectar la llamada. Escribinos por acá y te respondemos."
    );
  }

  function startVoiceCall() {
    if (voiceState !== "idle") return;
    // Skip the text bot's "hola" auto-greet: the agent opens the call with
    // its own first line, and a typed greeting landing mid-call is noise.
    if (!opened) openPanel(null, true);
    collapseQuickReplies();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      renderMessage("error", "Tu navegador no permite llamadas. Escribinos por acá.");
      return;
    }
    setVoiceState("connecting");
    renderCallDivider("Llamada con " + VOICE_NAME);
    var mode = { current: "listening" };
    // Ask for the mic ourselves first: a denial then gets a clear message
    // instead of surfacing as a generic connection failure from the SDK.
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then(function (stream) {
        stream.getTracks().forEach(function (t) { t.stop(); });
        return loadVoiceSdk();
      })
      .then(function (sdk) {
        if (voiceState !== "connecting") return null; // hung up while loading
        return sdk.Conversation.startSession({
          agentId: VOICE_AGENT_ID,
          // WebSocket, not WebRTC: the agent's host allowlist rejects
          // sessions without an Origin header, and only the browser's own
          // WebSocket handshake carries one (the WebRTC media leg doesn't).
          connectionType: "websocket",
          clientTools: { abrir_agenda: voiceHandoffToChat },
          onConnect: function () {
            if (voiceState === "idle") return;
            setVoiceState("connected");
            callStatusEl.textContent = "Te escucho…";
          },
          onDisconnect: function (details) {
            // Dropped before ever connecting (allowlist, daily call cap,
            // network) — say so instead of a bare "Llamada finalizada".
            if (voiceState === "connecting") {
              voiceCallFailed(new Error("disconnected before connect: " + JSON.stringify(details || {})));
              return;
            }
            // Agent hung up, max duration, silence timeout…
            if (voiceState !== "idle") endVoiceCall();
          },
          onModeChange: function (m) {
            mode.current = m.mode;
            if (voiceState === "connected") {
              callStatusEl.textContent = m.mode === "speaking" ? VOICE_NAME + " está hablando" : "Te escucho…";
            }
          },
          onMessage: function (m) {
            if (!m || !m.message) return;
            pushMessage((m.role || m.source) === "user" ? "user" : "bot", m.message, true);
          },
          onError: function (message) {
            console.error("[umeia-widget] voice error:", message);
          }
        });
      })
      .then(function (conv) {
        if (!conv) return;
        if (voiceState === "idle") {
          conv.endSession(); // hung up while connecting
          return;
        }
        voiceConversation = conv;
        voiceVolumeLoop(mode);
      })
      .catch(voiceCallFailed);
  }

  function setVoiceCardShown(shown) {
    root.classList.toggle("umeia-voice-card-on", shown);
  }

  if (VOICE_AGENT_ID) {
    callBtn.addEventListener("click", startVoiceCall);
    panel.querySelector(".umeia-callbar-hangup").addEventListener("click", endVoiceCall);
    voiceCard.querySelector(".umeia-voice-call").addEventListener("click", startVoiceCall);
    voiceCard.querySelector(".umeia-voice-chat").addEventListener("click", function () {
      openPanel();
    });
    voiceCard.querySelector(".umeia-voice-close").addEventListener("click", function () {
      setVoiceCardShown(false);
      try { sessionStorage.setItem(VOICE_MINIMIZED_KEY, "1"); } catch (e) { /* storage unavailable */ }
    });
    var voiceMinimized = false;
    try { voiceMinimized = !!sessionStorage.getItem(VOICE_MINIMIZED_KEY); } catch (e) { /* storage unavailable */ }
    setVoiceCardShown(!voiceMinimized);
    window.addEventListener("pagehide", endVoiceCall);
  }

  renderAll();

  // --- Agent replies (data-agent-replies) ----------------------------------
  // Polls for messages a human agent wrote from the CRM: every 4s while an
  // agent owns the conversation, every 15s otherwise, only while the tab is
  // visible and a conversation exists.
  var pollTimer = null;
  function schedulePoll() {
    if (!AGENT_REPLIES) return;
    clearTimeout(pollTimer);
    pollTimer = setTimeout(pollUpdates, humanActive ? 4000 : 15000);
  }
  function pollUpdates() {
    if (document.visibilityState !== "visible" || transcript.length === 0) {
      schedulePoll();
      return;
    }
    var after = 0;
    try { after = Number(localStorage.getItem(AGENT_AFTER_KEY)) || 0; } catch (e) { /* storage unavailable */ }
    var url = API_BASE + "/webhook/webchat/updates?tenant_id=" + encodeURIComponent(TENANT_ID) +
      "&conversation_id=" + encodeURIComponent(conversationId) + "&after=" + after;
    fetch(url)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data) return;
        humanActive = !!data.human_active;
        (data.messages || []).forEach(function (m) {
          pushMessage("agent", m.text);
          after = Math.max(after, m.id);
        });
        try { localStorage.setItem(AGENT_AFTER_KEY, String(after)); } catch (e) { /* storage unavailable */ }
      })
      .catch(function () { /* offline — try again on the next tick */ })
      .finally(schedulePoll);
  }
  if (AGENT_REPLIES) {
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") pollUpdates();
    });
    pollUpdates();
  }

  if (PAGE_MODE || openedFromLink) openPanel();

  // Opens the panel and, if `text` is given, sends it as if the visitor had
  // typed it — after the same "hola" handshake a real visitor gets (see
  // maybeGreet). Shared by ?umeia_send and window.umeiaWidget.open.
  function openAndSend(text) {
    if (!text) {
      if (!opened) openPanel();
      return;
    }
    var send = function () {
      pushMessage("user", text);
      sendToServer(text);
    };
    if (opened) maybeGreet(send);
    else openPanel(send);
  }

  // Public API for the host page, e.g. a "Agendá una demo" button:
  //   window.umeiaWidget.open("Quiero agendar una reunión")
  // Loaded async, so pages should check it exists and fall back otherwise.
  window.umeiaWidget = { open: openAndSend };

  // See ?umeia_send in the file header doc comment.
  try {
    var autoSendText = new URLSearchParams(location.search).get("umeia_send");
    if (autoSendText) openAndSend(autoSendText);
  } catch (e) { /* URLSearchParams unsupported (very old browser) — degrade silently */ }
})();
