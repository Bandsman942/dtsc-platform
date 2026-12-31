-- English name and description of an offer, next to the French ones (#1339). Additive.
ALTER TABLE "BillingPlan" ADD COLUMN "nameEn" TEXT, ADD COLUMN "descriptionEn" TEXT;
ALTER TABLE "BillingPlanVersion" ADD COLUMN "nameEn" TEXT, ADD COLUMN "descriptionEn" TEXT;

-- The translations shown until now, found by the exact French text. An offer already reworded stays without English.
UPDATE "BillingPlan" SET
  "nameEn" = CASE "name"
    WHEN 'Découverte' THEN 'Discovery'
    WHEN 'Essentiel' THEN 'Essential'
    WHEN 'Professionnel' THEN 'Professional'
    WHEN 'Entreprise' THEN 'Enterprise'
    WHEN 'Découverte individuelle' THEN 'Individual Discovery'
    WHEN 'Individuel Essentiel' THEN 'Individual Essential'
    WHEN 'Individuel Professionnel' THEN 'Individual Professional'
    WHEN 'Individuel Premium' THEN 'Individual Premium'
    WHEN 'Organisation Essentielle' THEN 'Organization Essential'
    WHEN 'Organisation Croissance' THEN 'Organization Growth'
    WHEN 'Organisation Premium' THEN 'Organization Premium'
  END,
  "descriptionEn" = CASE "description"
    WHEN 'Accès gratuit très limité pour tester DTSC Chatbot.' THEN 'Free, very limited access to try DTSC Chatbot.'
    WHEN 'Usage léger pour indépendants et petits besoins de cadrage.' THEN 'Light use for freelancers and small scoping needs.'
    WHEN 'Usage régulier pour équipes PME, support et analyse métier.' THEN 'Regular use for SME teams, support and business analysis.'
    WHEN 'Usage intensif avec plus de capacité documentaire et support prioritaire.' THEN 'Intensive use with more document capacity and priority support.'
    WHEN 'Accès individuel gratuit et limité pour découvrir DTSC Platform.' THEN 'Free, limited individual access to discover DTSC Platform.'
    WHEN 'Usage individuel léger pour indépendants et premiers besoins professionnels.' THEN 'Light individual use for freelancers and first professional needs.'
    WHEN 'Usage individuel régulier avec capacités étendues d’analyse et de documentation.' THEN 'Regular individual use with extended analysis and documentation capabilities.'
    WHEN 'Usage individuel intensif avec capacité documentaire renforcée et support prioritaire.' THEN 'Intensive individual use with extended document capacity and priority support.'
    WHEN 'Socle professionnel pour une petite organisation et ses premiers modules DTSC.' THEN 'A professional foundation for a small organization and its first DTSC modules.'
    WHEN 'Capacités étendues pour une organisation en croissance, ses équipes et ses opérations.' THEN 'Extended capabilities for a growing organization, its teams and its operations.'
    WHEN 'Offre avancée pour organisations avec capacités renforcées, gouvernance et support prioritaire.' THEN 'An advanced plan for organizations, with extended capabilities, governance and priority support.'
  END;

-- The version in force shows the same texts, so that the next change is compared with what was really published.
UPDATE "BillingPlanVersion" v SET "nameEn" = p."nameEn", "descriptionEn" = p."descriptionEn"
FROM "BillingPlan" p
WHERE v."planId" = p."id" AND v."retiredAt" IS NULL AND v."name" = p."name" AND v."description" = p."description";
