import {
  addDays,
  AI_CONTEXT_PARTS,
  AI_PROVIDER_KINDS,
  buildAiContext,
  buildSystemPrompt,
  dayKey,
  historyForRequest,
  parseAiActions,
  periodSummary,
  PROVIDER_PRESETS,
  startOfWeek,
  visibleAnswer,
  type AiAction,
  type AiContextData,
  type AiMessage,
  type AiProvider,
  type AiProviderKind,
  type Language,
} from '@system/core';
import { redact, type Notice, type Stats } from '@system/core/ai-core';
import { Bot, Check, Eye, Plus, Search, Send, Settings2, Square, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { formatNumber } from '@/data/format';
import {
  useAiConversations,
  useAiMemories,
  useAiMessages,
  useAiProviders,
  useBooks,
  useCalendarEvents,
  useCampaigns,
  useGoals,
  useHabitCompletions,
  useHabits,
  usePlayer,
  useProjects,
  useQuests,
  useReadingSessions,
  useSettings,
  useSkills,
  useXpLedger,
} from '@/data/queries';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { Dialog } from '@/ui/Dialog';
import { Chip, Input, Select, Textarea } from '@/ui/Field';
import { Markdown } from '@/ui/Markdown';
import { PageHeader, Panel, PanelTitle } from '@/ui/Panel';
import {
  AI_ERROR_KINDS,
  AiRequestError,
  findLocalServers,
  getApiKey,
  isLocalProvider,
  providerHost,
  resolveModel,
  streamChat,
} from './client';
import { ProviderDialog } from './ProviderDialog';

const QUICK = [
  'today',
  'studyPlan',
  'schedule',
  'campaign',
  'skills',
  'daySummary',
  'weekSummary',
] as const;

function useContextData(): AiContextData {
  const data: AiContextData = {
    player: usePlayer(),
    settings: useSettings(),
    quests: useQuests(),
    goals: useGoals(),
    campaigns: useCampaigns(),
    habits: useHabits(),
    habitCompletions: useHabitCompletions(),
    events: useCalendarEvents(),
    skills: useSkills(),
    ledger: useXpLedger(),
    projects: useProjects(),
    books: useBooks(),
    readingSessions: useReadingSessions(),
    memories: useAiMemories(),
  };
  return data;
}

/** A change the assistant suggested: shown in full, applied only on the user's word. */
function Suggestion({ message, action }: { message: AiMessage; action: AiAction }) {
  const { t } = useTranslation();
  const actions = useActions();
  const [busy, setBusy] = useState(false);
  return (
    <li
      className={cn(
        'rounded-lg border p-3',
        action.status === 'applied' ? 'border-success/50' : 'border-line',
      )}
      data-testid="ai-suggestion"
      data-status={action.status}
    >
      <p className="flex flex-wrap items-center gap-2">
        <Chip tone="accent">{t(`ai.kind.${action.kind}`)}</Chip>
        <span className="min-w-0 flex-1 break-words">
          {action.kind === 'quest' && typeof action.payload.difficulty === 'string'
            ? `${String(action.payload.title)} · ${t(`quest.difficulty.${action.payload.difficulty}`)} · ${String(action.payload.xpReward)} XP`
            : action.summary}
        </span>
      </p>
      {action.kind === 'note' && typeof action.payload.body === 'string' && (
        <p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-sm text-muted">
          {action.payload.body}
        </p>
      )}
      {action.kind === 'quest' &&
        typeof action.payload.description === 'string' &&
        action.payload.description && (
          <p className="mt-2 break-words text-sm text-muted">{action.payload.description}</p>
        )}
      <div className="mt-2 flex flex-wrap gap-2">
        {action.status === 'pending' ? (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void actions.applyAiAction(message.id, action).finally(() => setBusy(false));
              }}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {t('ai.apply')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void actions.dismissAiAction(message.id, action)}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              {t('ai.dismiss')}
            </Button>
          </>
        ) : (
          <span
            className={cn('text-sm', action.status === 'applied' ? 'text-success' : 'text-muted')}
          >
            {t(action.status === 'applied' ? 'ai.appliedState' : 'ai.dismissedState')}
          </span>
        )}
      </div>
    </li>
  );
}

