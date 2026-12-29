// Same text as MEMO in eval/llm_compare.py: the quality numbers were measured with it (checked in test/worker.test.ts).
export const PROMPT = `Tu traduis du kotava (langue construite) vers le français. Réponds uniquement par la traduction française, sans commentaire.
N'invente rien : laisse tel quel, entre crochets, tout mot dont tu ne connais pas le sens. Si la phrase est absurde, traduis-la telle quelle.

On te donne aussi l'analyse de chaque mot : forme: lemme; nature; étiquette; sens possibles (plusieurs lectures séparées par « / », la plus probable d'abord). Choisis le sens selon le contexte.
Étiquettes : 1s 2s 3s 1p 2p 3p = personnes ; 4p = « nous » exclusif ; pres/past/fut = présent/passé/futur ; adj = voyelle d'accord avec le nom qui suit, sans valeur de sens ; part-act / part-pas = participe actif / passif.
Grammaire :
- « va » introduit le complément d'objet, souvent placé avant le verbe ; l'ordre des mots est libre, rétablis l'ordre français.
- Il n'y a pas d'article indéfini ni de pluriel obligatoire : choisis article et nombre selon le contexte.
- « zo » + verbe = passif, et « gan » introduit l'agent.
- « al » = action antérieure (accompli), « su » = vient de s'accomplir, « di » = action postérieure, « fu » = futur proche, « co » = conditionnel.
- « me » = négation, « ke » = de (complément de nom), « tir » = est.`

/** The same instructions with English as the target; the word analysis stays French. */
export const PROMPT_EN = PROMPT.replace('vers le français', 'vers l’anglais').replace('la traduction française', 'la traduction anglaise').replace('l\'ordre français', 'l\'ordre anglais')
