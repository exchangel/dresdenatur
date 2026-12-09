import { useEffect, useState } from 'preact/hooks';
import { LANGS, type Lang } from '../lib/schema';
import { SCORE_DEFAULTS, VAPID_PUBLIC_KEY } from '../lib/config';
import { t, type Key } from '../i18n';
import {
  DEFAULT_SETTINGS,
  deleteRecord,
  liveRecords,
  saveRecord,
  updateSettings,
  useAppState,
} from '../store/state';
import {
  exportBackup,
  forgetCreds,
  getCreds,
  getSyncStatus,
  importBackup,
  onSyncStatus,
  saveCreds,
  syncNow,
  type SyncStatus,
} from '../store/sync';
import { useLang } from '../ui/parts';

const LANG_NAMES: Record<Lang, string> = { en: 'English', de: 'Deutsch', tr: 'Türkçe' };

function Sync() {
  const lang = useLang();
  const [status, setStatus] = useState<SyncStatus>(getSyncStatus());
  const [hasCreds, setHasCreds] = useState(false);
  const [token, setToken] = useState('');
  const [pass, setPass] = useState('');
  useEffect(() => onSyncStatus(setStatus), []);
  useEffect(() => {
    void getCreds().then((c) => setHasCreds(!!c));
  }, [status.state]);

  const save = async () => {
    await saveCreds({ token: token.trim(), passphrase: pass });
    setToken('');
    setPass('');
    setHasCreds(true);
    await syncNow();
  };

  const msg =
    status.state === 'running'
      ? t(lang, 'sync.running')
      : status.state === 'ok'
        ? t(lang, 'sync.ok', { time: new Date(status.at!).toLocaleString(lang) })
        : status.state === 'error'
          ? t(lang, 'sync.error', { msg: status.message ?? '' })
          : status.state === 'idle'
            ? t(lang, 'sync.never')
            : t(lang, 'sync.notSet');

  return (
    <section>
      <h2>{t(lang, 'settings.sync')}</h2>
      <p class="muted">{t(lang, 'settings.syncHint')}</p>
      <p role="status">{msg}</p>
      {hasCreds ? (
        <div class="btn-row">
          <button class="btn" onClick={() => void syncNow()} disabled={status.state === 'running'}>
            {t(lang, 'sync.now')}
          </button>
          <button
            class="btn ghost"
            onClick={() => void forgetCreds().then(() => setHasCreds(false))}
          >
            {t(lang, 'sync.forget')}
          </button>
        </div>
      ) : (
        <>
          <label class="field">
            {t(lang, 'sync.token')}
            <input
              type="password"
              autocomplete="off"
              value={token}
              onInput={(e) => setToken(e.currentTarget.value)}
            />
          </label>
          <label class="field">
            {t(lang, 'sync.passphrase')}
            <input
              type="password"
              autocomplete="new-password"
              value={pass}
              onInput={(e) => setPass(e.currentTarget.value)}
            />
          </label>
          <button class="btn" disabled={!token || pass.length < 8} onClick={() => void save()}>
            {t(lang, 'sync.save')}
          </button>
        </>
      )}
    </section>
  );
}

