import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  CloudUpload,
  Database,
  FlaskConical,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { useFeedback } from '../components/Feedback';
import { AppCard, LoadingView, Modal, PageHeader, SectionTitle, SlowServerBanner, inputClass } from '../components/ui';

export const DeveloperScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { api, can } = useAuth();
  const { toast, confirm } = useFeedback();
  const canTools = can('developer.tools');
  const canBackup = can('backup.send');

  const [schema, setSchema] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [infoModal, setInfoModal] = useState<{ title: string; message: string } | null>(null);
  const [aiModal, setAiModal] = useState<{ prompt: string } | null>(null);

  const loadSchema = useCallback(async () => {
    if (!api || !canTools) return;
    setError(null);
    try {
      const body = await api.get('developer/schema/');
      setSchema((body.schema as Record<string, unknown>) ?? null);
    } catch (e) {
      setError(errText(e));
    }
  }, [api, canTools]);

  useEffect(() => {
    if (canTools) loadSchema();
  }, [canTools, loadSchema]);

  const post = async (path: string): Promise<Record<string, unknown> | null> => {
    if (!api) return null;
    setBusy(true);
    try {
      return await api.post(path);
    } catch (e) {
      toast(errText(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const migrate = async () => {
    const ok = await confirm({
      title: 'تطبيق الترحيلات',
      message: 'تطبيق الترحيلات المعلّقة على قاعدة البيانات الآن؟',
      action: 'تطبيق',
    });
    if (!ok) return;
    const body = await post('developer/migrate/');
    if (!body) return;
    const applied = Array.isArray(body.applied) ? body.applied.map(String) : [];
    if (body.schema) setSchema(body.schema as Record<string, unknown>);
    toast(applied.length === 0 ? 'المخطط محدَّث — لا ترحيلات معلّقة.' : `طُبِّقت: ${applied.join('، ')}`);
  };

  const refreshCache = async () => {
    const body = await post('developer/cache/refresh/');
    if (!body) return;
    const secs = body.seconds;
    toast(secs == null ? 'حُدّث الكاش.' : `حُدّث الكاش (${typeof secs === 'number' ? secs.toFixed(1) : secs} ث).`);
  };

  const testAi = async () => {
    const body = await post('developer/ai/test/');
    if (!body) return;
    setInfoModal({
      title: 'اتصال الذكاء الاصطناعي سليم',
      message: `النموذج: ${String(body.model ?? '—')}\nالعنوان: ${String(body.base_url ?? '—')}\n\nالمواصفة الناتجة:\n${String(body.spec ?? '')}`,
    });
  };

  const saveAiPrompt = async () => {
    if (!api || !aiModal) return;
    const text = aiModal.prompt.trim();
    if (!text) return;
    setBusy(true);
    try {
      const body = await api.saveAiSettings({ prompt: text });
      setAiModal(null);
      toast(String(body.msg ?? 'حُفظت إعدادات المساعد الإحصائي.'));
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const backup = async () => {
    const ok = await confirm({
      title: 'نسخة احتياطية',
      message: 'إرسال نسخة كاملة من البيانات إلى تلغرام الآن؟',
      action: 'إرسال',
    });
    if (!ok) return;
    const body = await post('developer/backup/telegram/');
    if (!body) return;
    toast(String(body.msg ?? 'أُرسلت النسخة الاحتياطية.'));
  };

  const actionCard = (icon: React.ReactNode, title: string, subtitle: string, onClick: () => void) => (
    <AppCard onClick={busy ? undefined : onClick} className={`py-3 px-3.5 ${busy ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-3">
        <span className="text-primary-dark shrink-0">{icon}</span>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-ink">{title}</div>
          <div className="text-xs text-muted">{subtitle}</div>
        </div>
        <ChevronLeft className="w-5 h-5 text-muted shrink-0" />
      </div>
    </AppCard>
  );

  const renderSchema = () => {
    if (error && !schema) {
      return (
        <AppCard>
          <p className="text-sm text-error">{error}</p>
        </AppCard>
      );
    }
    if (!schema) return <LoadingView />;
    const pending = Array.isArray(schema.pending) ? schema.pending.map(String) : [];
    const missing = Array.isArray(schema.missing_tables) ? schema.missing_tables.map(String) : [];
    const upToDate = schema.up_to_date === true;

    return (
      <AppCard className="space-y-1.5">
        <div className="flex items-center gap-2">
          {upToDate ? (
            <CheckCircle2 className="w-5 h-5 text-success shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-warning shrink-0" />
          )}
          <span className="flex-1 text-sm font-bold text-primary-deep">
            {upToDate ? 'المخطط محدَّث' : `ترحيلات معلّقة: ${pending.length}`}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={loadSchema}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-muted hover:bg-bg-alt cursor-pointer"
            title="تحديث"
            aria-label="تحديث"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[12.5px] text-muted">المحرّك: {String(schema.engine ?? '—')}</p>
        {pending.length > 0 && <p className="text-[12.5px] text-ink">{pending.join('، ')}</p>}
        {missing.length > 0 && <p className="text-[12.5px] text-error">جداول مفقودة: {missing.join('، ')}</p>}
      </AppCard>
    );
  };

  return (
    <div className="min-h-full">
      <PageHeader title="أدوات المطوّر" onBack={onBack} />
      {busy && <div className="h-[3px] bg-primary/20 overflow-hidden"><div className="h-full w-1/3 bg-primary animate-pulse" /></div>}

      <div className="max-w-3xl mx-auto px-4 pt-3 pb-12 space-y-2">
        <SlowServerBanner />

        {canTools && (
          <>
            <SectionTitle text="المخطط والترحيلات" />
            {renderSchema()}
            <div className="pt-1">
              {actionCard(<Database className="w-5 h-5" />, 'تطبيق الترحيلات المعلّقة', 'يُشغّل ترحيلات قاعدة البيانات الآن', migrate)}
            </div>
            <SectionTitle text="الصيانة" />
            <div className="space-y-2">
              {actionCard(<RefreshCw className="w-5 h-5" />, 'تحديث الكاش', 'يمسح كاش الذاكرة ويعيد ملأه', refreshCache)}
              {actionCard(<FlaskConical className="w-5 h-5" />, 'اختبار الذكاء الاصطناعي', 'يتحقق من اتصال المساعد الإحصائي بالنموذج', testAi)}
              {actionCard(<Settings2 className="w-5 h-5" />, 'إعدادات المساعد (البرومت)', 'تحديث تعليمات المساعد الإحصائي على الخادم', () => setAiModal({ prompt: '' }))}
            </div>
          </>
        )}

        {canBackup && (
          <>
            <SectionTitle text="النسخ الاحتياطي" />
            {actionCard(<CloudUpload className="w-5 h-5" />, 'إرسال نسخة إلى تلغرام', 'ملف Excel بكل بيانات المسجد', backup)}
          </>
        )}
      </div>

      {infoModal && (
        <Modal
          title={infoModal.title}
          onClose={() => setInfoModal(null)}
          footer={
            <button
              type="button"
              onClick={() => setInfoModal(null)}
              className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer"
            >
              حسناً
            </button>
          }
        >
          <pre className="whitespace-pre-wrap text-sm text-ink font-sans leading-relaxed">{infoModal.message}</pre>
        </Modal>
      )}

      {aiModal && (
        <Modal
          title="إعدادات المساعد (البرومت)"
          wide
          onClose={() => setAiModal(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setAiModal(null)}
                className="px-4 py-2 text-sm text-muted hover:bg-bg-alt rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy || !aiModal.prompt.trim()}
                onClick={saveAiPrompt}
                className="px-4 py-2 text-sm font-bold bg-primary text-white hover:bg-primary-dark rounded-lg cursor-pointer disabled:opacity-50"
              >
                حفظ
              </button>
            </>
          }
        >
          <div className="space-y-2">
            <label htmlFor="ai-prompt-input" className="block text-xs text-muted">
              البرومت الإضافي / تعليمات المساعد الإحصائي
            </label>
            <textarea
              id="ai-prompt-input"
              rows={7}
              value={aiModal.prompt}
              onChange={(e) => setAiModal({ prompt: e.target.value })}
              placeholder="اكتب التعليمات أو القواعد الخاصة بالمساعد الإحصائي…"
              className={inputClass}
            />
          </div>
        </Modal>
      )}
    </div>
  );
};
