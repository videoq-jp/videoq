import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';

/** Flight may defer an entire prepared element. Children traversal resolves it,
 * suspending if necessary, before a controller adds its interactive props. */
export function preparedElement<Props>(node: ReactNode): ReactElement<Props> {
  const elements = Children.toArray(node);
  if (elements.length !== 1 || !isValidElement<Props>(elements[0])) throw new Error('Expected one prepared element');
  return elements[0];
}
