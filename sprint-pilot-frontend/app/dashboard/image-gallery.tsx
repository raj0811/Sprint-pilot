'use client';

import { useId, useState } from 'react';
import { ImagePlus, Images } from 'lucide-react';

export type ImageAttachment = { url: string; name: string; createdAt: string };

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024;

export function ImageGallery({ images = [], onUpload, compact = false, readOnly = false }: {
  images?: ImageAttachment[];
  onUpload: (file: File) => Promise<void>;
  readOnly?: boolean;
  compact?: boolean;
}) {
  const inputId = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  async function upload(file: File | undefined) {
    if (readOnly || !file || uploading || images.length >= 20) return;
    if (!ALLOWED_TYPES.includes(file.type) || file.size > MAX_SIZE) {
      setError('Choose a PNG, JPEG, GIF, or WebP image up to 5 MB.');
      return;
    }
    setError('');
    setUploading(true);
    try {
      await onUpload(file);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The image could not be uploaded.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className={`attachment-gallery ${compact ? 'attachment-gallery-compact' : 'board-panel'}`} aria-label="Images">
      <div className="attachment-heading"><h3><Images size={16} /> Images <span>{images.length}</span></h3>
        {!readOnly && <label className="attachment-picker button-secondary">
          <ImagePlus size={15} />
          {uploading ? 'Uploading…' : images.length >= 20 ? 'Image limit reached' : 'Add image'}
          <input
            className="sr-only"
            type="file"
            accept={ALLOWED_TYPES.join(',')}
            aria-describedby={inputId}
            disabled={uploading || images.length >= 20}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              void upload(file);
            }}
          />
        </label>}
      </div>
      {!readOnly && <p id={inputId} className="attachment-note">Hosted on ImgBB. Anyone with the image link can view it.</p>}
      {!readOnly && !compact && images.length === 0 && <div className="attachment-drop"
        onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          if (event.dataTransfer.files.length > 1) {
            setError('Add one image at a time.');
            return;
          }
          void upload(event.dataTransfer.files[0]);
        }}
      ><Images size={19} /> Drop a screenshot or choose a file above</div>}
      {images.length > 0 && <div className="attachment-grid">{images.map((image, index) => (
        <a key={`${image.url}:${index}`} href={image.url} target="_blank" rel="noreferrer" title={image.name}>
          {/* Direct thumbnails avoid routing third-party image links through an optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.url} alt={image.name} loading="lazy" referrerPolicy="no-referrer" />
          <span>{image.name}</span>
        </a>
      ))}</div>}
      {uploading && <span className="sr-only" role="status">Uploading image</span>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
