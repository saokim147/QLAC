import { ImageUp } from 'lucide-react';
import { useDropzone, type FileRejection } from 'react-dropzone';
import { useTranslate } from '@/i18n/translate';
import { cn } from '@/utils/cn';
import {
  ACCEPTED_TEMPLATE_IMAGE_MIME,
  formatImageByteSize,
  MAX_TEMPLATE_IMAGE_BYTES,
} from './template-image-helpers';

const ACCEPT = Object.fromEntries(ACCEPTED_TEMPLATE_IMAGE_MIME.split(',').map((type) => [type, []]));

interface TemplateImageDropzoneProps {
  id: string;
  file: File | null;
  onSelect: (file: File | null) => void;
  onReject: (message: string) => void;
}

export function TemplateImageDropzone({ id, file, onSelect, onReject }: TemplateImageDropzoneProps) {
  const tr = useTranslate();

  const rejectionMessage = (rejection: FileRejection) => {
    switch (rejection.errors[0]?.code) {
      case 'file-too-large':
        return tr('Ảnh tối đa 5 MB.');
      case 'too-many-files':
        return tr('Chỉ chọn một ảnh.');
      default:
        return tr('Chỉ nhận ảnh PNG, JPEG hoặc WebP.');
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPT,
    maxSize: MAX_TEMPLATE_IMAGE_BYTES,
    multiple: false,
    onDrop: (accepted, rejected) => {
      onSelect(accepted[0] ?? null);
      if (rejected.length > 0) onReject(rejectionMessage(rejected[0]));
    },
  });

  return (
    <div
      {...getRootProps({
        className: cn(
          'flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-dashed bg-background px-3 py-5 text-center text-sm transition-colors outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50',
          isDragActive && 'border-primary bg-primary/5',
        ),
      })}
    >
      <input {...getInputProps({ id })} />
      <ImageUp className="size-5 text-muted-foreground" />
      {file ? (
        <span className="max-w-full truncate font-medium">
          {file.name} · {formatImageByteSize(file.size)}
        </span>
      ) : (
        <span className="text-muted-foreground">{tr('Kéo ảnh vào đây hoặc bấm để chọn')}</span>
      )}
    </div>
  );
}