function ContextDialog({ data, onClose }: { data: AiContextData; onClose: () => void }) {
  const { t } = useTranslation();
  const actions = useActions();
  const { settings, memories } = data;
  const [memory, setMemory] = useState('');
  const preview = useMemo(
    // As it will be sent: whatever looks like a password or a key is masked there too.
    () => redact(buildAiContext(data, settings.ai.context, new Date())).text,
    [data, settings.ai.context],
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('ai.context.title')}
      description={t('ai.context.body')}
      size="lg"
    >
      <div className="grid gap-5">
        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">{t('ai.context.parts')}</legend>
          <ul className="grid gap-x-4 sm:grid-cols-2 md:grid-cols-3">
            {AI_CONTEXT_PARTS.map((part) => (
              <li key={part}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-[var(--sys-primary)]"
                    checked={settings.ai.context.includes(part)}
                    onChange={(event) =>
                      void actions.saveAiSettings({
                        context: event.target.checked
                          ? [...settings.ai.context, part]
                          : settings.ai.context.filter((item) => item !== part),
                      })
                    }
                  />
                  {t(`ai.context.part.${part}`)}
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">{t('ai.context.journal')}</p>
        </fieldset>

        <section>
          <h3 className="mb-1.5 font-sans text-sm font-medium text-muted">
            {t('ai.memory.title')}
          </h3>
          {memories.length > 0 && (
            <ul className="mb-2 flex flex-col" data-testid="ai-memories">
              {memories.map((item) => (
                <li key={item.id} className="flex min-h-10 items-center gap-2">
                  <span className="min-w-0 flex-1 break-words">{item.text}</span>
                  <button
                    type="button"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                    aria-label={t('ai.memory.delete', { text: item.text })}
                    onClick={() => void actions.deleteAiMemory(item.id)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!memory.trim()) return;
              void actions.addAiMemory(memory);
              setMemory('');
            }}
          >
            <Input
              aria-label={t('ai.memory.add')}
              placeholder={t('ai.memory.placeholder')}
              maxLength={500}
              value={memory}
              onChange={(event) => setMemory(event.target.value)}
            />
            <Button type="submit" disabled={!memory.trim()}>
              {t('common.add')}
            </Button>
          </form>
        </section>

        <section>
          <h3 className="mb-1.5 font-sans text-sm font-medium text-muted">
            {t('ai.context.preview')}
          </h3>
          <pre
            className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-deep/70 p-3 text-xs leading-relaxed"
            data-testid="ai-context-preview"
          >
            {preview}
          </pre>
        </section>
      </div>
    </Dialog>
  );
}

/** Local servers that are running now, found on the user's word. */
function LocalServers({ onFound }: { onFound: (kinds: string[]) => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'busy' | 'none' | 'found'>('idle');
  return (
    <p className="mt-4 flex flex-wrap items-center gap-3 text-sm">
      <Button
        size="sm"
        disabled={state === 'busy'}
        onClick={() => {
          setState('busy');
          void findLocalServers().then((kinds) => {
            onFound(kinds);
            setState(kinds.length > 0 ? 'found' : 'none');
          });
        }}
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        {t('ai.setup.find')}
      </Button>
      <span role="status" className="min-w-0 flex-1 text-muted" data-testid="ai-found">
        {state === 'busy' && t('ai.provider.testing')}
        {state === 'none' && t('ai.setup.findNone')}
        {state === 'found' && t('ai.setup.findDone')}
      </span>
    </p>
  );
}

export function AiPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language as Language;
  const actions = useActions();
  const data = useContextData();
  const { settings, skills, ledger } = data;
  const providers = useAiProviders();
  const conversations = useAiConversations();
  const allMessages = useAiMessages();
  const provider =
    providers.find((item) => item.id === settings.ai.activeProviderId) ?? providers[0];

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [streaming, setStreaming] = useState<string | null>(null);
  const [providerDialog, setProviderDialog] = useState<{
    provider: AiProvider | null;
    kind: AiProviderKind;
  } | null>(null);
  const [contextOpen, setContextOpen] = useState(false);
  const [consentFor, setConsentFor] = useState<string | null>(null);
  const [running, setRunning] = useState<string[]>([]);
  // About the last request only, and only on this screen: the database keeps none of it.
  const [notices, setNotices] = useState<Notice[]>([]);
  const [figures, setFigures] = useState<{ messageId: string; stats: Stats } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const messages = allMessages.filter((message) => message.conversationId === conversationId);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, streaming]);
  useEffect(() => () => controller.current?.abort(), []);

  const today = dayKey(new Date(), settings.timeZone);
  const day = periodSummary(ledger, today, today, settings.timeZone);
  const week = periodSummary(
    ledger,
    startOfWeek(today),
    addDays(startOfWeek(today), 6),
    settings.timeZone,
  );

  const run = async (text: string, consent = settings.ai.remoteConsent): Promise<void> => {
    if (!provider || streaming !== null) return;
    let id = conversationId;
    if (!id) {
      const created = await actions.createAiConversation(text);
      if (!created) return;
      id = created.id;
      setConversationId(id);
    }
    const sent = await actions.appendAiMessage({ conversationId: id, role: 'user', content: text });
    if (!sent) return;

    const system = buildSystemPrompt(
      language,
      buildAiContext(data, settings.ai.context, new Date()),
    );
    const history = historyForRequest(
      [...allMessages.filter((message) => message.conversationId === id), sent],
      settings.ai.historyMessages,
    );
    const abort = new AbortController();
    controller.current = abort;
    setStreaming('');
    setNotices([]);
    setFigures(null);
    const apiKey = getApiKey(provider.id);
    let model = provider.model;
    let partial = '';
    try {
      const target = await resolveModel(provider, apiKey, abort.signal);
      model = target.model;
      const { text: answer, stats } = await streamChat({
        ...target,
        provider,
        apiKey,
        messages: [{ role: 'system', content: system }, ...history],
        consent,
        signal: abort.signal,
        onText: (soFar) => {
          partial = soFar;
          setStreaming(soFar);
        },
        onNotice: (notice) => setNotices((current) => [...current, notice]),
      });
      const saved = await actions.appendAiMessage({
        conversationId: id,
        role: 'assistant',
        content: answer,
        actions: parseAiActions(answer, skills),
        model: `${provider.name} · ${model}`,
      });
      if (saved) setFigures({ messageId: saved.id, stats });
    } catch (error) {
      const kind = error instanceof AiRequestError ? error.kind : 'server';
      const detail = error instanceof AiRequestError ? error.detail : '';
      await actions.appendAiMessage({
        conversationId: id,
        role: 'assistant',
        // Whatever arrived before the failure is kept, but no suggestions are taken from it.
        content: partial,
        model: `${provider.name} · ${model}`,
        error: `${kind}${detail ? `: ${detail}` : ''}`.slice(0, 500),
      });
    } finally {
      controller.current = null;
      setStreaming(null);
    }
  };

  const send = (text: string): void => {
    const clean = text.trim();
    if (!clean || !provider) return;
    // Anything that leaves this device needs a clear yes first.
    if (!isLocalProvider(provider) && !settings.ai.remoteConsent) {
      setConsentFor(clean);
      return;
    }
    setDraft('');
    void run(clean);
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    send(draft);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(draft);
    }
  };

  const errorText = (error: string): string => {
    const [kind = 'server', ...rest] = error.split(': ');
    const known = AI_ERROR_KINDS.some((item) => item === kind);
    return `${t(`ai.error.${known ? kind : 'server'}`)}${rest.length > 0 ? ` (${rest.join(': ')})` : ''}`;
  };

  const openConversation = (next: string | null): void => {
    setConversationId(next);
    setNotices([]);
  };

  const figuresText = ({ ttft_ms, tokens_per_second, context_used }: Stats): string =>
    [
      ttft_ms !== undefined &&
        t('ai.figures.first', { seconds: formatNumber(Math.round(ttft_ms / 100) / 10, language) }),
      tokens_per_second !== undefined &&
        t('ai.figures.speed', { speed: formatNumber(Math.round(tokens_per_second), language) }),
      context_used !== undefined &&
        context_used >= 0.01 &&
        t('ai.figures.context', { percent: Math.round(context_used * 100) }),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.ai')}
        lead={t('ai.lead')}
        actions={
          provider ? (
            <>
              <Button onClick={() => setContextOpen(true)}>
                <Eye className="h-4 w-4" aria-hidden="true" />
                {t('ai.context.open')}
              </Button>
              <Button onClick={() => setProviderDialog({ provider, kind: provider.kind })}>
                <Settings2 className="h-4 w-4" aria-hidden="true" />
                {t('ai.provider.open')}
              </Button>
            </>
          ) : undefined
        }
      />

      {!provider ? (
        <Panel marked className="p-5" data-testid="ai-setup">
          <p className="flex items-center gap-2 font-display text-lg">
            <Bot className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('ai.setup.title')}
          </p>
          <p className="mt-1 max-w-[70ch] text-muted">{t('ai.setup.body')}</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {AI_PROVIDER_KINDS.map((kind) => (
              <li key={kind}>
                <button
                  type="button"
                  className="sys-window flex h-full w-full flex-col gap-1 p-4 text-left hover:border-primary/60"
                  onClick={() => setProviderDialog({ provider: null, kind })}
                >
                  <span className="flex items-center gap-2 font-medium">
                    {PROVIDER_PRESETS[kind].name}
                    {kind === 'lmstudio' && <Chip tone="primary">{t('ai.setup.recommended')}</Chip>}
                    <Chip tone={kind === 'openrouter' ? 'warn' : 'success'}>
                      {t(kind === 'openrouter' ? 'ai.remote' : 'ai.local')}
                    </Chip>
                    {running.includes(kind) && <Chip tone="success">{t('ai.setup.running')}</Chip>}
                  </span>
                  <span className="text-sm text-muted">{t(`ai.setup.${kind}`)}</span>
                </button>
              </li>
            ))}
          </ul>
          <LocalServers onFound={setRunning} />
          <p className="mt-4 max-w-[75ch] text-sm text-muted">{t('ai.setup.cors')}</p>
        </Panel>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            <Panel className="p-3">
              <div
                className="mb-2 flex flex-wrap items-center gap-2 px-1 text-sm"
                data-testid="ai-provider"
              >
                <span className="min-w-0 flex-1 truncate font-medium">{provider.name}</span>
                <Chip tone={isLocalProvider(provider) ? 'success' : 'warn'}>
                  {t(isLocalProvider(provider) ? 'ai.local' : 'ai.remote')}
                </Chip>
              </div>
              {providers.length > 1 && (
                <Select
                  className="mb-2"
                  aria-label={t('ai.provider.active')}
                  value={provider.id}
                  onChange={(event) =>
                    void actions.saveAiSettings({ activeProviderId: event.target.value })
                  }
                >
                  {providers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
              )}
              <div className="flex flex-col gap-1">
                <Button
                  size="sm"
                  onClick={() => {
                    openConversation(null);
                    setDraft('');
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('ai.newChat')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setProviderDialog({ provider: null, kind: 'ollama' })}
                >
                  {t('ai.provider.add')}
                </Button>
              </div>
              {conversations.length > 0 && (
                <ul
                  className="mt-2 flex max-h-64 flex-col overflow-y-auto"
                  data-testid="ai-conversations"
                >
                  {conversations.map((conversation) => (
                    <li key={conversation.id} className="flex items-center">
                      <button
                        type="button"
                        aria-current={conversation.id === conversationId ? 'true' : undefined}
                        className={cn(
                          'min-h-10 min-w-0 flex-1 truncate rounded-lg px-2 text-left text-sm hover:bg-fg/5',
                          conversation.id === conversationId && 'bg-primary/10 text-primary',
                        )}
                        onClick={() => openConversation(conversation.id)}
                      >
                        {conversation.title || t('ai.untitled')}
                      </button>
                      <button
                        type="button"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
                        aria-label={t('ai.deleteChat', { title: conversation.title })}
                        onClick={() => {
                          if (conversation.id === conversationId) openConversation(null);
                          void actions.deleteAiConversation(conversation.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel className="p-4" data-testid="ai-local-summary">
              <PanelTitle>{t('ai.summary.title')}</PanelTitle>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted">{t('ai.summary.today')}</dt>
                  <dd className="font-display text-lg tabular-nums">{day.xp} XP</dd>
                </div>
                <div>
                  <dt className="text-muted">{t('ai.summary.week')}</dt>
                  <dd className="font-display text-lg tabular-nums">{week.xp} XP</dd>
                </div>
              </dl>
              {Object.keys(week.bySource).length > 0 && (
                <ul className="mt-3 flex flex-col gap-1 text-sm">
                  {Object.entries(week.bySource)
                    .filter(([, amount]) => amount !== 0)
                    .sort((a, b) => b[1] - a[1])
                    .map(([source, amount]) => (
                      <li key={source} className="flex justify-between gap-3">
                        <span className="text-muted">{t(`ledger.source.${source}`)}</span>
                        <span className="tabular-nums">{amount}</span>
                      </li>
                    ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-muted">
                {t('ai.summary.hint', { count: week.activeDays })}
              </p>
            </Panel>
          </div>

          <Panel className="flex min-h-[26rem] min-w-0 flex-col p-4">
            <div
              className="flex min-h-0 flex-1 flex-col gap-4"
              aria-live="polite"
              data-testid="ai-messages"
            >
              {messages.length === 0 && streaming === null && (
                <div className="flex flex-col gap-3">
                  <p className="text-muted">{t('ai.empty')}</p>
                  <ul className="flex flex-wrap gap-2">
                    {QUICK.map((id) => (
                      <li key={id}>
                        <Button size="sm" onClick={() => send(t(`ai.quick.${id}.prompt`))}>
                          {t(`ai.quick.${id}.label`)}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {messages.map((message) =>
                message.role === 'user' ? (
                  <p
                    key={message.id}
                    className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-primary/15 px-4 py-2"
                    data-testid="ai-user-message"
                  >
                    {message.content}
                  </p>
                ) : (
                  <article key={message.id} className="max-w-[92%]" data-testid="ai-answer">
                    {visibleAnswer(message.content) && (
                      <Markdown text={visibleAnswer(message.content)} />
                    )}
                    {message.error && (
                      <p
                        className="mt-2 rounded-lg border border-danger/50 bg-danger/10 px-3 py-2 text-sm"
                        role="alert"
                      >
                        {errorText(message.error)}
                      </p>
                    )}
                    {message.actions.length > 0 && (
                      <section className="mt-3">
                        <h3 className="mb-2 font-sans text-sm font-medium text-muted">
                          {t('ai.suggestions')}
                        </h3>
                        <ul className="flex flex-col gap-2">
                          {message.actions.map((action) => (
                            <Suggestion key={action.id} message={message} action={action} />
                          ))}
                        </ul>
                      </section>
                    )}
                    {message.model && <p className="mt-1 text-xs text-muted">{message.model}</p>}
                    {figures?.messageId === message.id && figuresText(figures.stats) && (
                      <p className="text-xs text-muted" data-testid="ai-figures">
                        {figuresText(figures.stats)}
                      </p>
                    )}
                  </article>
                ),
              )}
              {streaming !== null && (
                <article className="max-w-[92%]" data-testid="ai-streaming">
                  {visibleAnswer(streaming) ? (
                    <Markdown text={visibleAnswer(streaming)} />
                  ) : (
                    <p className="anim-pulse text-muted">{t('ai.thinking')}</p>
                  )}
                </article>
              )}
              {[...new Set(notices.map((notice) => notice.kind))].map((kind) => (
                <p key={kind} className="text-sm text-muted" data-testid="ai-notice">
                  {t(`ai.notice.${kind}`)}
                </p>
              ))}
              <div ref={bottom} />
            </div>

            <form onSubmit={submit} className="mt-4 flex items-end gap-2 border-t border-line pt-4">
              <Textarea
                aria-label={t('ai.message')}
                placeholder={t('ai.placeholder')}
                rows={2}
                maxLength={8000}
                className="min-h-11"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
              />
              {streaming !== null ? (
                <Button variant="danger" onClick={() => controller.current?.abort()}>
                  <Square className="h-4 w-4" aria-hidden="true" />
                  {t('ai.stop')}
                </Button>
              ) : (
                <Button variant="primary" type="submit" disabled={!draft.trim()}>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {t('ai.send')}
                </Button>
              )}
            </form>
            <p className="mt-2 text-xs text-muted">{t('ai.disclaimer')}</p>
          </Panel>
        </div>
      )}

      {providerDialog && (
        <ProviderDialog
          key={providerDialog.provider?.id ?? `new-${providerDialog.kind}`}
          provider={providerDialog.provider}
          initialKind={providerDialog.kind}
          onClose={() => setProviderDialog(null)}
        />
      )}
      {contextOpen && <ContextDialog data={data} onClose={() => setContextOpen(false)} />}
      <Dialog
        open={consentFor !== null}
        onOpenChange={(open) => !open && setConsentFor(null)}
        title={t('ai.consent.title')}
        description={provider ? t('ai.consent.body', { host: providerHost(provider) }) : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConsentFor(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const text = consentFor;
                setConsentFor(null);
                void actions.saveAiSettings({ remoteConsent: true }).then(() => {
                  if (text) {
                    setDraft('');
                    void run(text, true);
                  }
                });
              }}
            >
              {t('ai.consent.agree')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2 text-sm" data-testid="ai-consent">
          <p>{t('ai.consent.parts')}</p>
          <ul className="flex flex-wrap gap-1.5">
            {settings.ai.context.map((part) => (
              <li key={part}>
                <Chip>{t(`ai.context.part.${part}`)}</Chip>
              </li>
            ))}
          </ul>
          <p className="text-muted">{t('ai.context.journal')}</p>
        </div>
      </Dialog>
    </div>
  );
}
