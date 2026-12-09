/**
 * Pure client-side deterministic Solaikor v1 engine.
 * Driven by the exact 2,047-word closed bijection exported from solaikor.mjs + g2p.mjs.
 */

const VALID_ALPHABET_RE = /^[ptkvsmnrlaeiou]+$/;
const ROLE_MAP_BY_ARG_COUNT = {
  1: [{ role: "agent", wireCode: "ag" }],
  2: [
    { role: "agent", wireCode: "ag" },
    { role: "target", wireCode: "tg" },
  ],
  3: [
    { role: "agent", wireCode: "ag" },
    { role: "target", wireCode: "tg" },
    { role: "locus", wireCode: "lc" },
  ],
  4: [
    { role: "agent", wireCode: "ag" },
    { role: "target", wireCode: "tg" },
    { role: "recipient", wireCode: "rc" },
    { role: "locus", wireCode: "lc" },
  ],
};

export const EVIDENCE_COLORS = Object.freeze({
  observed: "#5CE8D4",
  inferred: "#ACC2FC",
  hypothesis: "#F8C260",
  delegated: "#B794F4",
  rejected: "#FF848E",
});

export class SolaikorEngine {
  constructor(siteData) {
    this.data = siteData;
    this.byWord = new Map();
    for (const entry of siteData.entries) {
      this.byWord.set(entry.w, entry);
    }
    this.rootsById = new Map(siteData.roots.map((r) => [r.id, r]));
    this.evidByForm = new Map(siteData.evidentials.map((e) => [e.form, e]));
  }

  checkTokenSpelling(rawToken) {
    const token = String(rawToken || "").trim().toLowerCase();
    if (!token) {
      return { ok: false, code: "E_EMPTY", token, en: "Empty token.", pt: "Token vazio." };
    }
    if (!VALID_ALPHABET_RE.test(token)) {
      const badChar = [...token].find((ch) => !/[ptkvsmnrlaeiou]/.test(ch)) || "?";
      return {
        ok: false,
        code: "E_ALPHABET",
        token,
        badChar,
        en: `Character '${badChar}' in "${rawToken}" is outside the Solaikor alphabet (consonants p,t,k,v,s,m,n,r,l + vowels a,e,i,o,u; no punctuation).`,
        pt: `Caractere '${badChar}' em "${rawToken}" está fora do alfabeto Solaikor (consoantes p,t,k,v,s,m,n,r,l + vogais a,e,i,o,u; sem pontuação).`,
      };
    }
    if (token.endsWith("aiko")) {
      return {
        ok: false,
        code: "E_FORBIDDEN_AIKO",
        token,
        en: `"${rawToken}" violates E_FORBIDDEN_AIKO: agency roots ending in -k (laik, raik) cannot take the -o suffix. Use -or, -el, -on, -en, or the bare root.`,
        pt: `"${rawToken}" viola E_FORBIDDEN_AIKO: raízes de agência terminadas em -k (laik, raik) não aceitam o sufixo -o. Use -or, -el, -on, -en ou a raiz pura.`,
      };
    }
    const entry = this.byWord.get(token);
    if (!entry) {
      return {
        ok: false,
        code: "E_UNKNOWN_WORD",
        token,
        en: `"${rawToken}" is not one of the 2,047 valid Solaikor v1 words.`,
        pt: `"${rawToken}" não pertence aos 2.047 vocábulos válidos do Solaikor v1.`,
      };
    }
    return { ok: true, entry };
  }

