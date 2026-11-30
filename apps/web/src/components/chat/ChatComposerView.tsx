import type { KeyboardEvent, Ref, ReactNode } from 'react';
import { Send } from 'lucide-react';
import { InlineSpinner } from '@/components/common/InlineSpinner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export interface ChatComposerViewProps {
  placeholder: string;
  sendLabel: string;
  input: string;
  isLoading: boolean;
  disabled?: boolean;
  onInputChange: (input: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onSend: () => Promise<void>;
  onFocus?: () => void;
  inputRef?: Ref<HTMLInputElement>;
}

export function ChatComposerView({
  placeholder,
  sendLabel,
  input,
  isLoading,
  disabled = false,
  onInputChange,
  onKeyDown,
  onSend,
  onFocus,
  inputRef,
}: ChatComposerViewProps) {
  return (
    <ChatComposerFieldsView input={
        <Input
          ref={inputRef}
          onFocus={onFocus}
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={disabled || isLoading}
          blockSize="lg"
          className="w-full pr-16"
          aria-label={placeholder}
        />
      } send={<Button
          type="button"
          variant="solid"
          size="xs"
          onClick={() => void onSend()}
          disabled={disabled || isLoading || !input.trim()}
          className="absolute right-2 top-1/2 h-11 min-w-0 w-11 -translate-y-1/2 px-0"
          aria-label={sendLabel}
        >
          {isLoading ? <InlineSpinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
        </Button>} />
  );
}

/** Original composer structure, allowing the Server to prepare its input and button. */
export function ChatComposerFieldsView({ input, send }: { input: ReactNode; send: ReactNode }) {
  return <div className="shrink-0 border-t border-solid-gray-420 p-3 sm:p-4"><div className="relative">{input}{send}</div></div>;
}
