import type { ComponentType } from "react";
import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import {
  Accessibility,
  BarChart3,
  Bot,
  Boxes,
  CheckCircle2,
  Clock,
  ClipboardList,
  Compass,
  FileCheck2,
  Flag,
  Gauge,
  Globe,
  Handshake,
  Heart,
  IdCard,
  Instagram,
  Layers,
  LineChart,
  Mail,
  Megaphone,
  Nfc,
  Rocket,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Store,
  Target,
  ThumbsUp,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Workflow,
} from "lucide-react";
import {
  AnimatedBlobs,
  Card,
  Eyebrow,
  fadeScale,
  fadeUp,
  Heading,
  IconTile,
  ImageFrame,
  OrgNode,
  Pill,
  SlideBody,
  SlideNumber,
  SlideShell,
  StatCard,
  StatusTag,
  SubHeading,
} from "./ui";

function TimelineStep({
  icon: Icon,
  title,
  description,
  index,
  className = "",
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  index: number;
  className?: string;
}) {
  return (
    <motion.div variants={fadeUp} className={`tw-relative sm:tw-flex-1 sm:tw-min-w-[150px] ${className}`}>
      <div className="tw-flex tw-items-center tw-gap-2 sm:tw-gap-3">
        <div className="tw-grid tw-place-items-center tw-w-7 tw-h-7 sm:tw-w-10 sm:tw-h-10 tw-rounded-full tw-bg-marcha-green tw-text-white tw-font-display tw-font-bold tw-text-[11px] sm:tw-text-sm tw-shrink-0">
          {index}
        </div>
        <div className="tw-h-px tw-flex-1 tw-bg-marcha-pale sm:tw-block tw-hidden" />
      </div>
      <div className="tw-mt-2 sm:tw-mt-4 tw-flex tw-flex-col tw-gap-1 sm:tw-gap-2">
        <IconTile icon={Icon} tone="pale" size={15} />
        <h3 className="tw-font-display tw-font-bold tw-text-xs sm:tw-text-base">{title}</h3>
        <p className="tw-text-[10px] sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">{description}</p>
      </div>
    </motion.div>
  );
}

function MiniFact({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <motion.div variants={fadeUp} className="tw-flex tw-flex-col tw-gap-1 tw-rounded-lg tw-bg-marcha-cream tw-p-2.5">
      <div className="tw-flex tw-items-center tw-gap-1.5">
        <Icon size={13} className="tw-text-marcha-forest tw-shrink-0" />
        <span className="tw-font-display tw-font-bold tw-text-[11px] sm:tw-text-sm">{title}</span>
      </div>
      <p className="tw-text-[10px] sm:tw-text-xs tw-opacity-70 tw-leading-snug">{text}</p>
    </motion.div>
  );
}

function EnvironmentPanel({
  title,
  caption,
  items,
}: {
  title: string;
  caption: string;
  items: { icon: LucideIcon; title: string; text: string }[];
}) {
  return (
    <motion.div variants={fadeUp} className="tw-rounded-xl sm:tw-rounded-2xl tw-border tw-border-marcha-pale tw-bg-white tw-p-3 sm:tw-p-5">
      <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-lg">{title}</h3>
      <p className="tw-text-[10px] sm:tw-text-xs tw-opacity-60 tw-mb-2.5 sm:tw-mb-3">{caption}</p>
      <div className="tw-grid tw-grid-cols-2 tw-gap-2 sm:tw-gap-3">
        {items.map((item) => (
          <MiniFact key={item.title} {...item} />
        ))}
      </div>
    </motion.div>
  );
}

const Blobs = AnimatedBlobs;

function Slide01Cover() {
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <div className="tw-absolute tw-inset-0 tw-flex tw-items-center tw-justify-center tw-overflow-hidden tw-pointer-events-none" aria-hidden="true">
        <img
          src="/marcha-logo-full.png"
          alt=""
          className="tw-w-[150%] sm:tw-w-[90%] tw-max-w-none tw-opacity-[0.08] tw-mix-blend-multiply tw-select-none"
        />
      </div>
      <Blobs />
      <SlideBody className="tw-grid tw-grid-cols-1 lg:tw-grid-cols-[1.15fr_0.85fr] tw-gap-5 sm:tw-gap-7 lg:tw-gap-10 tw-items-center">
        <div className="tw-flex tw-flex-col tw-gap-3 sm:tw-gap-4 tw-items-center lg:tw-items-start tw-text-center lg:tw-text-left">
          <Eyebrow>Pitch de projet · Tunisie</Eyebrow>
          <Heading className="tw-max-w-xl">L'avenir du commerce alimentaire, pensé pour la Tunisie.</Heading>
          <SubHeading className="tw-mx-auto lg:tw-mx-0">
            Une marketplace alimentaire pensée pour un marché plus simple, plus juste et plus
            intelligent : du paiement sans contact au portefeuille numérique accessible à tous,
            y compris aux moins connectés.
          </SubHeading>
          <motion.img
            variants={fadeScale}
            src="/marcheo-wordmark.jpg"
            alt="MARCHA"
            className="tw-h-8 sm:tw-h-10 tw-rounded-md tw-shadow-sm tw-mt-1"
          />
          <motion.div variants={fadeUp} className="tw-mt-1 tw-flex tw-items-center tw-gap-2 tw-text-[11px] sm:tw-text-xs tw-font-bold tw-uppercase tw-tracking-widest tw-text-marcha-forest/60">
            <span>Utilisez → ou Espace pour naviguer</span>
          </motion.div>
        </div>
        <motion.img
          variants={fadeScale}
          src="/marcha-team-duo-cropped.png"
          alt="L'équipe MARCHA"
          className="tw-w-full tw-max-w-[260px] sm:tw-max-w-[320px] lg:tw-max-w-[420px] tw-mx-auto tw-h-auto tw-object-contain"
        />
      </SlideBody>
    </SlideShell>
  );
}

