import { ErrorMessageView } from './ErrorMessageView';

interface ErrorMessageProps {
  message: string | null;
  title?: string;
  iconLabel?: string;
}

export function ErrorMessage({ message, title, iconLabel }: ErrorMessageProps) {
  if (!message) return null;

  return <ErrorMessageView heading={title ?? message} body={title ? message : null} iconLabel={iconLabel} />;
}
