import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Send, Server, ShieldCheck } from 'lucide-react';
import { api, type HealthStats } from '../lib/api.ts';
import type { BotButton, TelegramStatusResponse } from '../types.ts';

interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  buttons?: BotButton[][];
}

interface TelegramInfraViewProps {
  onDataChanged: () => void;
}

const DOCKERFILE_SNIPPET = `FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build && addgroup -S med && adduser -S med -G med
USER med
EXPOSE 3000
ENV NODE_ENV=production
ENV SQLITE_DB_PATH=/data/medical_history.db
CMD ["node", "server.ts"]`;

const COMPOSE_SNIPPET = `services:
  historia-medica:
    build: .
    container_name: historia-medica
    restart: unless-stopped
    mem_limit: 192m
    cpus: "0.75"
    environment:
      - SQLITE_DB_PATH=/data/medical_history.db
      - TELEGRAM_BOT_TOKEN=\${TELEGRAM_BOT_TOKEN}
      - TELEGRAM_WEBHOOK_SECRET=\${TELEGRAM_WEBHOOK_SECRET}
      - TELEGRAM_ALLOWED_CHAT_ID=\${TELEGRAM_ALLOWED_CHAT_ID}
    volumes:
      # Monta el directorio de tu base SQLite existente en Alpine
      - /srv/nas/medical-db:/data
    ports:
      - "127.0.0.1:3000:3000"`;

const CADDY_SNIPPET = `salud.tudominio.tld {
    encode zstd gzip

    # Reenviar webhooks de Telegram de forma segura con TLS de Caddy
    @webhook path /api/telegram/webhook
    reverse_proxy @webhook 127.0.0.1:3000

    # Restringir la interfaz web a tu subred OpenVPN o red local
    @vpn_only {
        remote_ip 10.8.0.0/24 192.168.0.0/16 127.0.0.1
    }
    handle @vpn_only {
        reverse_proxy 127.0.0.1:3000
    }
    respond 403
}`;

const SCHEMA_SNIPPET = `-- Compatible con tu archivo SQLite actual (migración segura automática)
CREATE TABLE IF NOT EXISTS symptom_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  symptom_name TEXT NOT NULL,
  category TEXT NOT NULL,
  severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 10),
  duration_minutes INTEGER,
  triggers TEXT,
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'web',
  telegram_chat_id TEXT,
  logged_at TEXT NOT NULL
);`;

