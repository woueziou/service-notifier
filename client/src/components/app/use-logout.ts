import { useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { logout } from "@/lib/api"
import { humanizeError } from "@/lib/format"

/** Déconnexion, partagée par le menu du compte et la palette. */
export function useLogout() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  return async () => {
    try {
      await logout()
    } catch (error) {
      // La session est peut-être encore ouverte : on reste sur place.
      toast.error("Déconnexion impossible", { description: humanizeError(error) })
      return
    }
    qc.clear()
    await navigate({ to: "/login" })
  }
}
