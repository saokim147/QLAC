import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getTemplateImageContentUrl } from '@/api/catalog';
import { useTranslate } from '@/i18n/translate';
import type { PublicationTemplate, PublicationTemplateImage } from '@/types/catalog';
import { cn } from '@/utils/cn';
import { formatImageByteSize, getTemplateImageLabel } from './template-image-helpers';

interface TemplateImageViewerDialogProps {
  template: PublicationTemplate | null;
  images?: PublicationTemplateImage[];
  initialImageId?: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TemplateImageViewerDialog({
  template,
  images: overrideImages,
  initialImageId,
  open,
  onOpenChange,
}: TemplateImageViewerDialogProps) {
  const tr = useTranslate();
  const images = useMemo(
    () => overrideImages ?? template?.images ?? [],
    [overrideImages, template?.images],
  );
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    if (initialImageId != null) {
      const idx = images.findIndex((img) => img.id === initialImageId);
      setActiveIndex(idx >= 0 ? idx : 0);
    } else {
      setActiveIndex(0);
    }
  }, [open, initialImageId, images]);

  const safeIndex = images.length === 0 ? 0 : Math.min(activeIndex, images.length - 1);
  const activeImage = images[safeIndex] ?? null;

  if (!template || !activeImage) {
    return null;
  }

  const activeUrl = getTemplateImageContentUrl(template.id, activeImage.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <DialogTitle>
              {template.code} (v{template.version}) — {template.name}
            </DialogTitle>
            <Badge variant="outline">
              {getTemplateImageLabel(activeImage.kind, activeImage.plyNumber)}
            </Badge>
          </div>
          <DialogDescription>
            {activeImage.caption ? `${activeImage.caption} · ` : ''}
            {activeImage.fileName} ({formatImageByteSize(activeImage.byteSize)})
          </DialogDescription>
        </DialogHeader>

        <div className="relative flex min-h-64 items-center justify-center overflow-hidden rounded-lg border bg-muted/30 p-3">
          <img
            src={activeUrl}
            alt={
              activeImage.caption ??
              `${template.code} ${getTemplateImageLabel(activeImage.kind, activeImage.plyNumber)}`
            }
            className="max-h-[58vh] w-auto rounded object-contain"
          />

          {images.length > 1 ? (
            <>
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label={tr('Ảnh trước')}
                className="absolute left-2 top-1/2 -translate-y-1/2 shadow-sm"
                onClick={() =>
                  setActiveIndex((prev) => (prev - 1 + images.length) % images.length)
                }
              >
                <ChevronLeft />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label={tr('Ảnh tiếp theo')}
                className="absolute right-2 top-1/2 -translate-y-1/2 shadow-sm"
                onClick={() => setActiveIndex((prev) => (prev + 1) % images.length)}
              >
                <ChevronRight />
              </Button>
            </>
          ) : null}
        </div>

        {images.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {images.map((img, idx) => {
              const thumbUrl = getTemplateImageContentUrl(template.id, img.id);
              const isCurrent = idx === safeIndex;
              return (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={cn(
                    'flex shrink-0 items-center gap-2 rounded-md border px-2 py-1.5 text-left text-xs transition-colors',
                    isCurrent
                      ? 'border-primary bg-primary/10 font-medium'
                      : 'border-border hover:bg-muted/60',
                  )}
                >
                  <img
                    src={thumbUrl}
                    alt={getTemplateImageLabel(img.kind, img.plyNumber)}
                    className="size-8 rounded object-cover"
                  />
                  <div className="flex flex-col">
                    <span>{getTemplateImageLabel(img.kind, img.plyNumber)}</span>
                    {img.caption ? (
                      <span className="max-w-28 truncate text-[11px] text-muted-foreground">
                        {img.caption}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        ) : null}

        <DialogFooter className="sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {tr('Ảnh')} {safeIndex + 1} / {images.length}
          </span>
          <div className="flex items-center gap-2">
            <a
              href={activeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-3 text-xs font-medium hover:bg-muted"
            >
              <ExternalLink className="size-3.5" />
              {tr('Mở ảnh gốc')}
            </a>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tr('Đóng')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