function Slide02Vision() {
  return (
    <SlideShell dark>
      <div className="tw-absolute tw-inset-0">
        <img src="/marcha-vision-aerial.jpeg" alt="" className="tw-h-full tw-w-full tw-object-cover mp-kenburns" />
        <div className="tw-absolute tw-inset-0 tw-bg-marcha-forest/85" />
        <div className="tw-absolute tw-inset-0 tw-bg-gradient-to-t tw-from-marcha-forest/40 tw-to-transparent" />
      </div>
      <SlideBody className="tw-items-center tw-justify-[safe_center] tw-text-center tw-gap-6">
        <Eyebrow dark>Notre vision</Eyebrow>
        <motion.p
          variants={fadeUp}
          className="tw-max-w-3xl tw-font-display tw-italic tw-font-semibold tw-leading-[1.25] tw-text-[clamp(20px,3.4vw,40px)]"
        >
          « Devenir la référence du commerce alimentaire intelligent en Tunisie — un marché pensé
          pour les gens, piloté par la donnée, et construit pour durer. »
        </motion.p>
        <motion.div variants={fadeUp} className="tw-h-1 tw-w-16 tw-rounded-full tw-bg-marcha-lime" />
        <motion.p variants={fadeUp} className="tw-text-sm sm:tw-text-base tw-font-semibold tw-opacity-80 tw-max-w-xl">
          Un modèle capable de grandir sans multiplier les coûts ni la complexité.
        </motion.p>
      </SlideBody>
      <SlideNumber n={2} dark />
    </SlideShell>
  );
}

