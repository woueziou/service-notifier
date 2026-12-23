import { useQuery } from "@tanstack/react-query"
import { meQuery } from "@/lib/queries"
import { can } from "@/lib/permissions"

/** Session courante et droits dérivés. Garantie présente sous la route _app. */
export function useSession() {
  const { data: me } = useQuery(meQuery)
  return {
    me,
    role: me?.role,
    canWrite: can.write(me?.role),
    canManageAdmins: can.manageAdmins(me?.role),
    canRemoveAdmins: can.removeAdmins(me?.role),
  }
}
