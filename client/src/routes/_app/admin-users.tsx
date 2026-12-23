import * as React from "react"
import { createFileRoute } from "@tanstack/react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { Check, Plus } from "lucide-react"
import { toast } from "sonner"
import { addAdminUser, deleteAdminUser, type AdminUser, type Role } from "@/lib/api"
import { humanizeError } from "@/lib/format"
import { byNumber, byText, DEFAULT_PAGE_SIZE, oneOf, parseListSearch, useClientList, type ListSearch } from "@/lib/list-search"
import { roleLabel, roleSummary } from "@/lib/permissions"
import { adminsQuery, qk } from "@/lib/queries"
import { useSession } from "@/components/app/session"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { DataTable } from "@/components/shared/data-table"
import { DataToolbar, SearchInput } from "@/components/shared/data-toolbar"
import { FilterSelect } from "@/components/shared/filters"
import { PageHeader, SectionHeader } from "@/components/shared/page-header"
import { Pagination } from "@/components/shared/pagination"
import { RowMenu } from "@/components/shared/row-menu"
import { EmptyState, ForbiddenState } from "@/components/shared/states"
import { RoleBadge } from "@/components/shared/status-badge"
import { Timestamp } from "@/components/shared/timestamp"

const SORT_KEYS = ["email", "role", "created_at"] as const
const ROLES = ["viewer", "admin", "super_admin"] as const satisfies readonly Role[]
const rank: Record<Role, number> = { viewer: 1, admin: 2, super_admin: 3 }

interface AdminsSearch extends ListSearch {
  role?: Role
}

export const Route = createFileRoute("/_app/admin-users")({
  validateSearch: (raw: Record<string, unknown>): AdminsSearch => ({
    ...parseListSearch(raw, SORT_KEYS),
    role: oneOf(raw.role, ROLES),
  }),
  component: AdminUsersPage,
})

function AdminUsersPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const qc = useQueryClient()
  const { me, canManageAdmins, canRemoveAdmins } = useSession()
  const users = useQuery({ ...adminsQuery, enabled: canManageAdmins })
  const [adding, setAdding] = React.useState(false)
  const [removing, setRemoving] = React.useState<AdminUser | null>(null)
  const lastRemoving = React.useRef<AdminUser | null>(null)
  if (removing) lastRemoving.current = removing

  const roleFilter = React.useMemo(() => (search.role ? (u: AdminUser) => u.role === search.role : undefined), [search.role])
  const list = useClientList(users.data, {
    search,
    text: (u) => u.email,
    filters: [roleFilter],
    defaultSort: { id: "created_at", dir: "desc" },
    sorters: { email: byText((u) => u.email), role: byNumber((u) => rank[u.role]), created_at: byText((u) => u.created_at) },
  })

  const remove = useMutation({
    mutationFn: (u: AdminUser) => deleteAdminUser(u.id),
    onSuccess: async (_d, u) => {
      await qc.invalidateQueries({ queryKey: qk.admins })
      toast.success("Compte retiré", { description: `${u.email} ne peut plus se connecter.` })
    },
    onError: (e) => toast.error("Retrait impossible", { description: humanizeError(e) }),
  })

  const columns = React.useMemo<ColumnDef<AdminUser>[]>(
    () => [
      {
        id: "email",
        header: "Adresse e-mail",
        enableSorting: true,
        meta: { skeleton: "w-56" },
        cell: ({ row }) => (
          <span className="font-bold">
            {row.original.email}
            {row.original.email === me?.email && <span className="ml-2 font-normal text-muted-foreground">vous</span>}
          </span>
        ),
      },
      {
        id: "role",
        header: "Rôle",
        enableSorting: true,
        meta: { className: "w-56", firstDir: "desc", skeleton: "w-24" },
        cell: ({ row }) => <RoleBadge role={row.original.role} />,
      },
      {
        id: "created_at",
        header: "Ajouté",
        enableSorting: true,
        meta: { align: "right", firstDir: "desc", className: "w-40", skeleton: "w-20" },
        cell: ({ row }) => <Timestamp value={row.original.created_at} />,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        meta: { className: "w-10" },
        cell: ({ row }) => {
          const u = row.original
          const self = u.email === me?.email
          return (
            <RowMenu label={u.email}>
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard?.writeText(u.email)
                  toast.success("Adresse copiée")
                }}
              >
                Copier l'adresse
              </DropdownMenuItem>
              <DropdownMenuItem destructive disabled={!canRemoveAdmins || self} onSelect={() => setRemoving(u)}>
                {self ? "Retirer (impossible sur soi-même)" : canRemoveAdmins ? "Retirer le compte" : "Retirer (super administrateur requis)"}
              </DropdownMenuItem>
            </RowMenu>
          )
        },
      },
    ],
    [canRemoveAdmins, me?.email],
  )

  if (!canManageAdmins) return <ForbiddenState what="la gestion des administrateurs" />

  const update = (patch: Partial<AdminsSearch>, keepPage = false) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch, ...(keepPage ? {} : { page: undefined }) }), replace: true })
  const active = [search.q, search.role].filter(Boolean).length
  const reset = () => void navigate({ search: (prev) => ({ size: prev.size, sort: prev.sort, dir: prev.dir }), replace: true })
  const target = removing ?? lastRemoving.current

  return (
    <>
      <PageHeader
        title="Administrateurs"
        description="Les personnes qui peuvent ouvrir cette console. La connexion se fait par code envoyé à leur adresse."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Ajouter un compte
          </Button>
        }
      />

      <DataToolbar
        search={<SearchInput value={search.q} onChange={(q) => update({ q })} placeholder="Adresse e-mail" />}
        activeFilters={active}
        onReset={reset}
        filters={
          <FilterSelect
            label="Filtrer par rôle"
            allLabel="Tous les rôles"
            value={search.role}
            onChange={(role) => update({ role })}
            options={ROLES.map((r) => ({ value: r, label: roleLabel[r] }))}
          />
        }
      />

      <DataTable
        caption="Comptes administrateurs"
        columns={columns}
        data={users.isLoading ? undefined : list.rows}
        getRowId={(u) => u.id}
        sort={list.sort}
        onSortChange={(s) => update({ sort: s?.id, dir: s?.dir })}
        isLoading={users.isLoading}
        error={users.error}
        onRetry={() => users.refetch()}
        skeletonRows={6}
        empty={
          <EmptyState title="Aucun compte ne correspond" actions={<Button onClick={reset}>Réinitialiser les filtres</Button>}>
            Vérifiez l'adresse ou retirez le filtre de rôle.
          </EmptyState>
        }
        mobileRow={(u) => (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-bold">{u.email}</p>
              <Timestamp value={u.created_at} />
            </div>
            <RoleBadge role={u.role} />
          </div>
        )}
      />

      {list.total > 0 && !users.isLoading && (
        <Pagination
          page={list.page}
          size={list.size}
          total={list.total}
          unit="comptes"
          onPageChange={(p) => update({ page: p > 1 ? p : undefined }, true)}
          onSizeChange={(s) => update({ size: s === DEFAULT_PAGE_SIZE ? undefined : s })}
        />
      )}

      <Permissions current={me?.role} />

      <AddDialog open={adding} onOpenChange={setAdding} />
      {target && (
        <ConfirmDialog
          open={!!removing}
          onOpenChange={(o) => !o && setRemoving(null)}
          title={`Retirer ${target.email} ?`}
          description="Cette personne ne pourra plus demander de code de connexion."
          confirmLabel="Retirer le compte"
          tone="danger"
          onConfirm={() => remove.mutateAsync(target)}
        />
      )}
    </>
  )
}

