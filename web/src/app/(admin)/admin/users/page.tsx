import { listUsersAction } from "@/actions/admin.actions";
import { getMeAction } from "@/actions/auth.actions";
import { Failure } from "@/components/Failure";
import { UsersManager } from "@/components/admin/UsersManager";
import { requireSession } from "@/lib/require-session";

export default async function UsersPage() {
  const [users, me] = await Promise.all([listUsersAction(), getMeAction()]);
  const result = requireSession(users);
  if (!result.ok) return <Failure error={result.error} />;
  if (!me.ok) return <Failure error={me.error} />;
  return <UsersManager users={result.data} currentUser={me.data} />;
}
