import { requestScope } from './request-scope.server';
import { checkedQuery } from './query.server';
const key = Symbol('account');
export function accountData() {
  const scope = requestScope();
  return scope.memo(key, () => checkedQuery(scope.rpc.account.me.query()));
}
