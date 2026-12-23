import * as React from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowRight, Moon, Sun } from "lucide-react"
import { curlBearer, curlStatus, hmacNode, sendResponse } from "@/lib/snippets"
import { Wordmark } from "@/components/app/brand"
import { useTheme } from "@/components/app/theme"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip } from "@/components/ui/tooltip"
import { CodeBlock } from "@/components/shared/code-block"
import { cn } from "@/lib/utils"

export const Route = createFileRoute("/")({
  component: LandingPage,
})

/** Les étapes réelles d'un envoi, telles que le code les exécute. */
const journey = [
  { code: "200", title: "Accepté", detail: "L'API valide la requête, crée l'envoi et répond tout de suite." },
  { code: "XADD", title: "Mis en file", detail: "Le message attend dans un flux Redis." },
  { code: "SMTP", title: "Pris par un worker", detail: "Un worker le lit et le remet au serveur SMTP." },
  { code: "OK", title: "Livré", detail: "L'envoi passe à « Livré », avec l'heure de remise." },
] as const

function Journey() {
  const [step, setStep] = React.useState(journey.length - 1)
  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    setStep(0)
    const id = window.setInterval(() => setStep((s) => (s + 1) % (journey.length + 2)), 1500)
    return () => window.clearInterval(id)
  }, [])
  const reached = Math.min(step, journey.length - 1)

  return (
    <div className="rounded-xl border border-border bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3 font-mono text-sm">
        <span className="truncate">
          <span className="text-brand">POST</span> /v1/send
        </span>
        <span className="shrink-0 text-muted-foreground">reservations@flyasky.com</span>
      </div>
      <ol className="px-5 py-5">
        {journey.map((s, i) => {
          const done = i <= reached
          const current = i === reached
          return (
            <li key={s.title} className="relative flex gap-4 pb-6 last:pb-0">
              {i < journey.length - 1 && (
                <span aria-hidden className="absolute left-[5px] top-4 h-full w-px bg-border">
                  <span
                    className="block w-px bg-foreground transition-[height] duration-700 ease-out"
                    style={{ height: i < reached ? "100%" : "0%" }}
                  />
                </span>
              )}
              <span
                aria-hidden
                className={cn(
                  "relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 transition-colors duration-300",
                  done ? "border-foreground bg-foreground" : "border-border-strong bg-background",
                  current && i === journey.length - 1 && "border-success-fill bg-success-fill",
                )}
              />
              <div className={cn("min-w-0 flex-1 transition-opacity duration-300", done ? "opacity-100" : "opacity-45")}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-md font-bold">{s.title}</p>
                  <span className="font-mono text-sm text-muted-foreground">{s.code}</span>
                </div>
                <p className="mt-0.5 text-base text-muted-foreground">{s.detail}</p>
              </div>
            </li>
          )
        })}
      </ol>
      <p className="border-t border-border px-5 py-3 text-base text-muted-foreground">
        En cas d'erreur SMTP : <span className="font-mono text-sm text-foreground">3</span> nouvelles tentatives, puis la file d'échecs, d'où un administrateur peut rejouer le message.
      </p>
    </div>
  )
}

