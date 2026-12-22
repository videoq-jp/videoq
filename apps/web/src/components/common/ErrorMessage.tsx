import { ErrorMessageView } from './ErrorMessageView';

interface ErrorMessageProps {
  message: string | null;
  title?: string;
}

export function ErrorMessage({ message, title }: ErrorMessageProps) {
  if (!message) return null;

  return <ErrorMessageView heading={title ?? message} body={title ? message : null} />;
}
