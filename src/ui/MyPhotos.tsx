import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { addPhoto, photosOf, removePhoto } from '../store/photos';
import { useLang } from './parts';

// the photos of one check in the yearbook, with a button to add more
export function MyPhotos({ check, title }: { check: string; title: string }) {
  const lang = useLang();
  const [list, setList] = useState<{ id: string; url: string }[]>([]);
  const [version, setVersion] = useState(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    let urls: string[] = [];
    let alive = true;
    void photosOf(check).then((photos) => {
      if (!alive) return;
      const next = photos.map((p) => ({ id: p.id, url: URL.createObjectURL(p.blob) }));
      urls = next.map((p) => p.url);
      setList(next);
    });
    return () => {
      alive = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [check, version]);

  const add = async (files: File[]) => {
    setNote('');
    for (const file of files) {
      try {
        await addPhoto(check, file);
      } catch {
        setNote(t(lang, 'photo.failed', { name: file.name }));
      }
    }
    setVersion((v) => v + 1);
  };

  return (
    <div class="my-photos">
      {list.map((p) => (
        <figure key={p.id}>
          <img src={p.url} alt={title} />
          <button
            class="no-print"
            aria-label={t(lang, 'photo.remove')}
            onClick={() => void removePhoto(p.id).then(() => setVersion((v) => v + 1))}
          >
            ×
          </button>
        </figure>
      ))}
      <label class="btn ghost small no-print">
        {t(lang, 'photo.add')}
        <input
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const input = e.currentTarget;
            // clearing it lets me pick the same file again later
            void add([...(input.files ?? [])]).then(() => (input.value = ''));
          }}
        />
      </label>
      {note && (
        <p class="no-print" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
