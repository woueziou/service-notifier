import * as React from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { createConsumer, type CreateConsumerResponse } from "@/lib/api"
import { humanizeError } from "@/lib/format"
import { configQuery, consumersQuery, qk } from "@/lib/queries"
import { curlBearer } from "@/lib/snippets"
import { useSession } from "@/components/app/session"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CodeBlock } from "@/components/shared/code-block"
import { Secret } from "@/components/shared/secret"
import { PageHeader, SectionHeader } from "@/components/shared/page-header"
import { ForbiddenState } from "@/components/shared/states"

export const Route = createFileRoute("/_app/consumers/create")({
  component: CreateConsumerPage,
})

const PREFIX = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/

function validate(name: string, prefix: string) {
  const errors: { name?: string; prefix?: string } = {}
  const n = name.trim()
  if (n.length < 2) errors.name = "Au moins 2 caractères."
  else if (n.length > 100) errors.name = "100 caractères au plus."
  if (prefix.length < 2) errors.prefix = "Au moins 2 caractères."
  else if (prefix.length > 100) errors.prefix = "100 caractères au plus."
  else if (!PREFIX.test(prefix) || prefix.includes("..")) errors.prefix = "Lettres minuscules, chiffres, point, tiret ou tiret bas."
  return errors
}

function CreateConsumerPage() {
  const { canWrite } = useSession()
  const qc = useQueryClient()
  const [name, setName] = React.useState("")
  const [prefix, setPrefix] = React.useState("")
  const [touched, setTouched] = React.useState({ name: false, prefix: false })
  const [result, setResult] = React.useState<CreateConsumerResponse | null>(null)

  const create = useMutation({
    mutationFn: createConsumer,
    onSuccess: (res) => {
      setResult(res)
      void qc.invalidateQueries({ queryKey: qk.consumers })
      void qc.invalidateQueries({ queryKey: qk.stats })
    },
  })

  const domain = useQuery(configQuery).data?.sender_domain
  const consumers = useQuery(consumersQuery)
  // Signalé à la saisie ; le serveur refuse aussi le doublon (409).
  const taken = !result && !!consumers.data?.some((c) => c.name === name.trim())

  if (!canWrite) return <ForbiddenState what="la création de services" />
  if (result) return <Created result={result} />

  const errors = validate(name, prefix)
  if (taken) errors.name = "Un service porte déjà ce nom."
  const valid = !errors.name && !errors.prefix
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched({ name: true, prefix: true })
    if (valid) create.mutate({ name: name.trim(), email_prefix: prefix })
  }

  return (
    <>
      <PageHeader
        title="Nouveau service"
        description="Enregistrez une application qui enverra des e-mails. Sa clé et son secret seront affichés une seule fois."
      />
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <form onSubmit={submit} noValidate className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Nom du service</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, name: true }))}
              placeholder="reservations-web"
              autoComplete="off"
              autoFocus
              aria-invalid={touched.name && !!errors.name}
              aria-describedby="name-help"
            />
            <p id="name-help" className={(touched.name || taken) && errors.name ? "text-sm text-danger" : "text-sm text-muted-foreground"}>
              {((touched.name || taken) && errors.name) || "Unique. Il identifie l'application dans la console."}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="prefix">Préfixe d'expéditeur</Label>
            <div className="flex">
              <Input
                id="prefix"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value.toLowerCase().replace(/\s/g, ""))}
                onBlur={() => setTouched((t) => ({ ...t, prefix: true }))}
                placeholder="reservations"
                autoComplete="off"
                spellCheck={false}
                className="rounded-r-none font-mono text-sm"
                aria-invalid={touched.prefix && !!errors.prefix}
                aria-describedby="prefix-help"
              />
              <span className="flex h-9 items-center rounded-r-md border border-l-0 border-input bg-surface px-3 font-mono text-sm text-muted-foreground">
                @{domain ?? "…"}
              </span>
            </div>
            <p id="prefix-help" className={touched.prefix && errors.prefix ? "text-sm text-danger" : "text-sm text-muted-foreground"}>
              {(touched.prefix && errors.prefix) || "Les messages de ce service partiront de cette adresse."}
            </p>
          </div>

          {create.error && (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-danger">
              {humanizeError(create.error)}
            </p>
          )}

          <div className="flex gap-2 pt-2">
            <Button type="submit" variant="primary" loading={create.isPending}>
              Créer le service
            </Button>
            <Button asChild variant="ghost">
              <Link to="/consumers">Annuler</Link>
            </Button>
          </div>
        </form>

        <aside className="max-w-md lg:border-l lg:border-border lg:pl-16">
          <h2 className="text-lg font-bold">Ce que vous obtiendrez</h2>
          <dl className="mt-4 flex flex-col divide-y divide-border border-y border-border">
            {[
              ["Adresse d'expéditeur", <span className="font-mono text-sm">{prefix || "prefixe"}@{domain ?? "domaine défini par le serveur"}</span>],
              ["Clé d'API", <span className="font-mono text-sm">nk_… <span className="font-sans text-muted-foreground">pour l'en-tête Authorization</span></span>],
              ["Secret HMAC", <span className="font-mono text-sm">nsk_… <span className="font-sans text-muted-foreground">pour signer les requêtes</span></span>],
              ["Limite", <span><span className="font-mono text-sm">60</span> requêtes par minute</span>],
            ].map(([k, v]) => (
              <div key={k as string} className="flex items-baseline justify-between gap-6 py-3">
                <dt className="shrink-0 text-muted-foreground">{k}</dt>
                <dd className="min-w-0 break-all text-right">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-muted-foreground">
            Seule l'empreinte de la clé est conservée. En cas de perte, il faudra créer un nouveau service.
          </p>
        </aside>
      </div>
    </>
  )
}

function Created({ result }: { result: CreateConsumerResponse }) {
  const [saved, setSaved] = React.useState(false)
  return (
    <>
      <PageHeader
        title={`${result.name} est prêt`}
        description="Copiez la clé et le secret maintenant : ils ne seront plus jamais affichés."
      />
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Secret label="Clé d'API" hint="En-tête Authorization: Bearer" value={result.api_key} />
          {result.hmac_secret && <Secret label="Secret HMAC" hint="Signature des requêtes" value={result.hmac_secret} />}
          <dl className="flex flex-col divide-y divide-border border-y border-border">
            <div className="flex items-baseline justify-between gap-6 py-3">
              <dt className="text-muted-foreground">Adresse d'expéditeur</dt>
              <dd className="break-all font-mono text-sm">{result.sender_email}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-6 py-3">
              <dt className="text-muted-foreground">Identifiant</dt>
              <dd className="break-all font-mono text-sm">{result.id}</dd>
            </div>
          </dl>
          <label className="flex cursor-pointer items-start gap-3">
            <Checkbox className="mt-0.5" checked={saved} onCheckedChange={(v) => setSaved(v === true)} />
            <span>J'ai enregistré la clé et le secret dans un coffre-fort.</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="primary" aria-disabled={!saved} className={!saved ? "pointer-events-none" : undefined}>
              <Link to="/consumers/$consumerId" params={{ consumerId: result.id }} search={{ tab: "integration" }} tabIndex={saved ? undefined : -1}>
                Ouvrir le service
              </Link>
            </Button>
            <Button asChild variant="ghost" aria-disabled={!saved} className={!saved ? "pointer-events-none" : undefined}>
              <Link to="/consumers" tabIndex={saved ? undefined : -1}>
                Retour à la liste
              </Link>
            </Button>
          </div>
        </div>
        <div className="min-w-0">
          <SectionHeader title="Premier envoi" description="Avec la clé d'API, depuis le serveur de l'application." />
          <CodeBlock title="POST /v1/send" code={curlBearer(result.api_key)} />
        </div>
      </div>
    </>
  )
}
