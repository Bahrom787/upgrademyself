import {
  AI_PROVIDER_KINDS,
  cleanBaseUrl,
  PROVIDER_PRESETS,
  providerDraft,
  ProviderUrlError,
  type AiProvider,
  type AiProviderKind,
  type Language,
} from '@system/core';
import { windowOf, type ModelInfo } from '@system/core/ai-core';
import { PlugZap, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useActions } from '@/data/actions';
import { formatNumber } from '@/data/format';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Chip, Field, Input, Select } from '@/ui/Field';
import {
  AiRequestError,
  getApiKey,
  isLocalProvider,
  listModels,
  setApiKey,
  suggestModel,
} from './client';

type Check =
  | { state: 'idle' }
  | { state: 'busy' }
  | { state: 'ok'; models: ModelInfo[] }
  | { state: 'error'; kind: string; detail: string };

export function ProviderDialog({
  provider,
  initialKind,
  onClose,
}: {
  provider: AiProvider | null;
  initialKind: AiProviderKind;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const actions = useActions();
  const [values, setValues] = useState(() =>
    provider
      ? {
          kind: provider.kind,
          name: provider.name,
          baseUrl: provider.baseUrl,
          model: provider.model,
          temperature: provider.temperature,
          maxTokens: provider.maxTokens,
        }
      : providerDraft(initialKind),
  );
  // The key is never shown back: the field starts empty and only replaces the saved one.
  const [apiKey, setKeyField] = useState('');
  const hasKey = provider ? getApiKey(provider.id) !== '' : false;
  const [urlError, setUrlError] = useState<string | null>(null);
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  const set = (patch: Partial<typeof values>): void => {
    setValues((current) => ({ ...current, ...patch }));
    setUrlError(null);
    setCheck({ state: 'idle' });
  };

  const cleaned = (): string | null => {
    try {
      return cleanBaseUrl(values.baseUrl);
    } catch (error) {
      setUrlError(
        t(
          error instanceof ProviderUrlError && error.reason === 'insecure'
            ? 'ai.provider.urlInsecure'
            : 'ai.provider.urlInvalid',
        ),
      );
      return null;
    }
  };
  const local = ((): boolean => {
    try {
      return isLocalProvider({ baseUrl: cleanBaseUrl(values.baseUrl) });
    } catch {
      return false;
    }
  })();

  const models = check.state === 'ok' ? check.models : [];
  const chosen = models.find((model) => model.id === values.model);
  const context = chosen && (windowOf(chosen) ?? chosen.context_max);

  const test = async (): Promise<void> => {
    const baseUrl = cleaned();
    if (!baseUrl) return;
    setCheck({ state: 'busy' });
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const models = await listModels(
        { ...values, baseUrl, id: provider?.id ?? 'draft', createdAt: '', updatedAt: '' },
        apiKey || (provider ? getApiKey(provider.id) : ''),
        controller.signal,
      );
      setCheck({ state: 'ok', models });
      if (!values.model && models.length > 0) {
        setValues((current) => ({ ...current, model: suggestModel(models) }));
      }
    } catch (error) {
      const failure = error instanceof AiRequestError ? error : new AiRequestError('unreachable');
      setCheck({
        state: 'error',
        kind: failure.kind === 'stopped' ? 'unreachable' : failure.kind,
        detail: failure.detail,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!values.name.trim()) return;
    if (!cleaned()) return;
    const saved = await actions.saveAiProvider(provider?.id ?? null, values);
    if (!saved) return;
    if (apiKey) setApiKey(saved.id, apiKey);
    await actions.saveAiSettings({ activeProviderId: saved.id });
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(provider ? 'ai.provider.editTitle' : 'ai.provider.new')}
      footer={
        <>
          {provider && (
            <Button
              variant="danger"
              className="mr-auto"
              onClick={() => {
                setApiKey(provider.id, '');
                void actions.deleteAiProvider(provider.id);
                onClose();
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span className="max-sm:sr-only">{t('common.delete')}</span>
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form="provider-form">
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id="provider-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="grid gap-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('ai.provider.kind')} htmlFor="provider-kind">
            <Select
              id="provider-kind"
              value={values.kind}
              onChange={(event) => {
                const kind = event.target.value as AiProviderKind;
                set({
                  kind,
                  name: PROVIDER_PRESETS[kind].name,
                  baseUrl: PROVIDER_PRESETS[kind].baseUrl,
                  model: '',
                });
              }}
            >
              {AI_PROVIDER_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`ai.provider.kinds.${kind}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('ai.provider.name')} htmlFor="provider-name">
            <Input
              id="provider-name"
              maxLength={60}
              value={values.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </Field>
        </div>

        <Field
          label={t('ai.provider.url')}
          htmlFor="provider-url"
          hint={t('ai.provider.urlHint')}
          error={urlError ?? undefined}
        >
          <Input
            id="provider-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            maxLength={300}
            value={values.baseUrl}
            onChange={(event) => set({ baseUrl: event.target.value })}
          />
        </Field>
        <p className="-mt-2 flex flex-wrap items-center gap-2 text-sm">
          <Chip tone={local ? 'success' : 'warn'}>{t(local ? 'ai.local' : 'ai.remote')}</Chip>
          <span className="text-muted">
            {t(local ? 'ai.provider.localHint' : 'ai.provider.remoteHint')}
          </span>
        </p>

        <Field
          label={t('ai.provider.key')}
          htmlFor="provider-key"
          hint={t(
            hasKey
              ? 'ai.provider.keySaved'
              : PROVIDER_PRESETS[values.kind].needsKey
                ? 'ai.provider.keyNeeded'
                : 'ai.provider.keyOptional',
          )}
        >
          <Input
            id="provider-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(event) => {
              setKeyField(event.target.value);
              setCheck({ state: 'idle' });
            }}
          />
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void test()} disabled={check.state === 'busy'}>
            <PlugZap className="h-4 w-4" aria-hidden="true" />
            {t('ai.provider.test')}
          </Button>
          <p className="min-w-0 flex-1 text-sm" role="status" data-testid="provider-check">
            {check.state === 'busy' && (
              <span className="text-muted">{t('ai.provider.testing')}</span>
            )}
            {check.state === 'ok' && (
              <span className="text-success">
                {t('ai.provider.testOk', { count: check.models.length })}
              </span>
            )}
            {check.state === 'error' && (
              <span className="text-danger">
                {t(`ai.error.${check.kind}`)}
                {check.detail ? ` (${check.detail})` : ''}
              </span>
            )}
          </p>
        </div>

        <Field
          label={t('ai.provider.model')}
          htmlFor="provider-model"
          hint={t('ai.provider.modelHint')}
        >
          <Input
            id="provider-model"
            list="provider-models"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            value={values.model}
            onChange={(event) =>
              setValues((current) => ({ ...current, model: event.target.value }))
            }
          />
          <datalist id="provider-models">
            {models.map((model) => (
              <option key={model.id} value={model.id} />
            ))}
          </datalist>
        </Field>
        {chosen && (chosen.loaded !== undefined || context !== undefined) && (
          <p className="-mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="model-facts">
            {chosen.loaded !== undefined && (
              <Chip tone={chosen.loaded ? 'success' : 'neutral'}>
                {t(chosen.loaded ? 'ai.provider.loaded' : 'ai.provider.notLoaded')}
              </Chip>
            )}
            {context !== undefined && (
              <span className="text-muted">
                {t(windowOf(chosen) ? 'ai.provider.contextNow' : 'ai.provider.contextMax', {
                  tokens: formatNumber(context, i18n.language as Language),
                })}
              </span>
            )}
          </p>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Field label={t('ai.provider.temperature')} htmlFor="provider-temperature">
            <Input
              id="provider-temperature"
              type="number"
              step="0.1"
              min={0}
              max={2}
              value={values.temperature}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  temperature: Math.max(0, Math.min(2, Number(event.target.value) || 0)),
                }))
              }
            />
          </Field>
          <Field label={t('ai.provider.maxTokens')} htmlFor="provider-max-tokens">
            <Input
              id="provider-max-tokens"
              type="number"
              inputMode="numeric"
              min={64}
              max={32000}
              value={values.maxTokens}
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  maxTokens: Math.max(
                    64,
                    Math.min(32_000, Math.round(Number(event.target.value) || 64)),
                  ),
                }))
              }
            />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}