function Slide03Problem() {
  const points = [
    { icon: Boxes, text: "Un marché éclaté entre petits commerces, souks et supérettes, sans vision d'ensemble." },
    { icon: Clock, text: "Des familles urbaines qui perdent un temps précieux à comparer, chercher et se déplacer." },
    { icon: ShieldCheck, text: "Une confiance limitée sur la fraîcheur, l'origine et le juste prix des produits." },
    { icon: Globe, text: "Un secteur alimentaire resté largement à l'écart de la transformation numérique." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-grid tw-grid-cols-1 lg:tw-grid-cols-2 tw-gap-10 tw-items-center">
        <div className="tw-flex tw-flex-col tw-gap-5">
          <Eyebrow>Le problème</Eyebrow>
          <Heading>Faire ses courses alimentaires reste une expérience fragmentée et chronophage.</Heading>
          <div className="tw-mt-2 tw-flex tw-flex-col tw-gap-4">
            {points.map((point) => (
              <motion.div key={point.text} variants={fadeUp} className="tw-flex tw-items-start tw-gap-3">
                <IconTile icon={point.icon} tone="pale" size={17} />
                <p className="tw-text-sm sm:tw-text-base tw-leading-relaxed tw-opacity-80 tw-pt-2">{point.text}</p>
              </motion.div>
            ))}
          </div>
        </div>
        <ImageFrame
          src="/marcha-brand-collage.jpg"
          alt="Le marché traditionnel tunisien"
          objectPosition="top"
          className="tw-hidden lg:tw-block tw-w-full tw-aspect-[2.8/1] tw-self-center"
        />
      </SlideBody>
      <SlideNumber n={3} />
    </SlideShell>
  );
}

function Slide04Opportunity() {
  const stats = [
    { value: "~12 M", label: "habitants en Tunisie, un marché à l'échelle nationale", icon: Users },
    { value: "Mobile", label: "une population déjà connectée, prête pour une expérience digitale", icon: Smartphone },
    { value: "Faible", label: "niveau actuel de digitalisation du commerce alimentaire tunisien", icon: TrendingUp },
    { value: "Aucun", label: "acteur dominant n'a encore unifié ce marché en ligne", icon: Compass },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow>L'opportunité</Eyebrow>
          <Heading className="tw-max-w-3xl">Un terrain favorable à l'émergence d'un nouvel acteur.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-2 lg:tw-grid-cols-4 tw-gap-2.5 sm:tw-gap-5">
          {stats.map((stat) => (
            <StatCard key={stat.label} value={stat.value} label={stat.label} icon={stat.icon} />
          ))}
        </div>
        <motion.p variants={fadeUp} className="tw-text-xs tw-opacity-50 tw-italic">
          Ordres de grandeur indicatifs, à affiner par une étude de marché dédiée.
        </motion.p>
      </SlideBody>
      <SlideNumber n={4} />
    </SlideShell>
  );
}

function Slide05Solution() {
  const features = ["Catalogue entièrement vérifié", "Commande en quelques clics", "Paiement à la livraison"];
  return (
    <SlideShell className="tw-bg-marcha-forest">
      <SlideBody className="tw-grid tw-grid-cols-1 lg:tw-grid-cols-2 tw-gap-6 lg:tw-gap-10 tw-items-center tw-text-white">
        <div className="tw-flex tw-flex-col tw-gap-3 sm:tw-gap-4">
          <Eyebrow dark>Notre solution</Eyebrow>
          <Heading>MARCHA réunit tous les produits du quotidien sur un seul marché numérique.</Heading>
          <SubHeading className="tw-opacity-85">
            Le site et l'application MARCHA rassemblent recherche, catégories, promotions et
            commande en une seule expérience simple — pensée pour toute la Tunisie, et pour
            tous les niveaux d'aisance avec le digital.
          </SubHeading>
          <div className="tw-flex tw-flex-col tw-gap-3 tw-mt-2">
            {features.map((feature) => (
              <motion.div key={feature} variants={fadeUp} className="tw-flex tw-items-center tw-gap-2.5">
                <CheckCircle2 size={18} className="tw-text-marcha-lime tw-shrink-0" />
                <span className="tw-text-sm sm:tw-text-base tw-font-semibold">{feature}</span>
              </motion.div>
            ))}
          </div>
        </div>
        <ImageFrame
          src="/marcha-brand-collage.jpg"
          alt="L'application MARCHA"
          objectPosition="center"
          rounded="tw-rounded-[36px]"
          className="tw-w-full tw-aspect-[2.8/1] tw-mx-auto tw-ring-4 tw-ring-white/10"
        />
      </SlideBody>
      <SlideNumber n={5} dark />
    </SlideShell>
  );
}

function Slide06PaymentWallet() {
  return (
    <SlideShell className="tw-bg-marcha-forest tw-text-white">
      <SlideBody className="tw-gap-5 sm:tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow dark>Paiement & portefeuille</Eyebrow>
          <Heading className="tw-max-w-3xl">Payer en un geste, même sans être un expert du digital.</Heading>
          <SubHeading className="tw-opacity-85">
            Au-delà du paiement à la livraison déjà disponible sur le site, MARCHA prépare une
            expérience de paiement moderne : sans contact, rapide, et pensée pour rester simple
            à tout âge.
          </SubHeading>
        </div>
        <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-3 sm:tw-gap-5">
          <motion.div variants={fadeUp} className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-2.5 tw-rounded-xl sm:tw-rounded-2xl tw-bg-white/10 tw-border tw-border-white/15 tw-backdrop-blur tw-p-3.5 sm:tw-p-6">
            <IconTile icon={Nfc} tone="lime" />
            <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-lg">Paiement sans contact</h3>
            <p className="tw-text-xs sm:tw-text-sm tw-opacity-75 tw-leading-relaxed">Réglez vos achats en un geste, en magasin comme à la livraison, sans espèces à préparer.</p>
            <div className="tw-mt-auto tw-pt-1"><StatusTag status="next" /></div>
          </motion.div>
          <motion.div variants={fadeUp} className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-2.5 tw-rounded-xl sm:tw-rounded-2xl tw-bg-white/10 tw-border tw-border-white/15 tw-backdrop-blur tw-p-3.5 sm:tw-p-6">
            <IconTile icon={Wallet} tone="lime" />
            <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-lg">Portefeuille MARCHA</h3>
            <p className="tw-text-xs sm:tw-text-sm tw-opacity-75 tw-leading-relaxed">Un solde prépayé et une interface large et claire — pensée aussi pour les seniors et les foyers les moins connectés.</p>
            <div className="tw-mt-auto tw-pt-1"><StatusTag status="next" /></div>
          </motion.div>
        </div>
        <motion.div variants={fadeUp} className="tw-flex tw-items-center tw-gap-2 tw-text-xs sm:tw-text-sm tw-opacity-70">
          <Accessibility size={16} className="tw-text-marcha-lime tw-shrink-0" />
          <span>Un mode simplifié, pensé dès la conception pour rester accessible à tous.</span>
        </motion.div>
      </SlideBody>
      <SlideNumber n={6} dark />
    </SlideShell>
  );
}

function Slide07LoyaltyRobot() {
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-5 sm:tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow>Fidélité & innovation</Eyebrow>
          <Heading className="tw-max-w-3xl">Récompenser chaque achat, et préparer le magasin de demain.</Heading>
          <SubHeading>
            Le site MARCHA ne s'arrête pas à la livraison : il pose aussi les bases d'un
            programme de fidélité numérique, et d'une expérience en magasin plus moderne.
          </SubHeading>
        </div>
        <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-3 sm:tw-gap-5">
          <Card className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-2.5">
            <IconTile icon={IdCard} />
            <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-lg">Carte de fidélité numérique</h3>
            <p className="tw-text-xs sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">Cumuler des avantages à chaque commande, directement depuis le compte client — sans carte physique à gérer.</p>
            <div className="tw-mt-auto tw-pt-1"><StatusTag status="next" /></div>
          </Card>
          <Card className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-2.5">
            <IconTile icon={Bot} />
            <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-lg">Assistants robotisés en magasin</h3>
            <p className="tw-text-xs sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">Accueil, orientation et assistance en rayon, pour libérer les équipes sur les tâches à plus forte valeur.</p>
            <div className="tw-mt-auto tw-pt-1"><StatusTag status="vision" /></div>
          </Card>
        </div>
      </SlideBody>
      <SlideNumber n={7} />
    </SlideShell>
  );
}