const facts: Array<[string, React.ReactNode]> = [
  ["Deux façons de s'authentifier", <>Une clé d'API dans l'en-tête <code>Authorization</code>, ou une signature HMAC-SHA256 horodatée, acceptée à 5 minutes près.</>],
  ["Une adresse d'expéditeur par service", <>Chaque application envoie depuis sa propre adresse, fixée à la création.</>],
  ["Des limites connues", <><code>60</code> requêtes par minute et par service, <code>120</code> par adresse IP, <code>10</code> Mo par requête. Au-delà : <code>429</code> et <code>Retry-After</code>.</>],
  ["Des échecs qui ne se perdent pas", <>Après <code>3</code> nouvelles tentatives, le message rejoint la file d'échecs avec sa dernière erreur. Il peut être rejoué.</>],
  ["Une suspension automatique", <>Un service qui dépasse <code>20</code> % d'échecs, à partir de <code>10</code> envois, est suspendu jusqu'à ce qu'un administrateur le réactive.</>],
  ["Une trace des appels", <>Chaque requête acceptée sur <code>/v1</code> est consignée : service, adresse IP, réponse, envoi créé.</>],
]

const consoleScreens: Array<[string, string]> = [
  ["Vue d'ensemble", "Reçus, en file, livrés, en échec, d'un coup d'œil."],
  ["Envois", "Chercher un message, filtrer par statut, service ou période."],
  ["File d'échecs", "Lire la dernière erreur, rejouer un message ou une sélection."],
  ["Services", "Créer une application, la suspendre, la réactiver."],
  ["Statistiques", "Taux d'échec et débit de chaque service face aux seuils."],
]

function LandingPage() {
  const { resolved, setTheme } = useTheme()
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 sm:px-8">
        <Link to="/" className="rounded-md">
          <Wordmark />
        </Link>
        <nav aria-label="Sections" className="ml-auto hidden items-center gap-7 text-md text-muted-foreground md:flex">
          <a href="#integration" className="transition-colors hover:text-foreground">Intégration</a>
          <a href="#regles" className="transition-colors hover:text-foreground">Règles</a>
          <a href="#console" className="transition-colors hover:text-foreground">Console</a>
        </nav>
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <Tooltip label={`Thème ${resolved === "dark" ? "clair" : "sombre"}`}>
            <Button variant="ghost" size="icon" onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}>
              {resolved === "dark" ? <Sun aria-hidden /> : <Moon aria-hidden />}
              <span className="sr-only">Changer de thème</span>
            </Button>
          </Tooltip>
          <Button asChild>
            <Link to="/login">Se connecter</Link>
          </Button>
        </div>
      </header>

      <main>
        {/* Premier écran : la promesse à gauche, le mécanisme en marche à droite */}
        <section className="mx-auto grid max-w-6xl items-center gap-x-16 gap-y-12 px-5 pb-20 pt-10 sm:px-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:pb-28 lg:pt-20">
          <div>
            <h1 className="text-4xl font-black leading-[1.04] tracking-[-0.03em] sm:text-5xl">
              Un seul point d'envoi pour les e-mails d'ASKY.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg text-muted-foreground">
              Notifier reçoit les demandes des applications internes, les met en file, les remet au serveur SMTP et garde l'état de chaque message.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild variant="primary" size="lg">
                <Link to="/login">
                  Ouvrir la console
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg">
                <a href="#integration">Intégrer une application</a>
              </Button>
            </div>
          </div>
          <Journey />
        </section>

        {/* Intégration : aplat brun pleine largeur */}
        <section id="integration" className="scroll-mt-6 bg-brand-field text-brand-field-foreground">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
            <h2 className="max-w-2xl text-3xl font-black tracking-[-0.02em]">Intégrer une application en trois étapes</h2>
            <div className="mt-12 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <ol className="flex flex-col gap-9">
                {[
                  ["Obtenir une clé", "Un administrateur enregistre l'application dans la console. La clé d'API et le secret HMAC sont affichés une seule fois."],
                  ["Envoyer", "L'application appelle POST /v1/send avec les destinataires, l'objet et le corps HTML. La réponse arrive tout de suite, avec l'identifiant de l'envoi."],
                  ["Suivre", "GET /v1/jobs/{id} donne l'état : en attente, livré ou en échec, avec l'erreur SMTP le cas échéant."],
                ].map(([title, text], i) => (
                  <li key={title} className="grid grid-cols-[2.25rem_1fr] gap-x-3">
                    <span className="font-mono text-lg text-brand-gold">{i + 1}</span>
                    <div>
                      <h3 className="text-lg font-bold">{title}</h3>
                      <p className="mt-1.5 text-md text-brand-field-foreground/80">{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Tabs defaultValue="send" className="min-w-0">
                <TabsList className="border-white/20">
                  {[
                    ["send", "Envoyer"],
                    ["status", "Suivre"],
                    ["hmac", "Signer (HMAC)"],
                  ].map(([value, label]) => (
                    <TabsTrigger
                      key={value}
                      value={value}
                      className="text-brand-field-foreground/70 hover:text-white data-[state=active]:border-brand-gold data-[state=active]:text-white"
                    >
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>
                <TabsContent value="send" className="flex flex-col gap-4">
                  <CodeBlock onBrand title="POST /v1/send" code={curlBearer()} />
                  <CodeBlock onBrand title="Réponse" code={sendResponse} />
                </TabsContent>
                <TabsContent value="status">
                  <CodeBlock onBrand title="GET /v1/jobs/{id}" code={curlStatus()} />
                </TabsContent>
                <TabsContent value="hmac">
                  <CodeBlock onBrand title="Node.js" code={hmacNode()} />
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </section>

        {/* Règles : un registre, pas des cartes */}
        <section id="regles" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-20 sm:px-8 lg:py-28">
          <h2 className="max-w-2xl text-3xl font-black tracking-[-0.02em]">Ce que le service applique à chaque envoi</h2>
          <dl className="mt-10 border-t border-border-strong [&_code]:font-mono [&_code]:text-[0.9em] [&_code]:text-foreground">
            {facts.map(([term, text]) => (
              <div key={term} className="grid gap-x-12 gap-y-1.5 border-b border-border py-6 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                <dt className="text-lg font-bold">{term}</dt>
                <dd className="max-w-[62ch] text-md text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Console */}
        <section id="console" className="scroll-mt-6 border-t border-border bg-surface">
          <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-10 px-5 py-20 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:py-28">
            <div>
              <h2 className="text-3xl font-black tracking-[-0.02em]">Une console pour l'exploitation</h2>
              <p className="mt-4 max-w-[30rem] text-md text-muted-foreground">
                Connexion par code envoyé par e-mail, sans mot de passe. Trois rôles : lecteur, administrateur, super administrateur.
              </p>
              <Button asChild variant="primary" size="lg" className="mt-8">
                <Link to="/login">
                  Ouvrir la console
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
            </div>
            <ul className="border-t border-border-strong">
              {consoleScreens.map(([name, text]) => (
                <li key={name} className="grid gap-x-8 gap-y-1 border-b border-border py-4 sm:grid-cols-[10rem_1fr]">
                  <span className="text-md font-bold">{name}</span>
                  <span className="text-md text-muted-foreground">{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-base text-muted-foreground sm:px-8">
          <Wordmark />
          <p>Service interne d'ASKY Airlines.</p>
        </div>
      </footer>
    </div>
  )
}
