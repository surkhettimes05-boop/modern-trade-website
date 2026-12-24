'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, MessageCircle, Pencil } from 'lucide-react';
import { buildWhatsAppUrl } from '@/lib/whatsappOrder';
import { useSuggestion } from './SuggestionDraft';
import styles from './PrelaunchBrandHome.module.css';

const copy = {
  ne: {
    replace: 'यो सामान राखेर नयाँ सुझाव बनाउने?', use: 'नयाँ सुझाव बनाउनुहोस्', keep: 'पहिलेकै राख्नुहोस्',
    title: 'पसलमा के राखौँ?', intro: 'तपाईंको घरमा बारम्बार किनिने सामान र मनपर्ने ब्रान्ड बताउनुहोस्।',
    product: 'सामान वा ब्रान्ड', example: 'जस्तै, जिरा मसिनो चामल', pack: 'प्याकको तौल वा आकार (ऐच्छिक)',
    size: 'जस्तै, २० किलो', review: 'सुझाव हेर्नुहोस्', privacy: 'तपाईंले WhatsApp मा पठाएपछि मात्रै हामीले सुझाव पाउँछौँ।',
    message: 'नमस्ते PASALHO! वीरेन्द्रनगरको पसलका लागि मेरो सुझाव', packLabel: 'प्याक', edit: 'सच्याउनुहोस्',
    open: 'WhatsApp खोल्नुहोस्', copy: 'कपी गर्नुहोस्', copied: 'कपी भयो', manual: 'माथिको सन्देश छानेर कपी गर्नुहोस्।',
  },
  en: {
    replace: 'Start a new suggestion with this search?', use: 'Start new', keep: 'Keep my draft',
    title: 'What should we stock?', intro: 'Tell us one thing your household buys regularly. Include your favourite brand if you have one.',
    product: 'Product or brand', example: 'e.g. Jeera Masino rice', pack: 'Pack size (optional)', size: 'e.g. 20 kg',
    review: 'Review suggestion', privacy: 'We only receive your suggestion if you send it in WhatsApp.',
    message: 'Hello PASALHO! My suggestion for the Birendranagar store', packLabel: 'Pack size', edit: 'Edit',
    open: 'Open WhatsApp', copy: 'Copy', copied: 'Copied', manual: 'Select and copy the message above.',
  },
};

export function ProductSuggestion() {
  const [language, setLanguage] = useState<'ne' | 'en'>('ne');
  const { draft: { product, pack, pending }, update } = useSuggestion();
  const [review, setReview] = useState(false);
  const [clipboard, setClipboard] = useState<'idle' | 'copied' | 'manual'>('idle');
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLParagraphElement>(null);
  const editing = useRef(false);
  useLayoutEffect(() => {
    if (review) preview.current?.focus();
    else if (editing.current) input.current?.focus();
  }, [review]);
  const t = copy[language];
  const draft = [t.message, product.trim(), pack.trim() && t.packLabel + ' — ' + pack.trim()].filter(Boolean).join('\n');

  return (
    <section id="suggest" lang={language} className={`shell ${styles.suggest}`} aria-labelledby="suggest-title" tabIndex={-1}>
      <div>
        <div className={styles.language} role="group" aria-label="Suggestion language">
          {(['ne', 'en'] as const).map(lang => (
            <button type="button" key={lang} lang={lang} aria-pressed={language === lang}
              onClick={() => { setLanguage(lang); setClipboard('idle'); }}>
              {lang === 'ne' ? 'नेपाली' : 'English'}
            </button>
          ))}
        </div>
        <h2 id="suggest-title">{t.title}</h2>
        <p>{t.intro}</p>
      </div>
      <div>
        {pending && (
          <div className={styles.pending}>
            <p role="status">{t.replace} <bdi>{pending}</bdi></p>
            <div className={styles.review}>
              <button type="button" onClick={() => {
                update({ product: pending, pack: '', pending: '' });
                setReview(false);
                setClipboard('idle');
                input.current?.focus();
              }}>{t.use}</button>
              <button type="button" onClick={() => update({ pending: '' })}>{t.keep}</button>
            </div>
          </div>
        )}
        {review ? (
          <>
            <p ref={preview} className={styles.draft} tabIndex={-1}>{draft}</p>
            <div className={styles.review}>
              <a className={styles.submit} href={buildWhatsAppUrl(draft)} target="_blank" rel="noopener noreferrer">
                <MessageCircle size={18} aria-hidden /> {t.open}
              </a>
              <button type="button" onClick={() => { editing.current = true; setReview(false); }}>
                <Pencil size={16} aria-hidden /> {t.edit}
              </button>
              <button type="button" onClick={async () => {
                try { await navigator.clipboard.writeText(draft); setClipboard('copied'); }
                catch { setClipboard('manual'); }
              }}>
                {clipboard === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
                <span role="status">{clipboard === 'copied' ? t.copied : t.copy}</span>
              </button>
            </div>
            {clipboard === 'manual' && <p role="status">{t.manual}</p>}
          </>
        ) : (
          <form className={styles.form} onSubmit={event => {
            event.preventDefault();
            if (!product.trim()) return;
            setReview(true);
            setClipboard('idle');
          }}>
            <label>{t.product}
              <input ref={input} required pattern=".*\S.*" maxLength={120} value={product} placeholder={t.example}
                onChange={event => update({ product: event.target.value })} />
            </label>
            <label>{t.pack}
              <input maxLength={32} value={pack} placeholder={t.size} onChange={event => update({ pack: event.target.value })} />
            </label>
            <button className={styles.submit} type="submit">{t.review} <ArrowRight size={17} aria-hidden /></button>
          </form>
        )}
        <small>{t.privacy}</small>
      </div>
    </section>
  );
}