const capabilities: Array<{ label: string; min: Role }> = [
  { label: "Consulter services, envois, file d'échecs et statistiques", min: "viewer" },
  { label: "Créer, suspendre et réactiver un service", min: "admin" },
  { label: "Régénérer la clé ou supprimer un service", min: "admin" },
  { label: "Rejouer un message de la file d'échecs, renvoyer un envoi", min: "admin" },
  { label: "Voir et ajouter des comptes (lecteur ou administrateur)", min: "admin" },
  { label: "Retirer un compte", min: "super_admin" },
]

/** Droits par rôle, tels qu'appliqués par l'API. */
function Permissions({ current }: { current?: Role }) {
  return (
    <section className="mt-16">
      <SectionHeader title="Droits par rôle" description="Le rôle super administrateur ne s'attribue pas depuis la console." />
      <div className="relative overflow-x-auto">
        <Table className="min-w-[36rem]">
          <TableHeader>
            <TableRow>
              <TableHead>Action</TableHead>
              {ROLES.map((r) => (
                <TableHead key={r} className="w-40 text-center">
                  <span className={r === current ? "font-bold text-foreground" : undefined}>{roleLabel[r]}</span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {capabilities.map((cap) => (
              <TableRow key={cap.label}>
                <TableCell>{cap.label}</TableCell>
                {ROLES.map((r) => (
                  <TableCell key={r} className="text-center">
                    {rank[r] >= rank[cap.min] ? (
                      <>
                        <Check className="mx-auto size-4 text-success" aria-hidden />
                        <span className="sr-only">Oui</span>
                      </>
                    ) : (
                      <span className="text-subtle">
                        <span aria-hidden>–</span>
                        <span className="sr-only">Non</span>
                      </span>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}

function AddDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient()
  const [email, setEmail] = React.useState("")
  const [role, setRole] = React.useState<"viewer" | "admin">("viewer")
  const [touched, setTouched] = React.useState(false)
  const add = useMutation({
    mutationFn: () => addAdminUser(email.trim(), role),
    onSuccess: async (u) => {
      await qc.invalidateQueries({ queryKey: qk.admins })
      toast.success("Compte ajouté", { description: `${u.email} peut se connecter avec son adresse.` })
      onOpenChange(false)
    },
  })
  React.useEffect(() => {
    if (open) {
      setEmail("")
      setRole("viewer")
      setTouched(false)
      add.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const invalid = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (!invalid) add.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !add.isPending && onOpenChange(o)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajouter un compte</DialogTitle>
          <DialogDescription>Aucun mot de passe : la personne recevra un code à chaque connexion.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label htmlFor="admin-email">Adresse e-mail</Label>
            <Input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom.nom@flyasky.com"
              autoComplete="off"
              aria-invalid={touched && invalid}
              aria-describedby={touched && invalid ? "admin-email-error" : undefined}
            />
            {touched && invalid && (
              <p id="admin-email-error" className="text-sm text-danger">
                Saisissez une adresse e-mail complète.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="admin-role">Rôle</Label>
            <Select value={role} onValueChange={(v) => setRole(v as "viewer" | "admin")}>
              <SelectTrigger id="admin-role">
                <SelectValue>{roleLabel[role]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="viewer" description={roleSummary.viewer}>
                  {roleLabel.viewer}
                </SelectItem>
                <SelectItem value="admin" description={roleSummary.admin}>
                  {roleLabel.admin}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          {add.error && (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-danger">
              {humanizeError(add.error)}
            </p>
          )}
          <DialogFooter>
            <Button onClick={() => onOpenChange(false)} disabled={add.isPending}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" loading={add.isPending}>
              Ajouter le compte
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