export function TelegramInfraView({ onDataChanged }: TelegramInfraViewProps) {
  const [status, setStatus] = useState<TelegramStatusResponse | null>(null);
  const [health, setHealth] = useState<HealthStats | null>(null);
  const [allowedChatId, setAllowedChatId] = useState('');
  const [botUsername, setBotUsername] = useState('');
  const [pollingEnabled, setPollingEnabled] = useState(false);
  const [reminderHour, setReminderHour] = useState(9);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configNotice, setConfigNotice] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'init',
      sender: 'bot',
      text: 'Bot de Historia Médica listo. Haz clic en "/log" abajo para probar el registro guiado de síntomas en 4 pasos, o envía "/quick Migraña 7".',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [sendingBot, setSendingBot] = useState(false);

  const [infraTab, setInfraTab] = useState<'compose' | 'dockerfile' | 'caddy' | 'schema'>(
    'compose'
  );
  const [copiedTab, setCopiedTab] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const [tg, hl] = await Promise.all([api.getTelegramStatus(), api.getHealth()]);
      setStatus(tg);
      setHealth(hl);
      setAllowedChatId(tg.config.allowed_chat_id || '');
      setBotUsername(tg.config.bot_username || '');
      setPollingEnabled(tg.config.polling_enabled === 1);
      setReminderHour(tg.config.reminder_hour);
    } catch {
      // Ignorar errores transitorios
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function sendToSimulator(payload: {
    text?: string;
    callback_data?: string;
    label?: string;
  }) {
    setSendingBot(true);
    const userLabel = payload.label || payload.text || '';
    const userMsgId = `u-${Date.now()}`;
    setMessages((prev) => [...prev, { id: userMsgId, sender: 'user', text: userLabel }]);

    try {
      const reply = await api.simulateTelegram({
        chat_id: 'simulator-owner',
        text: payload.text,
        callback_data: payload.callback_data,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: 'bot',
          text: reply.text,
          buttons: reply.inline_keyboard,
        },
      ]);

      if (reply.loggedSymptom) {
        onDataChanged();
        void loadStatus();
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'bot',
          text: err instanceof Error ? err.message : 'Error en la simulación.',
        },
      ]);
    } finally {
      setSendingBot(false);
    }
  }

  function handleChatSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || sendingBot) return;
    setInputText('');
    void sendToSimulator({ text: trimmed });
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setConfigNotice(null);
    try {
      await api.updateTelegramConfig({
        allowed_chat_id: allowedChatId.trim() || null,
        bot_username: botUsername.trim() || null,
        polling_enabled: pollingEnabled,
        reminder_hour: reminderHour,
      });
      setConfigNotice('Configuración de Telegram guardada en SQLite.');
      void loadStatus();
    } catch (err) {
      setConfigNotice(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setSavingConfig(false);
    }
  }

  const activeSnippet =
    infraTab === 'compose'
      ? COMPOSE_SNIPPET
      : infraTab === 'dockerfile'
        ? DOCKERFILE_SNIPPET
        : infraTab === 'caddy'
          ? CADDY_SNIPPET
          : SCHEMA_SNIPPET;

  function handleCopySnippet() {
    void navigator.clipboard.writeText(activeSnippet);
    setCopiedTab(infraTab);
    setTimeout(() => setCopiedTab(null), 1800);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Bot de Telegram e Infraestructura en Casa
        </h1>
        <p className="text-xs text-slate-500">
          Prueba el registro guiado de síntomas directo a SQLite y despliega en tu servidor Alpine de
          2 GB de RAM con Caddy y OpenVPN.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-6">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Consola Interactiva del Bot de Telegram
              </h2>
              <p className="text-xs text-slate-500">
                Ejecuta la máquina de estados real del servidor: todo lo registrado aquí se guarda en SQLite.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {status ? `${status.recentTelegramLogsCount} reg. TG` : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
            {['/log', '/quick Migraña 7', '/refills', '/appointments', '/summary', '/help'].map(
              (cmd) => (
                <button
                  key={cmd}
                  type="button"
                  disabled={sendingBot}
                  onClick={() => void sendToSimulator({ text: cmd })}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-slate-700 hover:border-teal-600 hover:text-teal-800 whitespace-nowrap shrink-0 transition-colors"
                >
                  {cmd}
                </button>
              )
            )}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/40 p-5 max-h-[420px] min-h-[340px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs whitespace-pre-wrap leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-teal-700 text-white'
                      : 'border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  {msg.text}
                </div>

                {msg.buttons && msg.buttons.length > 0 ? (
                  <div className="mt-2 w-full max-w-[88%] space-y-1.5">
                    {msg.buttons.map((row, rIdx) => (
                      <div key={rIdx} className="flex flex-wrap gap-1.5">
                        {row.map((btn) => (
                          <button
                            key={btn.callback_data}
                            type="button"
                            disabled={sendingBot}
                            onClick={() =>
                              void sendToSimulator({
                                callback_data: btn.callback_data,
                                label: btn.text,
                              })
                            }
                            className="flex-1 min-w-[44px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-center text-[11px] font-medium text-slate-800 hover:border-teal-600 hover:bg-teal-50 whitespace-nowrap transition-colors"
                          >
                            {btn.text}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          <form
            onSubmit={handleChatSubmit}
            className="flex items-center gap-2 border-t border-slate-200 p-3"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder='Escribe /log o "Dolor de cabeza 6 tras pantallas"...'
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sendingBot || !inputText.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              Enviar
            </button>
          </form>
        </div>

        <div className="space-y-6 lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-teal-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Entorno Ligero SQLite y Bot
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {health ? `${health.rssMb} MB RSS · ${health.dbSizeKb} KB BD` : 'Cargando...'}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs">
              <div>
                <div className="text-slate-500">Token del Bot (Env Servidor)</div>
                <div className="mt-1 font-medium text-slate-900">
                  {status?.tokenConfigured
                    ? 'Configurado vía TELEGRAM_BOT_TOKEN'
                    : 'Sin definir (Simulador activo)'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Cabecera Secreta Webhook</div>
                <div className="mt-1 font-medium text-slate-900">
                  {status?.webhookSecretConfigured
                    ? 'Verificada con timingSafeEqual'
                    : 'Definir TELEGRAM_WEBHOOK_SECRET'}
                </div>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSaveConfig}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                Acceso al Bot y Modo de Entrega
              </h2>
            </div>

            {configNotice ? (
              <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
                {configNotice}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Chat ID Permitido (Telegram)
                </label>
                <input
                  type="text"
                  value={allowedChatId}
                  onChange={(e) => setAllowedChatId(e.target.value)}
                  placeholder="Envía /pair al bot para obtener tu ID"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Usuario del Bot
                </label>
                <input
                  type="text"
                  value={botUsername}
                  onChange={(e) => setBotUsername(e.target.value)}
                  placeholder="@mi_historia_medica_bot"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Hora Revisión Diaria de Recetas (0–23)
                </label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={reminderHour}
                  onChange={(e) => setReminderHour(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs tabular-nums focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div className="flex items-end">
                <label className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <span className="font-medium text-slate-700">
                    Activar Long-Polling (Sin Puerto Público)
                  </span>
                  <input
                    type="checkbox"
                    checked={pollingEnabled}
                    onChange={(e) => setPollingEnabled(e.target.checked)}
                    className="h-4 w-4 accent-teal-700"
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-[11px] text-slate-500">
                Usa Long-Polling detrás de OpenVPN, o Webhook vía Caddy TLS.
              </span>
              <button
                type="submit"
                disabled={savingConfig}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {savingConfig ? 'Guardando...' : 'Guardar Configuración'}
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Kit de Despliegue Alpine 2 GB RAM + Caddy
                </h2>
                <p className="text-xs text-slate-500">
                  Configuraciones listas para montar tu base SQLite actual en el servidor casero.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopySnippet}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {copiedTab === infraTab ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copiar
                  </>
                )}
              </button>
            </div>

            <div className="mb-3 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['compose', 'compose.yaml'],
                  ['dockerfile', 'Dockerfile'],
                  ['caddy', 'Caddyfile'],
                  ['schema', 'Esquema SQLite'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setInfraTab(key)}
                  className={`flex-1 rounded-md px-2.5 py-1.5 font-mono text-[11px] font-medium whitespace-nowrap transition-colors ${
                    infraTab === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
              {activeSnippet}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