function Slide06Customers() {
  const segments = [
    { icon: Users, title: "Familles urbaines actives", text: "Peu de temps disponible, besoin de simplicité et de régularité dans les courses." },
    { icon: Smartphone, title: "Jeunes actifs & étudiants", text: "Déjà habitués au digital, sensibles au prix et à la rapidité de service." },
    { icon: Store, title: "Petits commerces & professionnels", text: "À la recherche de fournisseurs fiables et d'un approvisionnement régulier." },
    { icon: Accessibility, title: "Seniors & nouveaux utilisateurs", text: "Une interface et un portefeuille pensés pour rester simples, même pour les moins connectés." },
  ];
  const needs = ["Confiance", "Gain de temps", "Prix juste", "Simplicité"];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-4 sm:tw-gap-7 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <Eyebrow>Nos clients</Eyebrow>
          <Heading className="tw-max-w-3xl">Des foyers qui veulent gagner du temps sans sacrifier la qualité.</Heading>
          <SubHeading>
            MARCHA s'adresse à tous les Tunisiens qui font leurs courses au quotidien — et pense
            son expérience, du site à l'application, pour rester accessible à chacun.
          </SubHeading>
        </div>
        <div className="tw-grid tw-grid-cols-2 lg:tw-grid-cols-4 tw-gap-2.5 sm:tw-gap-5">
          {segments.map((segment) => (
            <Card key={segment.title} className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-2.5">
              <IconTile icon={segment.icon} />
              <h3 className="tw-font-display tw-font-bold tw-text-xs sm:tw-text-base">{segment.title}</h3>
              <p className="tw-text-[10px] sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">{segment.text}</p>
            </Card>
          ))}
        </div>
        <motion.div variants={fadeUp} className="tw-flex tw-flex-wrap tw-gap-2">
          {needs.map((need) => (
            <Pill key={need}>{need}</Pill>
          ))}
        </motion.div>
      </SlideBody>
      <SlideNumber n={8} />
    </SlideShell>
  );
}

function Slide07Environment() {
  const macro = [
    { icon: TrendingUp, title: "Économique", text: "Pouvoir d'achat, inflation, taux de change." },
    { icon: Smartphone, title: "Technologique", text: "Digitalisation, usage mobile, paiement en ligne." },
    { icon: FileCheck2, title: "Politique & légal", text: "Réglementation du commerce, fiscalité." },
    { icon: Heart, title: "Socioculturel", text: "Habitudes de consommation, niveau de confiance." },
  ];
  const micro = [
    { icon: Users, title: "Clients", text: "Familles, jeunes actifs, petits professionnels." },
    { icon: Store, title: "Fournisseurs", text: "Producteurs et commerçants partenaires." },
    { icon: Flag, title: "Concurrents", text: "Marchés traditionnels, supermarchés." },
    { icon: Handshake, title: "Partenaires", text: "Livreurs, banques, prestataires logistiques." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-3.5 sm:tw-gap-6 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <Eyebrow>Environnement de l'entreprise</Eyebrow>
          <Heading className="tw-max-w-3xl">MARCHA évolue dans un environnement large et un environnement proche.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-1 lg:tw-grid-cols-2 tw-gap-3 sm:tw-gap-5">
          <EnvironmentPanel title="Macro-environnement" caption="Les grandes forces qui s'imposent à MARCHA" items={macro} />
          <EnvironmentPanel title="Micro-environnement" caption="Les acteurs directement liés à son activité" items={micro} />
        </div>
        <motion.p variants={fadeUp} className="tw-text-[11px] sm:tw-text-xs tw-opacity-55 tw-italic">
          Un environnement complexe et évolutif, notamment sur le plan technologique — une donnée que la stratégie de MARCHA doit intégrer en continu.
        </motion.p>
      </SlideBody>
      <SlideNumber n={9} />
    </SlideShell>
  );
}

function Slide08BusinessModel() {
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-10 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow>Business model</Eyebrow>
          <Heading className="tw-max-w-3xl">Deux moteurs de revenus, plus la livraison.</Heading>
          <SubHeading>
            Le site MARCHA met en relation des produits vendus en direct et des fournisseurs
            partenaires, sur une même marketplace — chaque commande générant une marge, quelle
            que soit son origine.
          </SubHeading>
        </div>
        <div className="tw-flex tw-flex-col lg:tw-flex-row tw-items-center tw-gap-4 tw-w-full">
          <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-4 tw-flex-1 tw-w-full">
            <Card className="tw-flex tw-flex-col tw-gap-1.5 sm:tw-gap-2">
              <IconTile icon={ShoppingBasket} tone="green" />
              <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-base">Vente directe</h3>
              <p className="tw-text-xs sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">MARCHA achète, stocke et revend : marge directe sur les produits « marcha_direct ».</p>
            </Card>
            <Card className="tw-flex tw-flex-col tw-gap-1.5 sm:tw-gap-2">
              <IconTile icon={Handshake} tone="soft" />
              <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-base">Marketplace fournisseurs</h3>
              <p className="tw-text-xs sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">Des producteurs et commerçants partenaires vendent sur MARCHA contre une commission.</p>
            </Card>
          </div>
          <motion.div variants={fadeUp} className="tw-text-marcha-green lg:tw-rotate-0 tw-rotate-90">
            <TrendingUp size={28} />
          </motion.div>
          <Card tone="forest" className="tw-flex tw-flex-col tw-items-center tw-gap-2 tw-text-center tw-flex-1 tw-w-full lg:tw-max-w-xs">
            <IconTile icon={Sparkles} tone="white" />
            <h3 className="tw-font-display tw-font-bold tw-text-lg">MARCHA</h3>
            <p className="tw-text-sm tw-opacity-80">Un seul marché, deux sources de marge, et des frais de livraison en complément.</p>
          </Card>
        </div>
      </SlideBody>
      <SlideNumber n={10} />
    </SlideShell>
  );
}