function Backup() {
  const lang = useLang();
  const [msg, setMsg] = useState('');
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportBackup()], { type: 'application/json' }));
    a.download = `dresdenatur-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const n = await importBackup(await file.text());
      setMsg(t(lang, 'backup.imported', { n }));
    } catch (e) {
      setMsg(t(lang, 'backup.failed', { msg: e instanceof Error ? e.message : String(e) }));
    }
  };
  return (
    <section>
      <h2>{t(lang, 'settings.backup')}</h2>
      <div class="btn-row">
        <button class="btn" onClick={download}>
          {t(lang, 'backup.export')}
        </button>
        <label class="btn ghost">
          {t(lang, 'backup.import')}
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => void upload(e.currentTarget.files?.[0])}
          />
        </label>
      </div>
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}

function urlB64ToUint8Array(s: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

interface PushData {
  device: string;
  subscription: PushSubscriptionJSON;
  since: string;
}

const deviceLabel = () => {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac/.test(ua)) return 'Mac';
  return 'Browser';
};

// Each device that turns notifications on keeps its push address as a record, so it syncs
// (encrypted) to the other devices. The PC can then copy all of them into the
// PUSH_SUBSCRIPTION secret without anything being typed on the phone.
function Push() {
  const lang = useLang();
  const { deviceId } = useAppState();
  const [msg, setMsg] = useState('');
  const [here, setHere] = useState(false);
  const supported = 'serviceWorker' in navigator && 'PushManager' in window;
  const id = `push_${deviceId}`;
  const all = liveRecords<PushData>('push');

  useEffect(() => {
    if (!supported) return;
    void navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((s) => setHere(!!s));
  }, []);

  const turnOn = async () => {
    setMsg('');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') throw new Error(t(lang, 'push.denied'));
      const reg = await navigator.serviceWorker.ready;
      const s =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC_KEY),
        }));
      await saveRecord<PushData>(
        'push',
        { device: deviceLabel(), subscription: s.toJSON(), since: new Date().toISOString() },
        id,
      );
      setHere(true);
      setMsg(t(lang, 'push.on'));
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const turnOff = async () => {
    const reg = await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    await deleteRecord(id);
    setHere(false);
    setMsg(t(lang, 'push.off'));
  };

  const test = async () => {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(t(lang, 'app.name'), {
      body: t(lang, 'push.testBody'),
      icon: 'icons/icon-192.png',
    });
  };

  const secret = JSON.stringify(all.map((r) => r.data.subscription));

  return (
    <section>
      <h2>{t(lang, 'settings.push')}</h2>
      <p class="muted">{t(lang, 'push.hint')}</p>
      {!supported ? (
        <p>{t(lang, 'push.unsupported')}</p>
      ) : !VAPID_PUBLIC_KEY ? (
        <p>{t(lang, 'push.noKey')}</p>
      ) : (
        <div class="btn-row">
          {here ? (
            <>
              <button class="btn" onClick={() => void test()}>
                {t(lang, 'push.test')}
              </button>
              <button class="btn ghost" onClick={() => void turnOff()}>
                {t(lang, 'push.turnOff')}
              </button>
            </>
          ) : (
            <button class="btn" onClick={() => void turnOn()}>
              {t(lang, 'push.turnOn')}
            </button>
          )}
        </div>
      )}
      {all.length > 0 && (
        <>
          <ul class="checks">
            {all.map((r) => (
              <li>
                <span>
                  {r.data.device}
                  {r.id === id && <small class="muted"> ({t(lang, 'push.thisDevice')})</small>}
                </span>
                <small class="muted">{r.data.since.slice(0, 10)}</small>
              </li>
            ))}
          </ul>
          <p class="muted">{t(lang, 'push.secretHint')}</p>
          <textarea readOnly value={secret} rows={4} />
          <button
            class="btn ghost small"
            onClick={() =>
              void navigator.clipboard.writeText(secret).then(() => setMsg(t(lang, 'push.copied')))
            }
          >
            {t(lang, 'push.copy')}
          </button>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}

export function Settings() {
  const { settings, deviceId } = useAppState();
  const lang = useLang();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);
  const w = settings.weights;

  return (
    <>
      <a class="back" href="#/more">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{t(lang, 'more.settings')}</h1>

      <section>
        <h2>{t(lang, 'settings.language')}</h2>
        <div class="seg" role="group">
          {LANGS.map((l) => (
            <button
              aria-pressed={settings.lang === l}
              onClick={() => void updateSettings({ lang: l })}
              lang={l}
            >
              {LANG_NAMES[l]}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2>{t(lang, 'settings.weights')}</h2>
        <p class="muted">{t(lang, 'settings.weightsHint')}</p>
        {(['window', 'nature', 'weather', 'popularity'] as const).map((k) => (
          <label class="field">
            {t(lang, `factor.${k}` as Key)}: {w[k]}
            <input
              type="range"
              min="0"
              max="5"
              step="0.5"
              value={w[k]}
              onInput={(e) =>
                void updateSettings({ weights: { ...w, [k]: Number(e.currentTarget.value) } })
              }
            />
          </label>
        ))}
        <button
          class="btn ghost small"
          onClick={() => void updateSettings({ weights: { ...SCORE_DEFAULTS.weights } })}
        >
          {t(lang, 'settings.reset')}
        </button>
      </section>

      <section>
        <h2>{t(lang, 'settings.map')}</h2>
        <label class="field">
          {t(lang, 'settings.fogOpacity')}: {Math.round(settings.fogOpacity * 100)}%
          <input
            type="range"
            min="0"
            max="0.4"
            step="0.02"
            value={settings.fogOpacity}
            onInput={(e) => void updateSettings({ fogOpacity: Number(e.currentTarget.value) })}
          />
        </label>
        <label class="field">
          {t(lang, 'settings.reveal')}
          <input
            type="number"
            min="25"
            max="1000"
            step="25"
            value={settings.revealMeters}
            onChange={(e) =>
              void updateSettings({
                revealMeters: Number(e.currentTarget.value) || DEFAULT_SETTINGS.revealMeters,
              })
            }
          />
        </label>
        <label class="field">
          {t(lang, 'settings.nearby')}
          <input
            type="number"
            min="50"
            max="2000"
            step="50"
            value={settings.nearbyMeters}
            onChange={(e) =>
              void updateSettings({
                nearbyMeters: Number(e.currentTarget.value) || DEFAULT_SETTINGS.nearbyMeters,
              })
            }
          />
        </label>
        <label class="field">
          {t(lang, 'settings.orsKey')}
          <input
            type="text"
            autocomplete="off"
            spellcheck={false}
            value={settings.orsKey}
            onChange={(e) => void updateSettings({ orsKey: e.currentTarget.value.trim() })}
          />
          <small>{t(lang, 'settings.orsKeyHint')}</small>
        </label>
      </section>

      <section>
        <h2>{t(lang, 'more.checks')}</h2>
        <p class="muted">{t(lang, 'checks.hint')}</p>
        <a class="btn ghost" href="#/checks">
          {t(lang, 'checks.open', { n: liveRecords('checkin').length })}
        </a>
      </section>

      <Sync />
      <Backup />
      <Push />

      <section>
        <h2>{t(lang, 'settings.storage')}</h2>
        <p>{persisted ? t(lang, 'storage.persisted') : t(lang, 'storage.notPersisted')}</p>
        <p class="muted">
          {t(lang, 'settings.device')}: <code>{deviceId}</code>
        </p>
      </section>
    </>
  );
}