  parseSentence(rawInput) {
    const cleaned = String(rawInput || "").trim();
    if (!cleaned) {
      return {
        ok: false,
        code: "E_EMPTY",
        en: "Type a Solaikor clause (e.g. Val vel sen son na).",
        pt: "Digite uma cláusula em Solaikor (ex.: Val vel sen son na).",
      };
    }

    const rawTokens = cleaned.split(/\s+/);
    if (rawTokens.length < 3 || rawTokens.length > 6) {
      return {
        ok: false,
        code: "E_ARITY",
        en: `A Solaikor clause requires 3 to 6 tokens: <Verb> <Agent> [Target] [Recipient] [Locus] <Evidential>. Got ${rawTokens.length}.`,
        pt: `Uma cláusula Solaikor exige de 3 a 6 tokens: <Verbo> <Agente> [Alvo] [Destinatário] [Locus] <Evidencial>. Recebido: ${rawTokens.length}.`,
      };
    }

    const entries = [];
    for (const tok of rawTokens) {
      const check = this.checkTokenSpelling(tok);
      if (!check.ok) return check;
      entries.push(check.entry);
    }

    const verb = entries[0];
    if (verb.c !== "verbal") {
      return {
        ok: false,
        code: "E_FIRST_NOT_VERB",
        token: verb.w,
        en: `First token "${verb.w}" must be a verb (grade -a-, action), not ${verb.c} (${verb.g}).`,
        pt: `O primeiro token "${verb.w}" precisa ser um verbo (grau -a-, ação), não ${verb.c} (${verb.g}).`,
      };
    }

    const evidential = entries[entries.length - 1];
    if (evidential.k !== "evidential") {
      return {
        ok: false,
        code: "E_LAST_NOT_EVIDENTIAL",
        token: evidential.w,
        en: `Last token "${evidential.w}" must be one of the 5 evidential particles (na, se, ku, ri, no).`,
        pt: `O último token "${evidential.w}" precisa ser uma das 5 partículas evidenciais (na, se, ku, ri, no).`,
      };
    }

    const middle = entries.slice(1, -1);
    for (const arg of middle) {
      if (arg.c !== "nominal") {
        return {
          ok: false,
          code: "E_ARG_NOT_NOMINAL",
          token: arg.w,
          en: `Argument "${arg.w}" must be nominal, not ${arg.c} (${arg.k}).`,
          pt: `O argumento "${arg.w}" precisa ser nominal, não ${arg.c} (${arg.k}).`,
        };
      }
    }

    const roleDefs = ROLE_MAP_BY_ARG_COUNT[middle.length];
    const args = middle.map((entry, idx) => ({
      role: roleDefs[idx].role,
      wireCode: roleDefs[idx].wireCode,
      entry,
    }));

    const wireParts = [
      evidential.wr,
      verb.wr,
      ...args.map((a) => `${a.wireCode}=${a.entry.wr}`),
    ];

    const ipa = `/${entries.map((e) => e.ipa.replace(/^\/|\/$/g, "")).join(" ")}/`;
    const singEn = entries.map((e) => e.ep).join(" ");
    const singPt = entries.map((e) => e.pp).join(" ");
    const canonicalRoman = entries
      .map((e, idx) => (idx === 0 ? e.w[0].toUpperCase() + e.w.slice(1) : e.w))
      .join(" ");

    const literalEn = [
      `${args[0].entry.ge.split(",")[0].trim()}`,
      `${verb.ge.split(",")[0].trim()}`,
      ...args.slice(1).map((a) => `${a.role}: ${a.entry.ge.split(",")[0].trim()}`),
      `[${evidential.m}]`,
    ].join(" · ");

    const literalPt = [
      `${args[0].entry.gp.split(",")[0].trim()}`,
      `${verb.gp.split(",")[0].trim()}`,
      ...args.slice(1).map((a) => `${a.role}: ${a.entry.gp.split(",")[0].trim()}`),
      `[${evidential.m}]`,
    ].join(" · ");

    return {
      ok: true,
      canonicalRoman,
      verb,
      args,
      evidential,
      evidenceMode: evidential.m,
      evidenceColor: EVIDENCE_COLORS[evidential.m] || "#5CE8D4",
      wire: wireParts.join("|"),
      ipa,
      singEn,
      singPt,
      literalEn,
      literalPt,
      tokens: entries,
    };
  }
}
