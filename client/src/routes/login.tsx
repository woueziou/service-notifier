import * as React from "react"
import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import { requestLogin, verifyLogin } from "@/lib/api"
import { humanizeError } from "@/lib/format"
import { internalPath } from "@/lib/list-search"
import { meQuery, qk } from "@/lib/queries"
import { Wordmark } from "@/components/app/brand"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp"
import { Label } from "@/components/ui/label"

export const Route = createFileRoute("/login")({
  validateSearch: (raw: Record<string, unknown>): { redirect?: string } => ({ redirect: internalPath(raw.redirect) }),
  beforeLoad: async ({ context }) => {
    // Déjà connecté : inutile de repasser par ici.
    const me = await context.queryClient.ensureQueryData(meQuery).catch(() => null)
    if (me) throw redirect({ to: "/dashboard" })
  },
  component: LoginPage,
})

const RESEND_AFTER = 30

function LoginPage() {
  const search = Route.useSearch()
  const router = useRouter()
  const qc = useQueryClient()
  const [step, setStep] = React.useState<"email" | "code">("email")
  const [email, setEmail] = React.useState("")
  const [code, setCode] = React.useState("")
  const [emailError, setEmailError] = React.useState("")
  const [cooldown, setCooldown] = React.useState(0)

  React.useEffect(() => {
    if (cooldown <= 0) return
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(id)
  }, [cooldown])

  const request = useMutation({
    mutationFn: () => requestLogin(email.trim()),
    meta: { anonymous: true },
    onSuccess: () => {
      setStep("code")
      setCode("")
      setCooldown(RESEND_AFTER)
      verify.reset()
    },
  })

  const verify = useMutation({
    mutationFn: (value: string) => verifyLogin(email.trim(), value),
    meta: { anonymous: true },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.me })
      // On ne suit qu'une redirection interne.
      if (search.redirect) router.history.push(search.redirect)
      else await router.navigate({ to: "/dashboard" })
    },
    onError: () => setCode(""),
  })

  const submitEmail = (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError("Saisissez une adresse e-mail complète.")
      return
    }
    setEmailError("")
    request.mutate()
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <Link to="/" className="self-start rounded-md">
          <Wordmark />
        </Link>

        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          {step === "email" ? (
            <form onSubmit={submitEmail} noValidate>
              <h1 className="text-3xl font-black tracking-[-0.02em]">Connexion</h1>
              <p className="mt-2 text-md text-muted-foreground">Recevez un code à usage unique sur votre adresse professionnelle.</p>
              <div className="mt-8 flex flex-col gap-2">
                <Label htmlFor="email">Adresse e-mail</Label>
                <Input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="prenom.nom@flyasky.com"
                  className="h-11 text-md"
                  aria-invalid={!!emailError}
                  aria-describedby={emailError || request.error ? "email-error" : undefined}
                />
                {(emailError || request.error) && (
                  <p id="email-error" role="alert" className="text-sm text-danger">
                    {emailError || humanizeError(request.error)}
                  </p>
                )}
              </div>
              <Button type="submit" variant="primary" size="lg" loading={request.isPending} className="mt-6 w-full">
                Recevoir le code
              </Button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (code.length === 8) verify.mutate(code)
              }}
            >
              <button
                type="button"
                onClick={() => (setStep("email"), verify.reset())}
                className="-ml-1 mb-6 flex items-center gap-1.5 rounded px-1 text-base text-muted-foreground transition-colors hover:text-foreground"
              >
                <ArrowLeft className="size-4" aria-hidden />
                Changer d'adresse
              </button>
              <h1 className="text-3xl font-black tracking-[-0.02em]">Saisissez le code</h1>
              <p className="mt-2 text-md text-muted-foreground">
                Si un compte existe pour <span className="break-all font-bold text-foreground">{email.trim()}</span>, un code à 8 chiffres vient d'y être envoyé. Il est valable 15 minutes.
              </p>
              <div className="mt-8 flex flex-col gap-2">
                <Label htmlFor="code">Code de connexion</Label>
                <InputOTP
                  id="code"
                  maxLength={8}
                  value={code}
                  onChange={(v) => {
                    setCode(v)
                    if (verify.error) verify.reset()
                  }}
                  onComplete={(v) => verify.mutate(v)}
                  disabled={verify.isPending}
                  autoFocus
                  inputMode="numeric"
                  pattern="^[0-9]*$"
                  autoComplete="one-time-code"
                  aria-invalid={!!verify.error}
                  aria-describedby={verify.error ? "code-error" : undefined}
                >
                  <InputOTPGroup>
                    {[0, 1, 2, 3].map((i) => (
                      <InputOTPSlot key={i} index={i} invalid={!!verify.error} />
                    ))}
                  </InputOTPGroup>
                  <span aria-hidden className="h-px w-2 shrink-0 bg-border-strong sm:w-3" />
                  <InputOTPGroup>
                    {[4, 5, 6, 7].map((i) => (
                      <InputOTPSlot key={i} index={i} invalid={!!verify.error} />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
                {verify.error && (
                  <p id="code-error" role="alert" className="text-sm text-danger">
                    {humanizeError(verify.error)} Vérifiez le code ou demandez-en un nouveau.
                  </p>
                )}
              </div>
              <Button type="submit" variant="primary" size="lg" loading={verify.isPending} disabled={code.length !== 8} className="mt-6 w-full">
                Se connecter
              </Button>
              <p className="mt-6 text-base text-muted-foreground">
                Rien reçu ?{" "}
                {cooldown > 0 ? (
                  <span>
                    Nouvel envoi possible dans <span className="font-bold text-foreground">{cooldown} s</span>.
                  </span>
                ) : (
                  <Button variant="link" onClick={() => request.mutate()} loading={request.isPending}>
                    Renvoyer un code
                  </Button>
                )}
              </p>
            </form>
          )}
        </main>

        <p className="text-sm text-muted-foreground">Service interne d'ASKY Airlines. Accès réservé aux comptes autorisés.</p>
      </div>

      {/* Aplat de marque : la couleur s'engage à l'échelle de la page, pas en touches. */}
      <aside className="relative hidden overflow-hidden bg-brand-field text-brand-field-foreground lg:flex lg:flex-col lg:justify-between lg:p-14">
        <svg aria-hidden viewBox="0 0 600 600" className="pointer-events-none absolute -right-40 -top-24 h-[46rem] w-[46rem] text-brand-gold" fill="none">
          <circle cx="300" cy="300" r="299" stroke="currentColor" strokeOpacity="0.5" />
          <circle cx="300" cy="300" r="220" stroke="currentColor" strokeOpacity="0.28" />
          <circle cx="300" cy="300" r="140" stroke="currentColor" strokeOpacity="0.16" />
        </svg>
        <p className="relative max-w-md text-4xl font-black leading-[1.08] tracking-[-0.02em]">
          Les e-mails des services ASKY partent d'ici, et laissent une trace.
        </p>
        <dl className="relative grid max-w-md grid-cols-3 gap-6 border-t border-white/20 pt-6">
          {[
            ["8", "chiffres, à usage unique"],
            ["15 min", "de validité du code"],
            ["8 h", "de session"],
          ].map(([value, label]) => (
            <div key={label}>
              <dt className="text-2xl font-black text-brand-gold">{value}</dt>
              <dd className="mt-1 text-sm text-brand-field-foreground/80">{label}</dd>
            </div>
          ))}
        </dl>
      </aside>
    </div>
  )
}