function Slide09CustomerJourney() {
  const steps = [
    { icon: Compass, title: "Découverte", description: "Recherche et navigation par catégorie sur le marché en ligne." },
    { icon: ShieldCheck, title: "Vérification", description: "Fiche produit avec prix, photo et catégorie contrôlés." },
    { icon: ShoppingCart, title: "Commande", description: "Panier, choix de livraison, paiement à la livraison." },
    { icon: Truck, title: "Livraison", description: "Préparation puis acheminement vers le client." },
    { icon: ThumbsUp, title: "Fidélisation", description: "Suivi de satisfaction et retour pour la prochaine commande." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-4 sm:tw-gap-10 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <Eyebrow>Le parcours client</Eyebrow>
          <Heading className="tw-max-w-3xl">De la découverte à la fidélisation, en cinq étapes.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-2 tw-gap-x-3 tw-gap-y-4 sm:tw-flex sm:tw-flex-row sm:tw-gap-3">
          {steps.map((step, i) => (
            <TimelineStep
              key={step.title}
              icon={step.icon}
              title={step.title}
              description={step.description}
              index={i + 1}
              className={i === steps.length - 1 && steps.length % 2 === 1 ? "tw-col-span-2 sm:tw-col-span-1" : ""}
            />
          ))}
        </div>
      </SlideBody>
      <SlideNumber n={11} />
    </SlideShell>
  );
}

function Slide10Operations() {
  const criteria = [
    { icon: ShieldCheck, title: "Qualité", text: "Produits conformes et fournisseurs vérifiés." },
    { icon: Wallet, title: "Prix", text: "Conditions d'achat compétitives et durables." },
    { icon: Clock, title: "Délai", text: "Fiabilité et régularité des livraisons fournisseurs." },
  ];
  const methods = [
    { title: "PEPS", sub: "Premier Entré, Premier Sorti", text: "Les produits les plus anciens sont vendus en priorité — essentiel pour le frais." },
    { title: "DEPS", sub: "Dernier Entré, Premier Sorti", text: "Utile pour certains produits non périssables, selon la logique de stockage." },
    { title: "CMUP", sub: "Coût Moyen Unitaire Pondéré", text: "Lisse le coût du stock pour des décisions d'achat plus stables." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-6 sm:tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow>Opérations & approvisionnement</Eyebrow>
          <Heading className="tw-max-w-3xl">Une fonction achat-stockage structurée, au cœur de la fiabilité de MARCHA.</Heading>
        </div>
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <span className="tw-text-[10px] sm:tw-text-xs tw-font-bold tw-uppercase tw-tracking-wide tw-opacity-50">La fonction achat — critères de sélection fournisseur</span>
          <div className="tw-grid tw-grid-cols-3 tw-gap-2 sm:tw-gap-4">
            {criteria.map((item) => (
              <motion.div key={item.title} variants={fadeUp} className="tw-flex tw-flex-col tw-gap-1.5 tw-items-center tw-text-center tw-rounded-xl tw-bg-white tw-border tw-border-marcha-pale tw-p-2.5 sm:tw-p-4">
                <IconTile icon={item.icon} tone="pale" size={16} />
                <span className="tw-font-display tw-font-bold tw-text-xs sm:tw-text-base">{item.title}</span>
                <span className="tw-text-[10px] sm:tw-text-xs tw-opacity-65 tw-leading-snug">{item.text}</span>
              </motion.div>
            ))}
          </div>
        </div>
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <span className="tw-text-[10px] sm:tw-text-xs tw-font-bold tw-uppercase tw-tracking-wide tw-opacity-50">La gestion des stocks — méthodes de valorisation</span>
          <div className="tw-grid tw-grid-cols-3 tw-gap-2 sm:tw-gap-4">
            {methods.map((method) => (
              <Card key={method.title} className="tw-flex tw-flex-col tw-gap-1 tw-p-2.5 sm:tw-p-4">
                <span className="tw-font-display tw-font-extrabold tw-text-sm sm:tw-text-xl tw-text-marcha-forest">{method.title}</span>
                <span className="tw-text-[9px] sm:tw-text-xs tw-font-semibold tw-opacity-60">{method.sub}</span>
                <span className="tw-text-[10px] sm:tw-text-xs tw-opacity-70 tw-leading-snug">{method.text}</span>
              </Card>
            ))}
          </div>
        </div>
      </SlideBody>
      <SlideNumber n={12} />
    </SlideShell>
  );
}

function Slide11LeanTeam() {
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-4 sm:tw-gap-6 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <Eyebrow>L'équipe allégée</Eyebrow>
          <Heading className="tw-max-w-3xl">Une petite équipe cœur, appuyée par des partenaires et de l'automatisation.</Heading>
        </div>

        <div className="tw-max-w-xs tw-mx-auto tw-w-full">
          <OrgNode icon={Users} title="Direction & vision produit" text="Pilotage global, priorités et décisions clés." tone="core" />
        </div>

        <div className="tw-flex tw-flex-col tw-gap-1.5">
          <span className="tw-text-[10px] sm:tw-text-xs tw-font-bold tw-uppercase tw-tracking-wide tw-opacity-50">Équipe cœur</span>
          <div className="tw-grid tw-grid-cols-3 tw-gap-2 sm:tw-gap-4">
            <OrgNode icon={Store} title="Catalogue & fournisseurs" text="Sélection produits et partenariats." tone="core" />
            <OrgNode icon={ShieldCheck} title="Opérations & qualité" text="Vérification et fiabilité du service." tone="core" />
            <OrgNode icon={Megaphone} title="Marketing & clients" text="Acquisition et relation client." tone="core" />
          </div>
        </div>

        <div className="tw-flex tw-flex-col tw-gap-1.5">
          <span className="tw-text-[10px] sm:tw-text-xs tw-font-bold tw-uppercase tw-tracking-wide tw-opacity-50">Partenaires & automatisation</span>
          <div className="tw-grid tw-grid-cols-2 lg:tw-grid-cols-4 tw-gap-2 sm:tw-gap-4">
            <OrgNode icon={Truck} title="Livraison" text="Partenaires logistiques externes." tone="partner" />
            <OrgNode icon={Workflow} title="Vérification catalogue" text="Règles automatiques prix/photo." tone="auto" />
            <OrgNode icon={BarChart3} title="Suivi & reporting" text="Tableaux de bord automatisés." tone="auto" />
            <OrgNode icon={Handshake} title="Support client" text="Premier niveau automatisé, relais humain si besoin." tone="partner" />
          </div>
        </div>

        <motion.div variants={fadeUp} className="tw-flex tw-flex-wrap tw-gap-3 sm:tw-gap-4 tw-text-[10px] sm:tw-text-xs tw-opacity-60">
          <span className="tw-flex tw-items-center tw-gap-1.5"><span className="tw-w-2.5 tw-h-2.5 tw-rounded-full tw-bg-marcha-forest" />Équipe cœur</span>
          <span className="tw-flex tw-items-center tw-gap-1.5"><span className="tw-w-2.5 tw-h-2.5 tw-rounded-full tw-border tw-border-marcha-muted tw-border-dashed" />Partenaires externes</span>
          <span className="tw-flex tw-items-center tw-gap-1.5"><span className="tw-w-2.5 tw-h-2.5 tw-rounded-full tw-bg-marcha-green/15 tw-border tw-border-marcha-green/50" />Automatisé</span>
        </motion.div>
      </SlideBody>
      <SlideNumber n={13} />
    </SlideShell>
  );
}

function Slide12Automation() {
  const tasks = [
    { icon: Workflow, title: "Vérification du catalogue", text: "Prix, photo et catégorie contrôlés avant publication.", status: "live" as const },
    { icon: CheckCircle2, title: "Commande & réservation de stock", text: "Traitement automatique et fiable de chaque commande.", status: "live" as const },
    { icon: Gauge, title: "Alertes de stock", text: "Seuils d'alerte pour anticiper les ruptures.", status: "live" as const },
    { icon: Mail, title: "Notifications client", text: "Suivi de commande envoyé automatiquement.", status: "next" as const },
    { icon: BarChart3, title: "Rapports de performance", text: "Tableaux de bord générés sans saisie manuelle.", status: "next" as const },
    { icon: LineChart, title: "Recommandations & tarification", text: "Ajustements pilotés par la donnée d'usage.", status: "vision" as const },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-6 sm:tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow>L'automatisation intelligente</Eyebrow>
          <Heading className="tw-max-w-3xl">Remplacer les tâches répétitives, pas le jugement humain.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-2 lg:tw-grid-cols-3 tw-gap-2.5 sm:tw-gap-4">
          {tasks.map((task) => (
            <Card key={task.title} className="tw-flex tw-flex-col tw-gap-2">
              <div className="tw-flex tw-items-center tw-justify-between">
                <IconTile icon={task.icon} tone="pale" size={16} />
              </div>
              <h3 className="tw-font-display tw-font-bold tw-text-xs sm:tw-text-base">{task.title}</h3>
              <p className="tw-text-[10px] sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">{task.text}</p>
              <div className="tw-mt-auto tw-pt-1">
                <StatusTag status={task.status} />
              </div>
            </Card>
          ))}
        </div>
      </SlideBody>
      <SlideNumber n={14} />
    </SlideShell>
  );
}

function Slide13CostOptimization() {
  const items = [
    { icon: Users, title: "Ressources humaines", text: "Équipe restreinte, tâches répétitives automatisées." },
    { icon: Handshake, title: "Achats & fournisseurs", text: "Sélection rigoureuse, pas de surstock, cycles courts." },
    { icon: Boxes, title: "Stockage", text: "Suivi fin des stocks plutôt que capital immobilisé." },
    { icon: Truck, title: "Livraison", text: "Partenaires logistiques externes avant flotte propre." },
    { icon: Megaphone, title: "Marketing", text: "Acquisition digitale ciblée plutôt que campagnes coûteuses." },
    { icon: Settings, title: "Administratif", text: "Outils automatisés plutôt que tâches manuelles répétées." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-6 sm:tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow>Optimisation des coûts</Eyebrow>
          <Heading className="tw-max-w-3xl">Opérer léger, sans sacrifier la qualité de service.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-2 lg:tw-grid-cols-3 tw-gap-2.5 sm:tw-gap-4">
          {items.map((item) => (
            <Card key={item.title} className="tw-flex tw-flex-col tw-gap-2">
              <IconTile icon={item.icon} tone="pale" size={16} />
              <h3 className="tw-font-display tw-font-bold tw-text-xs sm:tw-text-base">{item.title}</h3>
              <p className="tw-text-[10px] sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">{item.text}</p>
            </Card>
          ))}
        </div>
      </SlideBody>
      <SlideNumber n={15} />
    </SlideShell>
  );
}

function Slide14TechAdvantage() {
  const items = [
    { icon: ShieldCheck, title: "Un catalogue fiable, sans contrôle manuel", text: "Moins d'erreurs humaines, moins de temps passé à vérifier." },
    { icon: ClipboardList, title: "Un back-office qui centralise tout", text: "Produits, stock, commandes et promotions regroupés." },
    { icon: Globe, title: "Une expérience bilingue FR / AR", text: "Un accès élargi à tous les foyers tunisiens." },
    { icon: LineChart, title: "Des décisions pilotées par la donnée", text: "Moins d'intuition, plus de choix objectivés." },
    { icon: Layers, title: "Une infrastructure évolutive", text: "Pas de réinvestissement lourd à chaque palier de croissance." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-forest tw-text-white">
      <SlideBody className="tw-gap-4 sm:tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <Eyebrow dark>La technologie au service du business</Eyebrow>
          <Heading className="tw-max-w-3xl">Un avantage concurrentiel, pas une fin en soi.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-2 lg:tw-grid-cols-3 tw-gap-2.5 sm:tw-gap-4">
          {items.map((item, i) => (
            <motion.div
              key={item.title}
              variants={fadeUp}
              className={`tw-flex tw-flex-col tw-gap-1.5 sm:tw-gap-2 tw-rounded-xl sm:tw-rounded-2xl tw-bg-white/10 tw-border tw-border-white/15 tw-backdrop-blur tw-p-2.5 sm:tw-p-5 ${
                i === items.length - 1 ? "tw-col-span-2 lg:tw-col-span-1" : ""
              }`}
            >
              <IconTile icon={item.icon} tone="lime" size={16} />
              <h3 className="tw-font-display tw-font-bold tw-text-xs sm:tw-text-base tw-leading-snug">{item.title}</h3>
              <p className="tw-text-[10px] sm:tw-text-sm tw-opacity-75 tw-leading-relaxed">{item.text}</p>
            </motion.div>
          ))}
        </div>
      </SlideBody>
      <SlideNumber n={16} dark />
    </SlideShell>
  );
}

function Slide15Marketing() {
  const channels = [
    { icon: Instagram, title: "Réseaux sociaux", text: "Contenus produits, coulisses et offres du moment." },
    { icon: IdCard, title: "Carte de fidélité", text: "Récompenser les clients réguliers, partout en Tunisie." },
    { icon: Handshake, title: "Partenariats locaux", text: "Producteurs et commerçants tunisiens mis en avant." },
    { icon: Globe, title: "Visibilité en ligne", text: "Référencement local et présence sur les moteurs de recherche." },
    { icon: ThumbsUp, title: "Recommandation", text: "Le bouche-à-oreille, premier levier de croissance locale." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow>Marketing & acquisition</Eyebrow>
          <Heading className="tw-max-w-3xl">Construire la confiance avant même l'ouverture.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-2 lg:tw-grid-cols-5 tw-gap-2.5 sm:tw-gap-4">
          {channels.map((channel) => (
            <Card key={channel.title} className="tw-flex tw-flex-col tw-gap-2.5">
              <IconTile icon={channel.icon} tone="soft" size={17} />
              <h3 className="tw-font-display tw-font-bold tw-text-sm">{channel.title}</h3>
              <p className="tw-text-xs tw-opacity-70 tw-leading-relaxed">{channel.text}</p>
            </Card>
          ))}
        </div>
      </SlideBody>
      <SlideNumber n={17} />
    </SlideShell>
  );
}

function Slide16Management() {
  const functions = [
    { icon: Target, title: "Planifier", text: "Fixer les objectifs (catalogue vérifié, zones de livraison, qualité) et les moyens pour les atteindre." },
    { icon: Layers, title: "Organiser", text: "Répartir les tâches entre équipe cœur, partenaires et outils automatisés." },
    { icon: Compass, title: "Diriger", text: "Coordonner, communiquer et mobiliser autour des priorités du moment." },
    { icon: Gauge, title: "Contrôler", text: "Évaluer les résultats et les écarts, puis ajuster en continu." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-3">
          <Eyebrow>Management & leadership</Eyebrow>
          <Heading className="tw-max-w-3xl">Quatre fonctions de gestion, appliquées à MARCHA.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-2 lg:tw-grid-cols-4 tw-gap-2.5 sm:tw-gap-4">
          {functions.map((fn) => (
            <Card key={fn.title} className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-2.5">
              <IconTile icon={fn.icon} />
              <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-base">{fn.title}</h3>
              <p className="tw-text-[11px] sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">{fn.text}</p>
            </Card>
          ))}
        </div>
      </SlideBody>
      <SlideNumber n={18} />
    </SlideShell>
  );
}

function Slide17Performance() {
  const pillars = [
    { icon: CheckCircle2, title: "Efficacité", text: "Atteindre l'objectif fixé — ex. un catalogue vérifié avant le lancement." },
    { icon: Gauge, title: "Efficience", text: "Le moins de ressources pour un même résultat — ex. automatiser la vérification." },
    { icon: Target, title: "Pertinence", text: "Des objectifs adaptés aux moyens réels — ex. pas de flotte de livraison sans demande." },
  ];
  const indicators = ["Taux de produits vérifiés", "Délai moyen de préparation", "Taux de satisfaction client", "Taux de fidélisation"];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-4 sm:tw-gap-7 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <Eyebrow>Performance & indicateurs</Eyebrow>
          <Heading className="tw-max-w-3xl">Performance = Efficacité × Efficience × Pertinence.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-3 tw-gap-2 sm:tw-gap-5">
          {pillars.map((pillar) => (
            <Card key={pillar.title} className="tw-flex tw-flex-col tw-gap-1.5 sm:tw-gap-2.5">
              <IconTile icon={pillar.icon} />
              <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-base">{pillar.title}</h3>
              <p className="tw-text-[11px] sm:tw-text-sm tw-opacity-70 tw-leading-relaxed">{pillar.text}</p>
            </Card>
          ))}
        </div>
        <div className="tw-flex tw-flex-col tw-gap-1.5 sm:tw-gap-2">
          <span className="tw-text-[10px] sm:tw-text-xs tw-font-bold tw-uppercase tw-tracking-wide tw-opacity-50">Indicateurs cibles à suivre</span>
          <motion.div variants={fadeUp} className="tw-grid tw-grid-cols-2 sm:tw-flex sm:tw-flex-wrap tw-gap-1.5 sm:tw-gap-2">
            {indicators.map((indicator) => (
              <Pill key={indicator}>{indicator}</Pill>
            ))}
          </motion.div>
        </div>
      </SlideBody>
      <SlideNumber n={19} />
    </SlideShell>
  );
}

function Slide18Capital() {
  const tiers = [
    {
      label: "Priorité 1 — Essentiel",
      icon: ShieldCheck,
      tone: "forest" as const,
      items: ["Vérification du catalogue", "Fiabilité des commandes", "Premiers partenariats fournisseurs & livraison"],
    },
    {
      label: "Priorité 2 — Important",
      icon: Workflow,
      tone: "light" as const,
      items: ["Outils d'automatisation (stock, notifications)", "Marketing ciblé de lancement"],
    },
    {
      label: "Priorité 3 — Plus tard",
      icon: Rocket,
      tone: "light" as const,
      items: ["Flotte de livraison propre", "Expansion vers de nouvelles villes", "Fonctionnalités avancées"],
    },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-4 sm:tw-gap-8 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-1.5 sm:tw-gap-3">
          <Eyebrow>Capital & ressources</Eyebrow>
          <Heading className="tw-max-w-3xl">Investir d'abord dans ce qui construit la confiance.</Heading>
          <SubHeading>Des priorités, pas des chiffres : la logique d'allocation avant le montant.</SubHeading>
        </div>
        <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-3 tw-gap-2 sm:tw-gap-5">
          {tiers.map((tier) => (
            <Card key={tier.label} tone={tier.tone} className="tw-flex tw-flex-col tw-gap-1.5 sm:tw-gap-3">
              <IconTile icon={tier.icon} tone={tier.tone === "forest" ? "white" : "pale"} />
              <h3 className="tw-font-display tw-font-bold tw-text-sm sm:tw-text-base">{tier.label}</h3>
              <ul className="tw-flex tw-flex-col tw-gap-1 sm:tw-gap-1.5 tw-text-[11px] sm:tw-text-sm tw-opacity-80">
                {tier.items.map((item) => (
                  <li key={item} className="tw-leading-snug">— {item}</li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </SlideBody>
      <SlideNumber n={20} />
    </SlideShell>
  );
}

function Slide19Roadmap() {
  const steps = [
    { icon: Flag, title: "Pré-lancement", description: "Constitution d'un catalogue vérifié et ouverture de la liste d'attente." },
    { icon: Rocket, title: "Lancement pilote", description: "Ouverture des commandes dans une première région, paiement à la livraison." },
    { icon: Workflow, title: "Automatisation & extension", description: "Nouveaux fournisseurs marketplace, automatisation renforcée." },
    { icon: Globe, title: "Expansion nationale", description: "Déploiement progressif à travers toute la Tunisie." },
  ];
  return (
    <SlideShell className="tw-bg-marcha-cream">
      <Blobs />
      <SlideBody className="tw-gap-4 sm:tw-gap-10 tw-justify-[safe_center]">
        <div className="tw-flex tw-flex-col tw-gap-2 sm:tw-gap-3">
          <Eyebrow>Feuille de route & vision future</Eyebrow>
          <Heading className="tw-max-w-3xl">Une base déjà prête pour accélérer, étape par étape.</Heading>
        </div>
        <div className="tw-grid tw-grid-cols-2 tw-gap-2.5 sm:tw-gap-4 sm:tw-max-w-md">
          <StatCard value="102" label="produits tunisiens déjà référencés" icon={Boxes} />
          <StatCard value="4" label="univers de produits structurés" icon={ShoppingBasket} />
        </div>
        <div className="tw-grid tw-grid-cols-2 tw-gap-x-3 tw-gap-y-4 sm:tw-flex sm:tw-flex-row sm:tw-gap-3">
          {steps.map((step, i) => (
            <TimelineStep key={step.title} icon={step.icon} title={step.title} description={step.description} index={i + 1} />
          ))}
        </div>
      </SlideBody>
      <SlideNumber n={21} />
    </SlideShell>
  );
}

function Slide20Closing() {
  return (
    <SlideShell className="tw-bg-marcha-forest">
      <AnimatedBlobs />
      <SlideBody className="tw-items-center tw-justify-[safe_center] tw-text-center tw-gap-7 tw-text-white">
        <motion.img
          variants={fadeScale}
          src="/marcheo-wordmark.jpg"
          alt="MARCHA"
          className="tw-w-[min(50vw,280px)] tw-rounded-xl tw-shadow-xl"
        />
        <Heading className="tw-text-white tw-max-w-2xl">MARCHA n'est pas un catalogue en ligne. C'est une nouvelle façon de penser le marché alimentaire tunisien.</Heading>
        <SubHeading className="tw-opacity-85">
          Un modèle lean, pensé pour durer : automatisé là où c'est utile, humain là où ça compte.
        </SubHeading>
        <motion.div variants={fadeUp} className="tw-mt-2">
          <Pill tone="green">Merci — Questions & discussion</Pill>
        </motion.div>
      </SlideBody>
      <SlideNumber n={22} dark />
    </SlideShell>
  );
}

export const slides: ComponentType[] = [
  Slide01Cover,
  Slide02Vision,
  Slide03Problem,
  Slide04Opportunity,
  Slide05Solution,
  Slide06PaymentWallet,
  Slide07LoyaltyRobot,
  Slide06Customers,
  Slide07Environment,
  Slide08BusinessModel,
  Slide09CustomerJourney,
  Slide10Operations,
  Slide11LeanTeam,
  Slide12Automation,
  Slide13CostOptimization,
  Slide14TechAdvantage,
  Slide15Marketing,
  Slide16Management,
  Slide17Performance,
  Slide18Capital,
  Slide19Roadmap,
  Slide20Closing,
];
