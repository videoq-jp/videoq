import { useTranslation } from 'react-i18next';
import { Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { InlineSpinner } from '@/components/common/InlineSpinner';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { Dialog, DialogActions, DialogBody, DialogContent, DialogHeader, DialogHeading, useDialog } from '@/components/ui/dialog';

export function GroupEditDialog({
  isOpen,
  enabled = true,
  editedName,
  editedDescription,
  updateError,
  isUpdating,
  onOpenChange,
  onNameChange,
  onDescriptionChange,
  onSave,
}: {
  isOpen: boolean;
  enabled?: boolean;
  editedName: string;
  editedDescription: string;
  updateError: string | null;
  isUpdating: boolean;
  onOpenChange: (open: boolean) => void;
  onNameChange: (name: string) => void;
  onDescriptionChange: (description: string) => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();

  const dialog = useDialog({
    open: isOpen && enabled,
    onOpenChange,
    onRequestClose: (event) => {
      if (isUpdating) event.preventDefault();
    },
  });

  return (
    <Dialog {...dialog.dialogProps} width="min(32rem, 92vw)">
      {isOpen && <DialogContent>
        <DialogHeader>
          <DialogHeading {...dialog.headingProps}>{t('videos.courseDetail.editTitle')}</DialogHeading>
        </DialogHeader>
        <DialogBody>
          <p className="mb-4 text-std-17N-170 text-solid-gray-700">
            {t('videos.courseDetail.editDescription', 'Update the course name and description.')}
          </p>
          <div className="space-y-4">
            {updateError && <ErrorMessage message={updateError} />}
            <div className="flex flex-col gap-2">
              <Label htmlFor="course-edit-name">{t('videos.courses.nameLabel')}</Label>
              <Input
                id="course-edit-name"
                type="text"
                value={editedName}
                onChange={(event) => onNameChange(event.target.value)}
                disabled={!enabled || isUpdating}
                blockSize="md"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="course-edit-description">{t('videos.courses.descriptionLabel')}</Label>
              <Textarea
                id="course-edit-description"
                value={editedDescription}
                onChange={(event) => onDescriptionChange(event.target.value)}
                disabled={!enabled || isUpdating}
                rows={3}
                className="resize-none"
              />
            </div>
          </div>
        </DialogBody>
        <DialogActions>
          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={!enabled || isUpdating}
            >
              <X className="w-3.5 h-3.5" />
              {t('common.actions.cancel')}
            </Button>
            <Button
              type="button"
              onClick={onSave}
              disabled={!enabled || isUpdating || !editedName.trim()}
            >
              {isUpdating ? <InlineSpinner className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {isUpdating ? t('common.actions.saving') : t('common.actions.save')}
            </Button>
          </div>
        </DialogActions>
      </DialogContent>}
    </Dialog>
  );
}

